# 测绘外业记录

登记测区控制点与观测手簿，管理仪器台账与坐标转换，生成测绘成果报告。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 测区登记 | `zone` | 测区登记 | 测区名称、坐标范围、作业日期 |
| 控制点记 | `control` | 控制点记 | 点号、X坐标、Y坐标 |
| 水准观测 | `leveling` | 水准观测 | 起点号、终点号、高差值 |
| 导线记录 | `traverse` | 导线记录 | 测站编号、前视点、水平角 |
| 碎部点记 | `detail` | 碎部点记 | 点号、地物名称、连接关系 |
| 外业草图 | `sketch` | 外业草图 | 图幅编号、草图名称、绘制人员 |
| 卫星定位 | `gnss` | 卫星定位 | 点号、卫星数量、定位精度 |
| 实地拍照 | `photo` | 实地拍照 | 照片编号、拍摄对象、拍摄方位 |
| 仪器台账 | `instrument` | 仪器台账 | 仪器编号、检定日期、精度等级 |
| 标石记录 | `monument` | 标石记录 | 点号、标石类型、埋设日期 |
| 坐标转换 | `transform` | 坐标转换 | 源坐标系、目标系、转换参数 |
| 界址记录 | `boundary` | 界址记录 | 界址点号、相邻宗地、边长距离 |
| 内业审查 | `review` | 内业审查 | 图幅编号、审查结论、审查人员 |
| 测绘报告 | `report` | 测绘报告 | 项目名称、完成日期、提交单位 |
| 成果归档 | `archive` | 成果归档 | 档案编号、归档日期、保管期限 |
| 平差计算 | `calc` | 平差计算 | 项目编号、平差方法、闭合精度 |
| 元数据录 | `metadata` | 元数据录 | 项目编号、采用基准、比例尺 |
| 外业交接 | `handover` | 外业交接 | 交出人员、接手人员、交接区域 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `survey-field-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 界址记录定位 → 内业审查核对（图7010 / P71 场景）

针对「按界址点号选侧办理」的专项链路，新增了三块工作台，数据与通用模块共用同一份
`localStorage`（`survey-field-desk:entries`），核对轮次的工作流状态另存在
`survey-field-desk:boundary-check:v1`：

- `src/data/boundary-scenario.ts`：图7010 / P71 场景的规范数据
  （P71 北侧 P71–P72 边两份有效实测 12.90 / 13.15、规划原定范围 13.00 米；
  P710 另一侧 99.90 米的历史通过轮次），并作为 boundary/review/report 种子行追加。
- `src/domain/boundary-check.ts`：
  - `codeTokenMatches` / `fieldValueMatches`：编号记号精确匹配，查 `P71` 不会命中 `P710`，
    同一点的多份实测按「侧边编号 / 图幅+点号+地点」归并为一侧，保证查全；
  - `locateSides` / `buildSides`：按边聚合地点、所在宗地、宗地号、登记凭据号、界址记录号，
    关联只走边自身的图幅号 / 侧边编号 / 登记号 / 宗地名，不用点号前后缀猜邻宗地；
  - `confirmSideCheck`：同一笔「核对通过」申请不指定读数版本时，按
    「组长签认优先 → 同权威最晚到达」确定采用值（默认 13.15 米），另一份（12.90 米）
    作为未采用版本写入 `CheckRound` 并镜像一条 review 记录（含采用边长、地点、登记凭据号）；
    也支持 `readingId` 显式按某份读数发起新一轮复核；
  - `requestSupplement` / `continueSideByOriginalNumber`：退回补资料时暂停本侧，
    另一侧历史通过记录仍按原编号（`BOUN-7010-P710`）继续办理；
  - `buildReportReview` / `recordReportDecision`：报告复核分别读取采用值与未采用值，
    对照 13.00 米阈值给出「提交原定界址（13.15 ≥ 13.00）」或
    「交回绘图员调整范围（12.90 < 13.00）」。
- 界面：
  - `src/components/BoundaryLocatorPanel.vue`（`/boundary` 顶部）：点号定位、固定高度结果视口、
    稳定的「核对操作」坞（`data-testid="check-operation-entry"`）。390×844 视口下在
    P71 / P710 两条输入间切换，核对操作纵向位移为 0（要求 ≤ 48px）；
  - `src/components/SheetAnalysisPanel.vue`：图7010 分析按侧分列读数与凭据，不再把
    12.90 / 13.15 与 99.90 混在一条摘要里；
  - `src/components/BoundaryReviewPanel.vue`（`/review` 顶部）：宗地/凭据核对、两份读数的
    经办人核对与组长签认、单笔核对通过、补资料、另一侧原编号续办、审查轮次反查；
  - `src/components/ReportEdgeReviewPanel.vue`（`/report` 顶部）：采用/未采用边长对照与报告去向。
- 通用筛选 `filterRows` 对编号类字段改用同一套精确记号匹配；窄屏下数据表改为单行紧凑 +
  横向滚动，结果 1→2 条时旧「跨模块数据流分析」入口位移约 45px（原约 155px）。
- 领域断言见 `src/__tests__/boundary-check.test.ts`（12 条，`npm test` 全量 107 条通过）；
  另用 Playwright + 系统 Chromium 在 390×844 视口下完成了 49 项端到端断言
  （检索精度、≤48px 几何位移、默认/指定读数两条采用分支、补资料与原编号续办、
  localStorage 反查、精简夹具注入、dev 与 production 构建各跑一遍）。

