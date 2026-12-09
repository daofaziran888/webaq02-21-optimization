// @ts-nocheck
/**
 * 界址定位核对场景断言 —— P71/P710 精确匹配、选侧、双读数采用规则、
 * 报告阈值处置、审查反查与另一侧原编号续办。
 */
import { describe, it, expect, beforeEach } from 'vitest'
import {
  codeTokenMatches,
  fieldValueMatches,
  parseLength,
  buildSides,
  locateSides,
  resetCheckState,
  confirmSideCheck,
  requestSupplement,
  continueSideByOriginalNumber,
  listAuditRounds,
  buildReportReview,
  recordReportDecision,
  resolveAdoptedReading,
  getContinuation,
} from '../domain/boundary-check'
import { listRows } from '../data/local-store'
import {
  SIDE_NORTH_ID,
  SIDE_OTHER_ID,
  READING_1290_ID,
  READING_1315_ID,
  HISTORICAL_OTHER_ROUND_ID,
} from '../data/boundary-scenario'

beforeEach(() => {
  resetCheckState()
})

describe('编号精确匹配（P71 不得命中 P710）', () => {
  it('codeTokenMatches 区分尾号相邻的点号', () => {
    expect(codeTokenMatches('P71', 'P71')).toBe(true)
    expect(codeTokenMatches('P71', 'P710')).toBe(false)
    expect(codeTokenMatches('P710', 'P710')).toBe(true)
    expect(codeTokenMatches('P710', 'P71')).toBe(false)
    expect(codeTokenMatches('P71', 'P71（北侧）')).toBe(true)
    expect(codeTokenMatches('P71', 'P71/P72')).toBe(true)
    expect(codeTokenMatches('71', 'P71')).toBe(true)
    expect(codeTokenMatches('71', 'P710')).toBe(false)
    expect(codeTokenMatches('p71', 'P71')).toBe(true)
  })

  it('通用筛选对界址点号字段走精确记号匹配', () => {
    const rows = [
      { 界址点号: 'P71' },
      { 界址点号: 'P710' },
    ]
    const hit = rows.filter((r) => fieldValueMatches('界址点号', r['界址点号'], 'P71'))
    expect(hit).toHaveLength(1)
    expect(hit[0]['界址点号']).toBe('P71')
    expect(fieldValueMatches('相邻宗地', '北岭村一号宗地', '一号')).toBe(true)
  })

  it('parseLength 只接受真实边长文本', () => {
    expect(parseLength('12.90')).toBeCloseTo(12.9)
    expect(parseLength('99.90 米')).toBeCloseTo(99.9)
    expect(parseLength('界址记录样例1')).toBeNull()
  })
})

describe('按点号定位与按侧聚合', () => {
  it('P71 只定位到北侧一侧且聚合 12.90 与 13.15 两份读数', () => {
    const found = locateSides('P71')
    expect(found.map((s) => s.sideId)).toEqual([SIDE_NORTH_ID])
    const north = found[0]
    expect(north.pointCode).toBe('P71')
    expect(north.readings.map((r) => r.value).sort((a, b) => a - b)).toEqual([12.9, 13.15])
    expect(north.requiredLength).toBe(13)
    expect(north.parcelName).toContain('北一号宗地')
    expect(north.credentialNo).toBe('BDC-7010-01')
    expect(north.boundaryNo).toBe('BOUN-7010-P71N')
  })

  it('P710 定位到另一侧 99.90，不与 P71 侧混淆', () => {
    const found = locateSides('P710')
    expect(found.map((s) => s.sideId)).toEqual([SIDE_OTHER_ID])
    expect(found[0].readings.map((r) => r.value)).toEqual([99.9])
    expect(found[0].credentialNo).toBe('BDC-7010-03')
  })

  it('buildSides 把同侧边编号的两行读数归并为同一侧', () => {
    const sides = buildSides()
    const north = sides.find((s) => s.sideId === SIDE_NORTH_ID)
    expect(north).toBeDefined()
    expect(north!.rawRows).toHaveLength(2)
  })
})

describe('同一笔核对通过的读数采用规则', () => {
  it('未指定版本时默认采用组长签认且最晚到达的 13.15，保留 12.90 为未采用', () => {
    const north = buildSides().find((s) => s.sideId === SIDE_NORTH_ID)!
    const adopted = resolveAdoptedReading(north)
    expect(adopted!.readingId).toBe(READING_1315_ID)

    const result = confirmSideCheck({ sideId: SIDE_NORTH_ID, reviewer: '林岚（内业审查）' })
    expect(result.ok).toBe(true)
    expect(result.round).toBeDefined()
    const round = result.round!
    expect(round.requestSpecifiedVersion).toBe(false)
    expect(round.adopted!.value).toBeCloseTo(13.15)
    expect(round.alternatives.map((a) => a.value)).toEqual([12.9])
    expect(round.thresholdPass).toBe(true)
    expect(round.requiredLength).toBe(13)

    // 审查记录镜像进 review 存储，字段可反查
    const reviewRows = listRows('review')
    const mirror = reviewRows.find((r) => r['轮次编号'] === round.roundId)
    expect(mirror).toBeDefined()
    expect(String(mirror!['采用边长'])).toBe('13.15')
    expect(String(mirror!['未采用边长'])).toBe('12.90')
    expect(String(mirror!['核对地点'])).toContain('P71')
    expect(String(mirror!['登记凭据号'])).toBe('BDC-7010-01')
    expect(String(mirror!['登记编号'])).toBe('BOUN-7010-P71N')

    const audit = listAuditRounds()
    expect(audit.some((r) => r.roundId === round.roundId)).toBe(true)
  })

  it('报告复核同时读到采用值 13.15 与未采用的 12.90，并给出可提交原定界址', () => {
    confirmSideCheck({ sideId: SIDE_NORTH_ID })
    const review = buildReportReview()
    expect(review.disposition).toBe('submit-original')
    expect(review.round!.adopted!.value).toBeCloseTo(13.15)
    expect(review.round!.alternatives[0].value).toBeCloseTo(12.9)
    const byValue = Object.fromEntries(review.comparisons.map((c) => [c.reading.value, c]))
    expect(byValue[13.15].adopted).toBe(true)
    expect(byValue[13.15].meets).toBe(true)
    expect(byValue[12.9].adopted).toBe(false)
    expect(byValue[12.9].meets).toBe(false)
    expect(byValue[12.9].consequence).toContain('交回绘图员调整范围')
    expect(review.headline).toContain('提交原定界址')

    const decision = recordReportDecision(review.round!.roundId, 'submit-original')
    expect(decision.ok).toBe(true)
    const reportRows = listRows('report')
    expect(reportRows.some((r) => String(r['报告决定']) === '提交原定界址')).toBe(true)
  })

  it('显式采用 12.90 发起新一轮时，报告判定交回绘图员调整范围，13.15 成为未采用另一份', () => {
    const first = confirmSideCheck({ sideId: SIDE_NORTH_ID })
    expect(first.ok).toBe(true)
    const second = confirmSideCheck({ sideId: SIDE_NORTH_ID, readingId: READING_1290_ID })
    expect(second.ok).toBe(true)
    expect(second.round!.requestSpecifiedVersion).toBe(true)
    expect(second.round!.adopted!.value).toBeCloseTo(12.9)
    expect(second.round!.thresholdPass).toBe(false)
    expect(second.round!.alternatives.map((a) => a.value)).toEqual([13.15])

    const review = buildReportReview(second.round!.roundId)
    expect(review.disposition).toBe('return-draftsman')
    expect(review.headline).toContain('交回绘图员调整范围')
    const byValue = Object.fromEntries(review.comparisons.map((c) => [c.reading.value, c]))
    expect(byValue[12.9].adopted).toBe(true)
    expect(byValue[13.15].adopted).toBe(false)
    expect(byValue[13.15].consequence).toContain('可提交原定界址')

    const decision = recordReportDecision(second.round!.roundId, 'return-draftsman')
    expect(decision.ok).toBe(true)
    const reportRows = listRows('report')
    expect(reportRows.some((r) => String(r['报告决定']) === '交回绘图员调整范围')).toBe(true)
  })
})

describe('另一侧 99.90 历史通过与补资料续办', () => {
  it('种子历史轮次保留 99.90 与原登记号，可按原编号继续办理', () => {
    const audit = listAuditRounds()
    const seed = audit.find((r) => r.roundId === HISTORICAL_OTHER_ROUND_ID)!
    expect(seed.sideId).toBe(SIDE_OTHER_ID)
    expect(seed.adopted!.value).toBeCloseTo(99.9)
    expect(seed.credentialNo).toBe('BDC-7010-03')
    expect(seed.boundaryNo).toBe('BOUN-7010-P710')

    const result = continueSideByOriginalNumber(SIDE_OTHER_ID)
    expect(result.ok).toBe(true)
    expect(result.message).toContain('BOUN-7010-P710')
    const cont = getContinuation(SIDE_OTHER_ID)!
    expect(cont.boundaryNo).toBe('BOUN-7010-P710')
    expect(cont.roundId).toBe(HISTORICAL_OTHER_ROUND_ID)
  })

  it('北侧退回补资料后报告处于等待状态，另一侧续办不受影响', () => {
    const hold = requestSupplement({ sideId: SIDE_NORTH_ID, reason: '登记凭据复印件待补' })
    expect(hold.ok).toBe(true)
    expect(hold.round!.outcome).toBe('待补资料')
    const review = buildReportReview(hold.round!.roundId)
    expect(review.disposition).toBe('waiting-supplement')

    const cont = continueSideByOriginalNumber(SIDE_OTHER_ID)
    expect(cont.ok).toBe(true)
    // 历史通过轮次仍在审计链中
    expect(listAuditRounds().some((r) => r.roundId === HISTORICAL_OTHER_ROUND_ID)).toBe(true)
  })

  it('不存在的侧不能核对', () => {
    expect(confirmSideCheck({ sideId: 'NO-SUCH-SIDE' }).ok).toBe(false)
  })
})
