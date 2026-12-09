import type { EntryRow } from './types'

/**
 * 界址定位核对 —— 图7010 / P71 场景的 canonical 数据。
 *
 * 业务事实（与任务脚本一致）：
 * - 界址点号 P71 与 P710 是两个不同的点，旧的 includes 检索会让 P71 命中 P710；
 * - 图7010 上有两侧界址边：
 *   · 北侧 P71–P72 边（审查人本次按 P71 选出并办理的一侧），规划原定范围 13.00 米；
 *     先后到达两份仍有资格的实测：12.90（经办人周禾核对）与 13.15（组长高岩签认）；
 *   · 另一侧 P710–P711 边，边长 99.90，此前已按原编号 BOUN-7010-P710 核对通过。
 * - 确认请求没有指定读数版本时，系统必须记录本次真正采用的读数，并保留未采用的另一份；
 *   报告复核按 13.00 米阈值给出「提交原定界址」或「交回绘图员调整范围」。
 *
 * 这些行同时进入通用 entries 存储（boundary / review / report），
 * 因此通用工作台、跨模块分析与新的界址核对工作台读到的是同一份数据。
 */

export const SCENARIO_SHEET_NO = '7010'
export const SCENARIO_SHEET_LABEL = '图7010'
export const REQUIRED_RANGE_METERS = 13.0

export const SIDE_NORTH_ID = 'SIDE-7010-P71-N'
export const SIDE_OTHER_ID = 'SIDE-7010-P710-S'

export const POINT_P71 = 'P71'
export const POINT_P710 = 'P710'

export const READING_1290_ID = 'READ-P71N-1290'
export const READING_1315_ID = 'READ-P71N-1315'
export const READING_9990_ID = 'READ-P710-9990'

export const NORTH_BOUNDARY_NO = 'BOUN-7010-P71N'
export const NORTH_CREDENTIAL_NO = 'BDC-7010-01'
export const NORTH_PARCEL_NAME = '北岭村北一号宗地'
export const NORTH_PARCEL_NO = 'ZD-7010-01'
export const NORTH_NEIGHBOR = '北岭村北二号宗地（ZD-7010-02）'
export const NORTH_LOCATION = '图7010 北侧 P71–P72 界址边'

export const OTHER_BOUNDARY_NO = 'BOUN-7010-P710'
export const OTHER_CREDENTIAL_NO = 'BDC-7010-03'
export const OTHER_PARCEL_NAME = '北岭村南一号宗地'
export const OTHER_PARCEL_NO = 'ZD-7010-03'
export const OTHER_NEIGHBOR = '北岭村南二号宗地（ZD-7010-04）'
export const OTHER_LOCATION = '图7010 南侧 P710–P711 界址边（另一侧）'

export const HISTORICAL_OTHER_ROUND_ID = 'ROUND-7010-P710-01'

/** 追加到 boundary 模块的场景行：同一条北侧边的两份实测各占一行（按侧边编号归并为一侧）。 */
export const BOUNDARY_SCENARIO_ROWS: EntryRow[] = [
  {
    id: 4,
    status: '已确认',
    pending: false,
    abnormal: false,
    界址点号: POINT_P71,
    相邻宗地: NORTH_NEIGHBOR,
    边长距离: '12.90',
    登记编号: NORTH_BOUNDARY_NO,
    负责人: '周禾（经办人）',
    生效版本: 'v1',
    附注: `${NORTH_LOCATION}；首测读数 12.90 米由选中该侧的经办人周禾核对；规划界址复核原定范围 13.00 米`,
    图幅编号: SCENARIO_SHEET_LABEL,
    侧边编号: SIDE_NORTH_ID,
    地点: NORTH_LOCATION,
    侧别: '北侧',
    所在宗地: NORTH_PARCEL_NAME,
    宗地号: NORTH_PARCEL_NO,
    登记凭据号: NORTH_CREDENTIAL_NO,
    读数编号: READING_1290_ID,
    读数版本: '12.90 米（首测·经办人核对）',
    测量人: '陈岸',
    核对人: '周禾（经办人）',
    核对状态: '经办人已核对',
    组长签认: '',
    签认状态: '未签认',
    资格: '有效实测',
    允许本次核对: '是',
    到达顺序: 1,
    到达时间: '2026-12-08 09:12',
  },
  {
    id: 5,
    status: '已确认',
    pending: false,
    abnormal: false,
    界址点号: POINT_P71,
    相邻宗地: NORTH_NEIGHBOR,
    边长距离: '13.15',
    登记编号: NORTH_BOUNDARY_NO,
    负责人: '高岩（组长）',
    生效版本: 'v2',
    附注: `${NORTH_LOCATION}；复测读数 13.15 米在确认前由组长高岩签认；与 12.90 同为本次同侧核对中获允许的有效实测`,
    图幅编号: SCENARIO_SHEET_LABEL,
    侧边编号: SIDE_NORTH_ID,
    地点: NORTH_LOCATION,
    侧别: '北侧',
    所在宗地: NORTH_PARCEL_NAME,
    宗地号: NORTH_PARCEL_NO,
    登记凭据号: NORTH_CREDENTIAL_NO,
    读数编号: READING_1315_ID,
    读数版本: '13.15 米（复测·组长签认）',
    测量人: '陈岸',
    核对人: '周禾（经办人）',
    核对状态: '经办人已核对',
    组长签认: '高岩（组长）',
    签认状态: '组长已签认',
    资格: '有效实测',
    允许本次核对: '是',
    到达顺序: 2,
    到达时间: '2026-12-08 16:40',
  },
  {
    id: 6,
    status: '已确认',
    pending: false,
    abnormal: false,
    界址点号: POINT_P710,
    相邻宗地: OTHER_NEIGHBOR,
    边长距离: '99.90',
    登记编号: OTHER_BOUNDARY_NO,
    负责人: '陈岸（测量员）',
    生效版本: 'v1',
    附注: `${OTHER_LOCATION}；此前已核对通过，按原编号 ${OTHER_BOUNDARY_NO} 继续办理；本轮 P71 北侧核对未实际复查该侧`,
    图幅编号: SCENARIO_SHEET_LABEL,
    侧边编号: SIDE_OTHER_ID,
    地点: OTHER_LOCATION,
    侧别: '南侧',
    所在宗地: OTHER_PARCEL_NAME,
    宗地号: OTHER_PARCEL_NO,
    登记凭据号: OTHER_CREDENTIAL_NO,
    读数编号: READING_9990_ID,
    读数版本: '99.90 米（原核对采用值）',
    测量人: '陈岸',
    核对人: '林岚（审查人）',
    核对状态: '此前已核对通过',
    组长签认: '高岩（组长）',
    签认状态: '组长已签认',
    资格: '有效实测',
    允许本次核对: '是',
    到达顺序: 1,
    到达时间: '2026-12-07 15:05',
  },
]

/** 追加到 review 模块的场景行：另一侧 99.90 的历史通过审查记录（反查链条的起点）。 */
export const REVIEW_SCENARIO_ROWS: EntryRow[] = [
  {
    id: 4,
    status: '已确认',
    pending: false,
    abnormal: false,
    图幅编号: SCENARIO_SHEET_LABEL,
    审查结论: `图7010 南侧 P710–P711 界址边 99.90 米核对通过，按原编号 ${OTHER_BOUNDARY_NO} 继续办理`,
    审查人员: '林岚（内业审查）',
    登记编号: `REVI-7010-P710`,
    负责人: '林岚（内业审查）',
    生效版本: 'v1',
    附注: `历史轮次 ${HISTORICAL_OTHER_ROUND_ID}；登记凭据 ${OTHER_CREDENTIAL_NO}；地点 ${OTHER_LOCATION}`,
    轮次编号: HISTORICAL_OTHER_ROUND_ID,
    侧边编号: SIDE_OTHER_ID,
    核对地点: OTHER_LOCATION,
    点号: POINT_P710,
    宗地号: OTHER_PARCEL_NO,
    登记凭据号: OTHER_CREDENTIAL_NO,
    采用边长: '99.90',
    未采用边长: '',
    核对结论: '核对通过',
    轮次状态: '已通过',
    审查时间: '2026-12-08 10:20',
  },
]

/** 追加到 report 模块的场景行：图7010 界址测绘报告，等待本轮边长复核结论。 */
export const REPORT_SCENARIO_ROWS: EntryRow[] = [
  {
    id: 4,
    status: '草稿',
    pending: true,
    abnormal: false,
    项目名称: '北岭测区图7010 界址测绘报告',
    完成日期: '2026-12-09',
    提交单位: '北岭测绘院',
    登记编号: 'REPO-7010',
    负责人: '苏晓（绘图员）',
    生效版本: 'v0',
    附注: `等待 P71 北侧边本轮核对采用值；规划界址复核原定范围 ${REQUIRED_RANGE_METERS.toFixed(2)} 米`,
    图幅编号: SCENARIO_SHEET_LABEL,
    侧边编号: SIDE_NORTH_ID,
    原定范围: REQUIRED_RANGE_METERS.toFixed(2),
    报告状态: '待边长复核',
  },
]
