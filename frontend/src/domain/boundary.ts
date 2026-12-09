import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'
import { buildSides, linkReviewToSides } from './boundary-check'

export const MODULE = 'boundary'
export const ENTITY = '界址记录'
export const NAME = '界址记录'
export const OPERATION_TERM = "记录界址"
export const FIELDS = ["界址点号", "相邻宗地", "边长距离", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["界址点号", "相邻宗地", "边长距离"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录界址": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}

/** 界址边长统计 */
export function boundaryLengthStats(): { total: number; max: number; min: number; count: number } {
  const lengths = listRows('boundary')
    .map(r => parseFloat(String(r['边长距离'])))
    .filter(l => !isNaN(l))
  if (lengths.length === 0) return { total: 0, max: 0, min: 0, count: 0 }
  return {
    total: lengths.reduce((s, l) => s + l, 0),
    max: Math.max(...lengths),
    min: Math.min(...lengths),
    count: lengths.length,
  }
}

/** 按相邻宗地分组界址点 */
export function boundaryByParcel(): Map<string, EntryRow[]> {
  const map = new Map<string, EntryRow[]>()
  for (const b of listRows('boundary')) {
    const parcel = String(b['相邻宗地'])
    if (!map.has(parcel)) map.set(parcel, [])
    map.get(parcel)!.push(b)
  }
  return map
}

/** 检查界址记录是否有对应的内业审查（按图幅/侧边/登记号精确关联，不再用点号前缀） */
export function boundaryReviewMatched(): { matched: number; unmatched: number } {
  const boundaries = listRows('boundary')
  const reviews = listRows('review')
  const linkedRowIds = new Set<number>()
  for (const review of reviews) {
    for (const side of linkReviewToSides(review)) {
      for (const row of side.rawRows) linkedRowIds.add(Number(row.id))
    }
  }
  let matched = 0
  let unmatched = 0
  for (const b of boundaries) {
    if (linkedRowIds.has(Number(b.id))) matched++
    else unmatched++
  }
  return { matched, unmatched }
}

/** 界址点的邻宗地数量（查验是否有多宗共用界址点） */
export function multiParcelBoundaryPoints(): EntryRow[] {
  const byPoint = new Map<string, number>()
  for (const b of listRows('boundary')) {
    const pt = String(b['界址点号'])
    byPoint.set(pt, (byPoint.get(pt) || 0) + 1)
  }
  const multiPtNos = new Set([...byPoint.entries()].filter(([, n]) => n > 1).map(([pt]) => pt))
  return listRows('boundary').filter(b => multiPtNos.has(String(b['界址点号'])))
}