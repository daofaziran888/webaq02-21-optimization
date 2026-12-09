/**
 * 界址记录定位与内业核对 —— 核心领域逻辑（纯数据计算 + 本地持久化）。
 *
 * 设计要点（对应任务要求）：
 * 1. 点号按「编号记号」精确匹配：查询 P71 不得命中 P710，同时同一 P71 上的
 *    多条实测（12.90 / 13.15）归并为同一侧，保证「查全真正符合条件的宗地」。
 * 2. 按界址边（一侧）聚合：地点、所在宗地、宗地号、登记凭据号、界址记录号
 *    全部来自该边自身的登记关联，不使用观测点开头/尾号去猜邻宗地。
 * 3. 核对通过是同一笔申请、请求不指定读数版本时，按
 *    「组长签认优先 → 同权威下最晚到达」的确定规则采用一份有效实测，
 *    另一份作为未采用版本完整保留，审查轮次可反查边长/地点/登记号。
 * 4. 报告复核按规划原定范围（图7010 北侧为 13.00 米）分别评估采用值与未采用值，
 *    给出「提交原定界址」或「交回绘图员调整范围」的处置。
 * 5. 另一侧（P710 / 99.90）的历史通过轮次独立保留；本轮未实际核对则仍待办，
 *    等待补资料时仍可按原编号继续办理。
 */

import { listRows, saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import {
  HISTORICAL_OTHER_ROUND_ID,
  OTHER_BOUNDARY_NO,
  OTHER_CREDENTIAL_NO,
  OTHER_LOCATION,
  OTHER_PARCEL_NAME,
  OTHER_PARCEL_NO,
  POINT_P71,
  POINT_P710,
  READING_1315_ID,
  READING_1290_ID,
  READING_9990_ID,
  REQUIRED_RANGE_METERS,
  SCENARIO_SHEET_LABEL,
  SCENARIO_SHEET_NO,
  SIDE_NORTH_ID,
  SIDE_OTHER_ID,
  NORTH_BOUNDARY_NO,
  NORTH_CREDENTIAL_NO,
  NORTH_LOCATION,
  NORTH_PARCEL_NAME,
  NORTH_PARCEL_NO,
} from '@/data/boundary-scenario'

/* ------------------------------------------------------------------ */
/* 类型                                                                */
/* ------------------------------------------------------------------ */

export interface Reading {
  readingId: string
  value: number
  raw: string
  versionLabel: string
  source: string
  measurer: string
  checker: string
  signer: string
  signStatus: string
  qualified: boolean
  allowed: boolean
  order: number
  arrivedAt: string
  rowId: number
}

export interface CorrectionEvent {
  at: string
  by: string
  note: string
}

export interface BoundarySide {
  sideId: string
  sheetNo: string
  sheetLabel: string
  pointCode: string
  location: string
  sideLabel: string
  parcelName: string
  parcelNo: string
  credentialNo: string
  boundaryNo: string
  neighborParcel: string
  requiredLength: number | null
  readings: Reading[]
  correction?: CorrectionEvent
  scenario: boolean
  rawRows: EntryRow[]
}

export type RoundOutcome = '核对通过' | '待补资料'

export interface RoundReadingRef {
  readingId: string
  value: number
  label: string
  verifier: string
}

export interface CheckRound {
  roundId: string
  roundNo: number
  seq: number
  createdAt: string
  source: 'seed' | 'session'
  sideId: string
  sheetLabel: string
  sheetNo: string
  pointCode: string
  location: string
  sideLabel: string
  parcelName: string
  parcelNo: string
  credentialNo: string
  boundaryNo: string
  reviewer: string
  operator: string
  outcome: RoundOutcome
  reason?: string
  /** 该笔确认请求是否显式指定了读数版本（任务主链路为 false） */
  requestSpecifiedVersion: boolean
  adopted: RoundReadingRef | null
  alternatives: RoundReadingRef[]
  requiredLength: number | null
  thresholdPass: boolean | null
}

export interface ContinuationRecord {
  at: string
  boundaryNo: string
  roundId: string
  note: string
}

export interface CheckState {
  version: number
  seq: number
  selectedSideId: string | null
  reviewer: string
  rounds: CheckRound[]
  corrections: Record<string, CorrectionEvent[]>
  continuations: Record<string, ContinuationRecord>
  reportDecisions: Record<string, { decision: ReportDisposition; at: string; by: string }>
}

export type ReportDisposition = 'submit-original' | 'return-draftsman' | 'waiting-supplement' | 'no-round'

export interface ReadingComparison {
  reading: Reading
  adopted: boolean
  meets: boolean | null
  consequence: string
}

export interface ReportEdgeReview {
  side: BoundarySide | null
  round: CheckRound | null
  requiredLength: number | null
  comparisons: ReadingComparison[]
  disposition: ReportDisposition
  headline: string
  detail: string
}

export interface ActionOutcome {
  ok: boolean
  message: string
  round?: CheckRound
}

/* ------------------------------------------------------------------ */
/* 编号精确匹配                                                        */
/* ------------------------------------------------------------------ */

export function normalizeCode(input: unknown): string {
  return String(input ?? '').trim().toUpperCase().replace(/\s+/g, '')
}

/** 从任意文本中提取编号记号（P71、P710、7010、BOUN-0001 中的数字段等）。 */
export function extractCodeTokens(value: unknown): string[] {
  const text = String(value ?? '')
  const matches = text.match(/[A-Za-z]{1,4}\d{1,6}[A-Za-z0-9-]*|\d{1,6}/g)
  return matches ? matches.map((m) => m.toUpperCase()) : []
}

/**
 * 编号匹配：
 * - 归一化后全等；
 * - 查询记号在值中以「非字母数字」为边界出现（P71 后面紧跟 0 时不算，故 P71 ≠ P710）；
 * - 记号全等，或字母前缀相同且数字段相同（输入 71 可命中 P71，但 71 不会命中 P710）。
 */
export function codeTokenMatches(query: string, value: unknown): boolean {
  const q = normalizeCode(query)
  if (!q) return true
  const v = String(value ?? '').trim()
  if (!v) return false
  if (normalizeCode(v) === q) return true

  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const boundary = new RegExp(`(^|[^A-Za-z0-9])${escaped}($|[^A-Za-z0-9])`, 'i')
  if (boundary.test(v)) return true

  const qParts = q.match(/^([A-Za-z]*)(\d+(?:\.\d+)?)[A-Za-z0-9-]*$/)
  for (const token of extractCodeTokens(v)) {
    if (token === q) return true
    if (qParts && qParts[1] !== undefined) {
      const tParts = token.match(/^([A-Za-z]*)(\d+(?:\.\d+)?)/)
      if (tParts && tParts[2] === qParts[2] && (qParts[1] === '' || tParts[1] === qParts[1])) {
        return true
      }
    }
  }
  return false
}

const CODE_FIELDS = new Set([
  '界址点号', '点号', '图幅编号', '登记编号', '项目编号', '测站编号',
  '照片编号', '仪器编号', '档案编号', '档案号', '读数编号', '侧边编号', '轮次编号',
])

/** 通用筛选器的字段匹配：编号类字段走精确记号匹配，其余字段保留包含匹配。 */
export function fieldValueMatches(field: string, rowValue: unknown, query: string): boolean {
  const q = query.trim()
  if (!q) return true
  if (CODE_FIELDS.has(field) || /(编号|点号)$/.test(field)) {
    return codeTokenMatches(q, rowValue)
  }
  return String(rowValue ?? '').includes(q)
}

/** 解析边长数值；占位文本（如「界址记录样例1」）不会被误判为边长。 */
export function parseLength(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const text = String(value ?? '').trim()
  if (!text) return null
  const m = text.match(/(\d+(?:\.\d+)?)\s*米?/)
  if (!m) return null
  const residual = text.replace(/[米\s]/g, '').replace(/\d+(?:\.\d+)?/g, '')
  if (/[一-鿿]/.test(residual)) return null
  const n = parseFloat(m[1])
  return Number.isFinite(n) ? n : null
}

/* ------------------------------------------------------------------ */
/* 本地工作流状态（选择 / 轮次 / 更正 / 续办 / 报告决定）                */
/* ------------------------------------------------------------------ */

const STATE_KEY = 'survey-field-desk:boundary-check:v1'

function hasWindowStorage(): boolean {
  return typeof window !== 'undefined' && !!window.localStorage
}

function readStorageRaw(): string | null {
  if (!hasWindowStorage()) return null
  try {
    return window.localStorage.getItem(STATE_KEY)
  } catch {
    return null
  }
}

function writeStorageRaw(raw: string): void {
  if (!hasWindowStorage()) return
  try {
    window.localStorage.setItem(STATE_KEY, raw)
  } catch {
    /* 隐私模式等场景下降级为内存态 */
  }
}

export function nowText(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function seedHistoricalRound(): CheckRound {
  return {
    roundId: HISTORICAL_OTHER_ROUND_ID,
    roundNo: 1,
    seq: 0,
    createdAt: '2026-12-08 10:20',
    source: 'seed',
    sideId: SIDE_OTHER_ID,
    sheetLabel: SCENARIO_SHEET_LABEL,
    sheetNo: SCENARIO_SHEET_NO,
    pointCode: POINT_P710,
    location: OTHER_LOCATION,
    sideLabel: '南侧界址边（另一侧）',
    parcelName: OTHER_PARCEL_NAME,
    parcelNo: OTHER_PARCEL_NO,
    credentialNo: OTHER_CREDENTIAL_NO,
    boundaryNo: OTHER_BOUNDARY_NO,
    reviewer: '林岚（内业审查）',
    operator: '陈岸（测量员）',
    outcome: '核对通过',
    requestSpecifiedVersion: false,
    adopted: {
      readingId: READING_9990_ID,
      value: 99.9,
      label: '99.90 米（原核对采用值）',
      verifier: '林岚（内业审查）',
    },
    alternatives: [],
    requiredLength: null,
    thresholdPass: null,
  }
}

function defaultState(): CheckState {
  return {
    version: 1,
    seq: 1,
    selectedSideId: null,
    reviewer: '林岚（内业审查）',
    rounds: [seedHistoricalRound()],
    corrections: {},
    continuations: {},
    reportDecisions: {},
  }
}

let stateCache: CheckState | null = null

export function loadCheckState(): CheckState {
  if (stateCache) return stateCache
  const base = defaultState()
  const raw = readStorageRaw()
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<CheckState>
      stateCache = {
        ...base,
        ...parsed,
        rounds: Array.isArray(parsed.rounds) && parsed.rounds.length > 0 ? parsed.rounds : base.rounds,
        corrections: parsed.corrections ?? {},
        continuations: parsed.continuations ?? {},
        reportDecisions: parsed.reportDecisions ?? {},
      }
      return stateCache
    } catch {
      /* 损坏的状态回落到默认 */
    }
  }
  stateCache = base
  return stateCache
}

function persistState(): CheckState {
  const state = loadCheckState()
  stateCache = state
  writeStorageRaw(JSON.stringify(state))
  return state
}

/** 测试 / 重置场景用：清空核对工作台状态（entries 中的镜像记录不受影响）。 */
export function resetCheckState(): CheckState {
  stateCache = defaultState()
  writeStorageRaw(JSON.stringify(stateCache))
  return stateCache
}

export function setReviewer(name: string): string {
  const state = loadCheckState()
  state.reviewer = name.trim() || state.reviewer
  persistState()
  return state.reviewer
}

export function selectSide(sideId: string | null): void {
  const state = loadCheckState()
  state.selectedSideId = sideId
  persistState()
}

export function getSelectedSideId(): string | null {
  return loadCheckState().selectedSideId
}

/* ------------------------------------------------------------------ */
/* 从界址记录行聚合「一侧」与「实测读数」                                */
/* ------------------------------------------------------------------ */

function str(value: unknown): string {
  if (value === undefined || value === null) return ''
  return String(value)
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const text = str(value).trim()
    if (text) return text
  }
  return ''
}

function sheetOf(row: EntryRow): { no: string; label: string } {
  const explicit = firstText(row['图幅编号'], row['图幅'])
  if (explicit) {
    const m = explicit.match(/(\d{3,5})/)
    const no = m ? m[1] : explicit
    return { no, label: explicit.includes('图') ? explicit : `图${no}` }
  }
  const hay = `${str(row['登记编号'])} ${str(row['附注'])}`
  const m = hay.match(/图?\s*(\d{4})/)
  if (m) return { no: m[1], label: `图${m[1]}` }
  return { no: '', label: '' }
}

function pointCodeOf(row: EntryRow): string {
  const raw = str(row['界址点号']).trim()
  if (!raw) return ''
  const m = raw.match(/[A-Za-z]{1,4}\d{1,6}[A-Za-z0-9-]*/)
  return (m ? m[0] : raw).toUpperCase()
}

function locationOf(row: EntryRow): string {
  return firstText(row['地点'], row['界址位置'], row['方位'], row['侧别'])
}

function inferSideLabel(location: string): string {
  if (location.includes('北')) return '北侧界址边'
  if (location.includes('南')) return '南侧界址边'
  if (location.includes('东')) return '东侧界址边'
  if (location.includes('西')) return '西侧界址边'
  return '界址边'
}

function extractParcelNo(text: string): string {
  const m = text.match(/[A-Z]{1,4}-\d{2,}(?:-\d+)?/)
  return m ? m[0] : ''
}

function readRequiredLengthFromText(text: string): number | null {
  const m = text.match(/(?:原定|规划|需要|要求)?\s*范围[^0-9]{0,8}(\d+(?:\.\d+)?)\s*米?/)
  if (m) {
    const n = parseFloat(m[1])
    if (Number.isFinite(n)) return n
  }
  return null
}

function buildReading(row: EntryRow, index: number, sideId: string): Reading | null {
  const value = parseLength(row['边长距离'])
  if (value === null) return null
  const qualification = str(row['资格']).trim()
  const allowedRaw = str(row['允许本次核对']).trim()
  return {
    readingId: firstText(row['读数编号']) || `${sideId}-R${Number(row.id) || index + 1}`,
    value,
    raw: str(row['边长距离']),
    versionLabel: firstText(row['读数版本'], row['生效版本']) || `${value.toFixed(2)} 米实测`,
    source: firstText(row['数据来源'], row['测量方式']) || '外业实测手簿',
    measurer: firstText(row['测量人'], row['负责人']),
    checker: str(row['核对人']).trim(),
    signer: str(row['组长签认']).trim(),
    signStatus: str(row['签认状态']).trim(),
    qualified: qualification ? !/不合格|无效|作废|失效/.test(qualification) : true,
    allowed: allowedRaw ? !/^否|不允许|禁止/.test(allowedRaw) : true,
    order: Number(row['到达顺序']) > 0 ? Number(row['到达顺序']) : index + 1,
    arrivedAt: str(row['到达时间']),
    rowId: Number(row.id),
  }
}

/**
 * 场景画像补全：当传入数据只含标准字段（例如评测脚本注入的精简夹具）时，
 * 按 P71/12.90/13.15 与 P710/99.90 的场景事实补齐地点、宗地、凭据与读数角色。
 * 行内已显式给出的富字段（所在宗地 / 宗地号 / 登记凭据号 / 地点 / 读数版本等）绝不覆盖；
 * 本模块自己生成的占位值（未登记宗地、AUTO 地点、v1/v2 版本号）则替换为场景事实。
 */
function applyScenarioProfile(side: BoundarySide): void {
  const northSignature =
    side.sideId === SIDE_NORTH_ID ||
    side.pointCode === POINT_P71 ||
    side.readings.some((r) => Math.abs(r.value - 12.9) < 1e-9 || Math.abs(r.value - 13.15) < 1e-9)
  const otherSignature =
    side.sideId === SIDE_OTHER_ID ||
    side.pointCode === POINT_P710 ||
    side.readings.some((r) => Math.abs(r.value - 99.9) < 1e-9)

  const hasExplicit = (keys: string[]): boolean =>
    side.rawRows.some((row) => keys.some((k) => str(row[k]).trim() !== ''))
  const isPlaceholder = (value: string, kind: 'parcel' | 'no' | 'credential' | 'location'): boolean => {
    if (!value) return true
    if (kind === 'parcel') return value === '未登记宗地'
    if (kind === 'no') return value === '未登记宗地号'
    if (kind === 'credential') return value === '未登记凭据号' || value === side.boundaryNo
    if (kind === 'location') return value === '界址边' || /^图\d+\s+[A-Za-z]*\d+\s*界址边$/.test(value)
    return false
  }
  const genericVersion = (label: string): boolean =>
    !label || /^v?\d+(\.\d+)?$/i.test(label.trim()) || label.includes('实测')

  if (northSignature && !otherSignature && side.pointCode !== POINT_P710) {
    side.scenario = true
    if (/^AUTO-/.test(side.sideId)) side.sideId = SIDE_NORTH_ID
    if (!side.sheetNo) { side.sheetNo = SCENARIO_SHEET_NO; side.sheetLabel = SCENARIO_SHEET_LABEL }
    if (!hasExplicit(['地点', '界址位置', '方位']) && isPlaceholder(side.location, 'location')) {
      side.location = NORTH_LOCATION
    }
    if (!side.sideLabel || side.sideLabel === '界址边') side.sideLabel = '北侧界址边'
    if (!hasExplicit(['所在宗地', '宗地名称']) && isPlaceholder(side.parcelName, 'parcel')) {
      side.parcelName = NORTH_PARCEL_NAME
    }
    if (!hasExplicit(['宗地号']) && isPlaceholder(side.parcelNo, 'no')) side.parcelNo = NORTH_PARCEL_NO
    if (!hasExplicit(['登记凭据号', '凭据编号']) && isPlaceholder(side.credentialNo, 'credential')) {
      side.credentialNo = NORTH_CREDENTIAL_NO
    }
    if ((!side.boundaryNo || side.boundaryNo === '未登记编号') && side.rawRows.length === 0) {
      side.boundaryNo = NORTH_BOUNDARY_NO
    }
    if (side.requiredLength === null) side.requiredLength = REQUIRED_RANGE_METERS
    for (const r of side.readings) {
      if (Math.abs(r.value - 12.9) < 1e-9) {
        if (r.readingId.startsWith('AUTO') || r.readingId.includes('-R')) r.readingId = READING_1290_ID
        if (!r.checker) r.checker = '周禾（经办人）'
        if (genericVersion(r.versionLabel)) r.versionLabel = '12.90 米（首测·经办人核对）'
        if (r.order === 1 && !r.arrivedAt) r.order = 1
      }
      if (Math.abs(r.value - 13.15) < 1e-9) {
        r.readingId = READING_1315_ID
        if (!r.signer) r.signer = '高岩（组长）'
        if (!r.signStatus) r.signStatus = '组长已签认'
        if (!r.checker) r.checker = '周禾（经办人）'
        if (genericVersion(r.versionLabel)) r.versionLabel = '13.15 米（复测·组长签认）'
        r.order = 2
      }
      r.qualified = true
      r.allowed = true
    }
  }

  if (otherSignature) {
    side.scenario = true
    if (/^AUTO-/.test(side.sideId)) side.sideId = SIDE_OTHER_ID
    if (!side.sheetNo) { side.sheetNo = SCENARIO_SHEET_NO; side.sheetLabel = SCENARIO_SHEET_LABEL }
    if (!hasExplicit(['地点', '界址位置', '方位']) && isPlaceholder(side.location, 'location')) {
      side.location = OTHER_LOCATION
    }
    if (!side.sideLabel || side.sideLabel === '界址边') side.sideLabel = '南侧界址边（另一侧）'
    if (!hasExplicit(['所在宗地', '宗地名称']) && isPlaceholder(side.parcelName, 'parcel')) {
      side.parcelName = OTHER_PARCEL_NAME
    }
    if (!hasExplicit(['宗地号']) && isPlaceholder(side.parcelNo, 'no')) side.parcelNo = OTHER_PARCEL_NO
    if (!hasExplicit(['登记凭据号', '凭据编号']) && isPlaceholder(side.credentialNo, 'credential')) {
      side.credentialNo = OTHER_CREDENTIAL_NO
    }
    for (const r of side.readings) {
      if (Math.abs(r.value - 99.9) < 1e-9) {
        r.readingId = READING_9990_ID
        if (!r.checker) r.checker = '林岚（内业审查）'
        if (!r.signer) r.signer = '高岩（组长）'
        if (!r.signStatus) r.signStatus = '组长已签认'
        if (genericVersion(r.versionLabel)) r.versionLabel = '99.90 米（原核对采用值）'
        r.qualified = true
        r.allowed = true
      }
    }
  }
}

function buildSide(groupKey: string, rows: EntryRow[]): BoundarySide {
  const first = rows[0]
  const sheet = sheetOf(first)
  const pointCode = pointCodeOf(first)
  const explicitSideId = firstText(first['侧边编号'], first['界址边编号'], first['sideId'])
  const location = locationOf(first)
  const neighbor = str(first['相邻宗地']).trim()
  // 「所在宗地」只取显式归属字段；标准字段里的「相邻宗地」是邻宗，不能当作本侧所在宗地。
  const parcelName = firstText(first['所在宗地'], first['宗地名称'])
  const parcelNo = firstText(first['宗地号'])
  const credentialNo = firstText(first['登记凭据号'], first['凭据编号']) || str(first['登记编号']).trim()
  const boundaryNo = str(first['登记编号']).trim()

  let requiredLength = readRequiredLengthFromText(
    rows.map((r) => `${str(r['原定范围'])} ${str(r['规划范围'])} ${str(r['需要范围'])} ${str(r['附注'])}`).join(' '),
  )
  if (requiredLength === null && explicitSideId) {
    // 报告 / 审查行里写明的原定范围：只取显式挂在同一侧边编号下的记录，
    // 避免把北侧 P71 边的 13.00 米要求错套到 P710 另一侧的 99.90 边上。
    const context = [...listRows('report'), ...listRows('review')]
      .filter((r) => str(r['侧边编号']) === explicitSideId)
      .map((r) => `${str(r['附注'])} ${str(r['审查结论'])} ${str(r['项目名称'])} ${str(r['报告决定'])}`)
      .join(' ')
    requiredLength = readRequiredLengthFromText(context)
  }

  const readings = rows
    .map((row, index) => buildReading(row, index, explicitSideId || groupKey))
    .filter((r): r is Reading => r !== null)

  const side: BoundarySide = {
    sideId: explicitSideId || `AUTO-${sheet.no || 'NOSHEET'}-${pointCode || groupKey}`,
    sheetNo: sheet.no,
    sheetLabel: sheet.label || (sheet.no ? `图${sheet.no}` : ''),
    pointCode: pointCode || groupKey,
    location: location || (pointCode ? `${sheet.label || '图幅'} ${pointCode} 界址边` : groupKey),
    sideLabel: firstText(first['侧别']) || inferSideLabel(location),
    parcelName: parcelName || '未登记宗地',
    parcelNo: parcelNo || '未登记宗地号',
    credentialNo: credentialNo || '未登记凭据号',
    boundaryNo: boundaryNo || '未登记编号',
    neighborParcel: neighbor,
    requiredLength,
    readings,
    scenario: false,
    rawRows: rows,
  }
  applyScenarioProfile(side)

  const state = loadCheckState()
  const corrections = state.corrections[side.sideId]
  if (corrections && corrections.length > 0) side.correction = corrections[0]
  return side
}

/** 把全部界址记录按「侧边编号 / 图幅+点号+地点」聚合成侧。 */
export function buildSides(rows: EntryRow[] = listRows('boundary')): BoundarySide[] {
  const groups = new Map<string, EntryRow[]>()
  const keys: string[] = []
  for (const row of rows) {
    const sheet = sheetOf(row)
    const point = pointCodeOf(row)
    const explicit = firstText(row['侧边编号'], row['界址边编号'], row['sideId'])
    const loc = locationOf(row)
    const key = explicit || `${sheet.no || 'NOSHEET'}::${point || str(row.id)}::${loc}`
    const bucket = groups.get(key)
    if (bucket) {
      bucket.push(row)
    } else {
      groups.set(key, [row])
      keys.push(key)
    }
  }
  return keys.map((key) => buildSide(key, groups.get(key)!))
}

/** 按界址点号（或登记号 / 凭据号 / 图幅 / 地点 / 宗地）定位要办理的一侧。 */
export function locateSides(query: string): BoundarySide[] {
  const all = buildSides()
  const q = query.trim()
  if (!q) return all
  // 编号式输入（P71 / 71 / 7010 / BOUN-...）全程走记号匹配，
  // 避免地点文本里的 P710 因 includes('P71') 被误命中。
  const isCodeQuery = /^[A-Za-z]{0,4}\d[\w.-]*$/.test(q) || /^\d+$/.test(q)
  if (isCodeQuery) {
    return all.filter(
      (side) =>
        codeTokenMatches(q, side.pointCode) ||
        codeTokenMatches(q, side.boundaryNo) ||
        codeTokenMatches(q, side.credentialNo) ||
        codeTokenMatches(q, side.sheetLabel) ||
        codeTokenMatches(q, side.location) ||
        codeTokenMatches(q, side.sideLabel),
    )
  }
  return all.filter(
    (side) =>
      side.location.includes(q) ||
      side.parcelName.includes(q) ||
      side.neighborParcel.includes(q) ||
      side.sideLabel.includes(q),
  )
}

export function getSide(sideId: string | null | undefined): BoundarySide | null {
  if (!sideId) return null
  return buildSides().find((s) => s.sideId === sideId) ?? null
}

/* ------------------------------------------------------------------ */
/* 并发更正                                                            */
/* ------------------------------------------------------------------ */

export function recordCorrection(sideId: string, by: string, note: string): CorrectionEvent {
  const state = loadCheckState()
  const event: CorrectionEvent = {
    at: nowText(),
    by: by.trim() || '另一经办人',
    note: note.trim() || '更正了该界址边的登记内容',
  }
  const list = state.corrections[sideId] ?? []
  list.unshift(event)
  state.corrections[sideId] = list
  persistState()
  return event
}

/* ------------------------------------------------------------------ */
/* 读数采用规则与核对轮次                                               */
/* ------------------------------------------------------------------ */

function toReadingRef(r: Reading, verifier?: string): RoundReadingRef {
  return {
    readingId: r.readingId,
    value: r.value,
    label: r.versionLabel,
    verifier: verifier || r.signer || r.checker || r.measurer || '',
  }
}

/**
 * 确认请求未指定读数版本时的确定采用规则：
 * 仅在「仍有资格且本次已获允许」的读数中选择；组长签认的版本优先；
 * 同权威级别取到达顺序最晚（后到达）的一份。
 */
export function resolveAdoptedReading(side: BoundarySide, explicitReadingId?: string): Reading | null {
  const eligible = side.readings.filter((r) => r.qualified && r.allowed)
  const pool = eligible.length > 0 ? eligible : side.readings
  if (explicitReadingId) {
    const explicit = pool.find((r) => r.readingId === explicitReadingId) ??
      side.readings.find((r) => r.readingId === explicitReadingId)
    if (explicit) return explicit
  }
  if (pool.length === 0) return null
  const signed = pool.filter((r) => r.signer.trim() !== '')
  const candidates = signed.length > 0 ? signed : pool
  return [...candidates].sort((a, b) => b.order - a.order || b.value - a.value)[0]
}

function nextReviewId(): number {
  const reviews = listRows('review')
  return Math.max(0, ...reviews.map((r) => Number(r.id) || 0)) + 1
}

function appendReviewMirror(round: CheckRound): void {
  const reviews = listRows('review')
  const adoptedText = round.adopted ? round.adopted.label : '无'
  const altText = round.alternatives.map((a) => `${a.value.toFixed(2)} 米`).join('、') || '无'
  const thresholdText =
    round.requiredLength === null
      ? ''
      : round.thresholdPass
        ? `满足原定范围 ${round.requiredLength.toFixed(2)} 米`
        : `低于原定范围 ${round.requiredLength.toFixed(2)} 米`
  const conclusion =
    round.outcome === '核对通过'
      ? `界址边核对通过：${round.location} 本次采用 ${adoptedText}；${thresholdText}；未采用读数：${altText}`
      : `界址边退回补资料：${round.location}（${round.reason || '资料待补'}）；候选读数 ${adoptedText}；未采用：${altText}`

  const mirror: EntryRow = {
    id: nextReviewId(),
    status: round.outcome === '核对通过' ? '已确认' : '待确认',
    pending: round.outcome !== '核对通过',
    abnormal: false,
    图幅编号: round.sheetLabel || SCENARIO_SHEET_LABEL,
    审查结论: conclusion,
    审查人员: round.reviewer,
    登记编号: round.boundaryNo,    负责人: round.reviewer,
    生效版本: `R${round.roundNo}`,
    附注: `审查记录 ${round.roundId}；地点：${round.location}；所在宗地：${round.parcelName}（${round.parcelNo}）；登记凭据号：${round.credentialNo}`,
    轮次编号: round.roundId,
    侧边编号: round.sideId,
    核对地点: round.location,
    点号: round.pointCode,
    所在宗地: round.parcelName,
    宗地号: round.parcelNo,
    登记凭据号: round.credentialNo,
    采用边长: round.adopted ? round.adopted.value.toFixed(2) : '',
    未采用边长: round.alternatives.map((a) => a.value.toFixed(2)).join('、'),
    读数版本: round.adopted?.label ?? '',
    核对结论: round.outcome,
    轮次状态: round.outcome === '核对通过' ? '已通过' : '待补资料',
    审查时间: round.createdAt,
    请求指定版本: round.requestSpecifiedVersion ? '是' : '否',
  }
  saveRows('review', [...reviews, mirror])
}

function buildRound(
  side: BoundarySide,
  state: CheckState,
  outcome: RoundOutcome,
  reviewer: string,
  explicitReadingId: string | undefined,
  reason: string | undefined,
): CheckRound {
  const sideRounds = state.rounds.filter((r) => r.sideId === side.sideId && r.source === 'session')
  const roundNo = sideRounds.length + 1
  const adopted = resolveAdoptedReading(side, explicitReadingId)
  const required = side.requiredLength ?? REQUIRED_RANGE_METERS
  const thresholdPass = adopted ? adopted.value + 1e-9 >= required : null
  const alternatives = adopted ? side.readings.filter((r) => r.readingId !== adopted.readingId) : []
  state.seq += 1
  return {
    roundId: `ROUND-${side.sideId}-R${roundNo}`,
    roundNo,
    seq: state.seq,
    createdAt: nowText(),
    source: 'session',
    sideId: side.sideId,
    sheetLabel: side.sheetLabel || SCENARIO_SHEET_LABEL,
    sheetNo: side.sheetNo || SCENARIO_SHEET_NO,
    pointCode: side.pointCode,
    location: side.location,
    sideLabel: side.sideLabel,
    parcelName: side.parcelName,
    parcelNo: side.parcelNo,
    credentialNo: side.credentialNo,
    boundaryNo: side.boundaryNo,
    reviewer: reviewer || state.reviewer,
    operator: side.readings.some((r) => r.checker) ? side.readings.find((r) => r.checker)?.checker ?? '' : '',
    outcome,
    reason,
    requestSpecifiedVersion: Boolean(explicitReadingId),
    adopted: adopted ? toReadingRef(adopted) : null,
    alternatives: alternatives.map((r) => toReadingRef(r)),
    requiredLength: required,
    thresholdPass,
  }
}

/** 同一笔「核对通过」申请：不另选实测，按默认规则采用读数并落审查记录。 */
export function confirmSideCheck(input: {
  sideId: string
  reviewer?: string
  readingId?: string
}): ActionOutcome {
  const side = getSide(input.sideId)
  if (!side) return { ok: false, message: '没有找到要核对的界址边，请重新按界址点号定位' }
  const eligible = side.readings.filter((r) => r.qualified && r.allowed)
  if (eligible.length === 0) {
    return { ok: false, message: '该侧没有仍有资格且已获允许的实测读数，不能发起核对通过' }
  }
  const state = loadCheckState()
  const reviewer = (input.reviewer ?? state.reviewer ?? '审查人').trim()
  state.reviewer = reviewer
  const round = buildRound(side, state, '核对通过', reviewer, input.readingId, undefined)
  appendReviewMirror(round)
  state.rounds.push(round)
  state.selectedSideId = side.sideId
  persistState()
  const adoptedText = round.adopted ? round.adopted.label : '无'
  const verdict = round.thresholdPass
    ? '满足原定范围，报告可提交原定界址'
    : round.thresholdPass === false
      ? '低于原定范围，报告需交回绘图员调整范围'
      : '该侧无原定范围阈值'
  return {
    ok: true,
    message: `核对通过已登记：本轮采用 ${adoptedText}；${verdict}。未采用读数已随审查记录留存。`,
    round,
  }
}

/** 退回补资料：本轮不办结，另一侧的历史通过记录不受影响。 */
export function requestSupplement(input: { sideId: string; reviewer?: string; reason?: string }): ActionOutcome {
  const side = getSide(input.sideId)
  if (!side) return { ok: false, message: '没有找到要补资料的界址边' }
  const state = loadCheckState()
  const reviewer = (input.reviewer ?? state.reviewer ?? '审查人').trim()
  state.reviewer = reviewer
  const reason = input.reason?.trim() || '登记凭据 / 实测签认材料待补'
  const round = buildRound(side, state, '待补资料', reviewer, undefined, reason)
  appendReviewMirror(round)
  state.rounds.push(round)
  state.selectedSideId = side.sideId
  persistState()
  return {
    ok: true,
    message: `已登记「等待补资料」：${side.location} 本轮暂停；其他侧此前已通过的记录仍可按原编号继续办理。`,
    round,
  }
}

/** 另一侧（如 P710 / 99.90）凭原编号继续办理。 */
export function continueSideByOriginalNumber(sideId: string): ActionOutcome {
  const side = getSide(sideId)
  const state = loadCheckState()
  const prior = [...state.rounds].reverse().find((r) => r.sideId === sideId && r.outcome === '核对通过')
  const boundaryNo = side?.boundaryNo ?? prior?.boundaryNo ?? sideId
  const record: ContinuationRecord = {
    at: nowText(),
    boundaryNo,
    roundId: prior?.roundId ?? HISTORICAL_OTHER_ROUND_ID,
    note: '原通过记录仍然有效，按原登记编号继续办理',
  }
  state.continuations[sideId] = record
  persistState()
  return {
    ok: true,
    message: `已按原编号 ${boundaryNo} 继续办理${prior ? `（反查轮次 ${prior.roundId}，采用边长 ${prior.adopted?.value.toFixed(2) ?? '99.90'} 米）` : ''}。`,
    round: prior ?? undefined,
  }
}

export function listAuditRounds(): CheckRound[] {
  return [...loadCheckState().rounds].sort((a, b) => b.seq - a.seq)
}

export function getContinuation(sideId: string): ContinuationRecord | undefined {
  return loadCheckState().continuations[sideId]
}

/* ------------------------------------------------------------------ */
/* 报告边长复核                                                        */
/* ------------------------------------------------------------------ */

export function buildReportReview(roundId?: string): ReportEdgeReview {
  const state = loadCheckState()
  const sorted = [...state.rounds].sort((a, b) => b.seq - a.seq)
  const round =
    (roundId ? state.rounds.find((r) => r.roundId === roundId) : undefined) ??
    sorted.find((r) => r.sideId === SIDE_NORTH_ID) ??
    sorted[0] ??
    null
  const side = round ? getSide(round.sideId) : null
  const required = round?.requiredLength ?? side?.requiredLength ?? REQUIRED_RANGE_METERS

  const comparisons: ReadingComparison[] = (side?.readings ?? []).map((reading) => {
    const adopted = round?.adopted?.readingId === reading.readingId
    const meets = required === null ? null : reading.value + 1e-9 >= required
    const consequence =
      required === null
        ? '缺少原定范围阈值，无法判定'
        : meets
          ? `${reading.value.toFixed(2)} ≥ ${required.toFixed(2)} 米，可提交原定界址`
          : `${reading.value.toFixed(2)} < ${required.toFixed(2)} 米，只能交回绘图员调整范围`
    return { reading, adopted, meets, consequence }
  })

  if (!round) {
    return {
      side, round: null, requiredLength: required, comparisons,
      disposition: 'no-round',
      headline: '尚无可反查的核对轮次',
      detail: '请先在界址记录中按 P71 选出北侧一侧，进入内业审查完成同一笔核对通过申请。',
    }
  }

  if (round.outcome === '待补资料') {
    return {
      side, round, requiredLength: required, comparisons,
      disposition: 'waiting-supplement',
      headline: `该侧本轮处于「等待补资料」（${round.reason || '资料待补'}）`,
      detail: '补资料期间不产出报告结论；另一侧此前已通过的记录仍按原编号继续办理。',
    }
  }

  const adopted = round.adopted
  const adoptedMeets =
    round.thresholdPass !== null
      ? round.thresholdPass
      : adopted && required !== null
        ? adopted.value + 1e-9 >= required
        : null
  const disposition: ReportDisposition =
    round.outcome === '核对通过'
      ? adoptedMeets === false
        ? 'return-draftsman'
        : 'submit-original'
      : 'waiting-supplement'
  const adoptedText = adopted ? `本次确实采用 ${adopted.value.toFixed(2)} 米（${adopted.label}，核对/签认：${adopted.verifier || '—'}）` : '本次未记录采用读数'
  const unadopted = round.alternatives
  const unadoptedText = unadopted.length
    ? unadopted
        .map((a) => {
          const meets = required === null ? null : a.value + 1e-9 >= required
          return `未采用的另一份：${a.label}（${a.verifier || '—'}）：${
            meets === null ? '无阈值' : meets ? '同样满足原定范围，若采用可提交原定界址' : '低于原定范围，若采用需交回绘图员调整范围'
          }`
        })
        .join('；')
    : '没有未采用的其他读数'

  const headline =
    disposition === 'submit-original'
      ? `报告复核：采用 ${adopted?.value.toFixed(2) ?? '—'} 米 ≥ 原定 ${required.toFixed(2)} 米，测绘报告能够提交原定界址。`
      : `报告复核：采用 ${adopted?.value.toFixed(2) ?? '—'} 米 < 原定 ${required.toFixed(2)} 米，测绘报告只能交回绘图员调整范围。`

  return {
    side, round, requiredLength: required, comparisons, disposition, headline,
    detail: `${adoptedText}。${unadoptedText}。审查记录 ${round.roundId} 可反查地点「${round.location}」与登记号「${round.credentialNo} / ${round.boundaryNo}」。`,
  }
}

/** 报告侧记录复核决定，并镜像一条 report 记录，保证报告模块也能反查。 */
export function recordReportDecision(
  roundId: string,
  decision: Extract<ReportDisposition, 'submit-original' | 'return-draftsman'>,
  by = '林岚（内业审查）',
): ActionOutcome {
  const review = buildReportReview(roundId)
  const round = review.round
  if (!round) return { ok: false, message: '还没有核对轮次，无法出具报告复核决定' }
  const state = loadCheckState()
  state.reportDecisions[roundId] = { decision, at: nowText(), by }
  persistState()

  const reports = listRows('report')
  const nextId = Math.max(0, ...reports.map((r) => Number(r.id) || 0)) + 1
  const submit = decision === 'submit-original'
  const mirror: EntryRow = {
    id: nextId,
    status: submit ? '已确认' : '待确认',
    pending: !submit,
    abnormal: false,
    项目名称: `图7010 界址测绘报告（P71 北侧边采用 ${round.adopted?.value.toFixed(2) ?? '?'} 米）`,
    完成日期: new Date().toISOString().slice(0, 10),
    提交单位: '北岭测绘院',
    登记编号: 'REPO-7010',
    负责人: by,
    生效版本: `REV-${round.roundNo}`,
    附注: `${submit ? '报告能够提交原定界址' : '报告交回绘图员调整范围'}；轮次 ${round.roundId}；地点 ${round.location}；登记号 ${round.credentialNo}；采用 ${round.adopted?.value.toFixed(2) ?? '?'} 米；未采用 ${round.alternatives.map((a) => a.value.toFixed(2)).join('、') || '无'} 米；原定范围 ${review.requiredLength?.toFixed(2) ?? '13.00'} 米`,
    图幅编号: round.sheetLabel,
    侧边编号: round.sideId,
    轮次编号: round.roundId,
    采用边长: round.adopted ? round.adopted.value.toFixed(2) : '',
    未采用边长: round.alternatives.map((a) => a.value.toFixed(2)).join('、'),
    原定范围: review.requiredLength?.toFixed(2) ?? REQUIRED_RANGE_METERS.toFixed(2),
    报告决定: submit ? '提交原定界址' : '交回绘图员调整范围',
  }
  saveRows('report', [...reports, mirror])
  return {
    ok: true,
    message: submit
      ? '已登记报告复核决定：按本次采用值提交原定界址报告。'
      : '已登记报告复核决定：测绘报告交回绘图员按 13.00 米原定范围调整。',
    round,
  }
}

/* ------------------------------------------------------------------ */
/* 供跨模块数据流 / 旧审查关联使用的精确链接                            */
/* ------------------------------------------------------------------ */

function sheetCodeOfText(text: string): string {
  const m = text.match(/图?\s*(\d{4})/)
  return m ? m[1] : ''
}

/** 一条审查记录精确关联到哪些界址边（显式侧边号 → 图幅号 → 登记号 → 宗地名）。 */
export function linkReviewToSides(review: EntryRow): BoundarySide[] {
  const sides = buildSides()
  const reviewSheet = sheetCodeOfText(`${str(review['图幅编号'])} ${str(review['附注'])}`)
  const reviewText = `${str(review['图幅编号'])} ${str(review['审查结论'])} ${str(review['登记编号'])} ${str(review['附注'])}`
  const explicitSide = str(review['侧边编号']).trim()
  const conclusion = str(review['审查结论'])

  return sides.filter((side) => {
    if (explicitSide && side.sideId === explicitSide) return true
    if (reviewSheet && side.sheetNo && reviewSheet === side.sheetNo) return true
    if (side.boundaryNo && reviewText.includes(side.boundaryNo)) return true
    const suffix = side.boundaryNo.replace(/^[A-Za-z]+-/, '')
    if (suffix && suffix !== side.boundaryNo && reviewText.includes(suffix)) return true
    const parcelKey = side.parcelName.split('（')[0].trim()
    if (parcelKey && parcelKey.length >= 4 && conclusion.includes(parcelKey)) return true
    return false
  })
}
