<template>
  <section class="review-panel" data-testid="boundary-review-workbench" aria-label="界址边内业核对工作台">
    <header class="rp-head">
      <div>
        <h3>界址边内业核对</h3>
        <p>按界址点号选定的一侧在此确认：先核对所在宗地与登记凭据，再核对有效实测读数；同一笔核对通过申请不另选读数版本。</p>
      </div>
      <label class="reviewer-field">
        <span>审查人</span>
        <input v-model="reviewer" data-testid="reviewer-input" placeholder="审查人姓名" @change="saveReviewer" />
      </label>
    </header>

    <div class="rp-side-switch">
      <label class="rp-select-wrap">
        <span>当前办理的一侧</span>
        <select v-model="currentSideId" data-testid="review-side-select" @change="onSideChange">
          <option v-for="s in allSides" :key="s.sideId" :value="s.sideId">
            {{ s.pointCode }} · {{ s.sideLabel }} · {{ s.location }}
          </option>
        </select>
      </label>
      <div class="rp-quick-sides">
        <button
          v-for="sid in scenarioSideIds"
          :key="sid"
          type="button"
          class="quick-side-btn"
          :class="{ active: currentSideId === sid }"
          :data-testid="`review-quick-side-${sid}`"
          @click="switchSide(sid)"
        >
          {{ sideShort(sid) }}
        </button>
      </div>
    </div>

    <div v-if="side" class="rp-dossier-card" :data-testid="`review-side-${side.sideId}`">
      <div class="rp-card-title">
        <span class="point-badge">{{ side.pointCode }}</span>
        <strong>{{ side.location }}</strong>
        <span class="sheet-tag">{{ side.sheetLabel }}</span>
      </div>

      <dl class="rp-dossier-grid">
        <div><dt>所在宗地</dt><dd data-testid="review-parcel">{{ side.parcelName }}（{{ side.parcelNo }}）</dd></div>
        <div><dt>登记凭据号</dt><dd data-testid="review-credential">{{ side.credentialNo }}</dd></div>
        <div><dt>界址记录号</dt><dd data-testid="review-boundary-no">{{ side.boundaryNo }}</dd></div>
        <div><dt>邻宗地</dt><dd>{{ side.neighborParcel || '—' }}</dd></div>
        <div><dt>规划原定范围</dt><dd data-testid="review-required">{{ side.requiredLength !== null ? `${side.requiredLength.toFixed(2)} 米` : '—' }}</dd></div>
        <div><dt>侧边状态</dt><dd>{{ sideStatusText(side.sideId) }}</dd></div>
      </dl>

      <p v-if="side.correction" class="correction-banner" data-testid="review-correction-banner">
        ⚠ 该边在选中后被 {{ side.correction.by }} 更正（{{ side.correction.at }}：{{ side.correction.note }}）。
        已按最新边数据核对；另一侧 {{ otherSide?.pointCode ?? 'P710' }} 的 99.90 米原通过记录仍然有效。
      </p>

      <h4 class="rp-subtitle">该侧已获允许的有效实测（{{ side.readings.length }} 份）</h4>
      <ul class="rp-reading-list">
        <li
          v-for="reading in side.readings"
          :key="reading.readingId"
          class="rp-reading"
          :class="{ signed: !!reading.signer }"
          :data-testid="`review-reading-${reading.value.toFixed(2)}`"
        >
          <div class="rp-reading-main">
            <span class="rp-reading-value">{{ reading.value.toFixed(2) }} 米</span>
            <span class="rp-reading-version">{{ reading.versionLabel }}</span>
          </div>
          <div class="rp-reading-roles">
            <span v-if="reading.measurer">测量：{{ reading.measurer }}</span>
            <span v-if="reading.checker" class="role-checker">经办人核对：{{ reading.checker }}</span>
            <span v-if="reading.signer" class="role-signer">组长签认：{{ reading.signer }}（{{ reading.signStatus }}）</span>
            <span class="qual-ok">{{ reading.qualified ? '仍有资格' : '已失效' }}</span>
            <span class="allow-ok">本次同侧核对已允许</span>
          </div>
          <button
            type="button"
            class="btn ghost reading-adopt-btn"
            :data-testid="`confirm-reading-${reading.readingId}`"
            @click="confirmWithReading(reading.readingId)"
          >
            以 {{ reading.value.toFixed(2) }} 米发起新一轮复核
          </button>
        </li>
        <li v-if="side.readings.length === 0" class="rp-empty-readings">该侧没有可核对的数值实测。</li>
      </ul>

      <div class="rp-actions">
        <button
          type="button"
          class="btn primary rp-pass-btn"
          data-testid="confirm-check-pass"
          :disabled="side.readings.filter((r) => r.qualified && r.allowed).length === 0 || busy"
          @click="passCheck"
        >
          核对通过（同一笔申请，不另选实测）
        </button>
        <input
          v-model="supplementReason"
          class="rp-reason-input"
          data-testid="supplement-reason"
          placeholder="补资料说明（可选，如：登记凭据待补）"
        />
        <button type="button" class="btn rp-hold-btn" data-testid="request-supplement" :disabled="busy" @click="holdForSupplement">
          退回补资料
        </button>
      </div>
      <p class="rp-rule-hint" data-testid="adoption-rule-hint">
        确认请求未指定读数版本时，系统按「组长签认版本优先 → 同权威下最晚到达」自动确定本次采用值；
        其余有效实测作为未采用版本一并写入审查记录，报告复核可分别读取。
      </p>
      <p v-if="actionMessage" class="rp-message" :class="actionOk ? 'ok' : 'err'" data-testid="review-action-message" role="status">
        {{ actionMessage }}
      </p>
      <RouterLink class="btn rp-goto-report" data-testid="goto-report-review" to="/report">
        前往测绘报告复核边长 →
      </RouterLink>
    </div>

    <!-- 另一侧：历史通过 + 本轮待办 + 原编号续办 -->
    <section v-if="otherSide" class="rp-other-card" data-testid="other-side-card">
      <h4>另一侧（{{ otherSide.pointCode }} · {{ otherSide.sideLabel }} · {{ otherSide.readings.map((r) => r.value.toFixed(2)).join(' / ') || '—' }} 米）</h4>
      <p class="rp-other-info">
        {{ otherSide.location }}；所在宗地 {{ otherSide.parcelName }}（{{ otherSide.parcelNo }}）；
        登记凭据 {{ otherSide.credentialNo }}；界址记录号 {{ otherSide.boundaryNo }}。
      </p>
      <p class="rp-other-status" data-testid="other-side-status">
        {{ otherSideStatusText }}
      </p>
      <div class="rp-other-actions">
        <button
          type="button"
          class="btn"
          data-testid="continue-original-other"
          @click="continueOther"
        >
          按原编号 {{ otherSide.boundaryNo }} 继续办理
        </button>
        <span v-if="continuation" class="rp-continued" data-testid="continuation-notice">
          ✓ 已于 {{ continuation.at }} 按原编号 {{ continuation.boundaryNo }} 继续办理（反查轮次 {{ continuation.roundId }}）
        </span>
      </div>
    </section>

    <!-- 审查记录反查 -->
    <section class="rp-audit" data-testid="audit-trail">
      <h4>本轮审查记录（可反查实际采用边长 · 地点 · 登记号）</h4>
      <div v-if="rounds.length === 0" class="rp-audit-empty">暂无审查轮次。</div>
      <article
        v-for="round in rounds"
        :key="round.roundId"
        class="audit-round"
        :class="{ seed: round.source === 'seed', hold: round.outcome === '待补资料' }"
        :data-testid="`audit-round-${round.roundId}`"
        :data-adopted="round.adopted?.value ?? ''"
      >
        <header class="audit-head">
          <strong>{{ round.roundId }}</strong>
          <span class="audit-outcome" :class="round.outcome === '核对通过' ? 'ok' : 'hold'">{{ round.outcome }}</span>
          <span class="audit-time">{{ round.createdAt }}（{{ round.source === 'seed' ? '历史记录' : '本轮' }}）</span>
        </header>
        <dl class="audit-grid">
          <div><dt>核对地点</dt><dd data-testid="audit-location">{{ round.location }}</dd></div>
          <div><dt>界址点号</dt><dd>{{ round.pointCode }}</dd></div>
          <div><dt>所在宗地</dt><dd>{{ round.parcelName }}（{{ round.parcelNo }}）</dd></div>
          <div><dt>登记凭据 / 登记号</dt><dd data-testid="audit-credential">{{ round.credentialNo }} ／ {{ round.boundaryNo }}</dd></div>
          <div><dt>本次确实采用边长</dt><dd class="audit-adopted" data-testid="audit-adopted">
            {{ round.adopted ? `${round.adopted.label}；核对/签认：${round.adopted.verifier || '—'}` : '—' }}
          </dd></div>
          <div><dt>未采用的另一份</dt><dd data-testid="audit-alternatives">
            {{ round.alternatives.length ? round.alternatives.map((a) => a.label).join('；') : '无' }}
          </dd></div>
          <div><dt>原定范围 / 判定</dt><dd>
            {{ round.requiredLength !== null ? `${round.requiredLength.toFixed(2)} 米；${round.thresholdPass ? '满足' : '不满足'}` : '无阈值要求' }}
          </dd></div>
          <div><dt>审查人 / 请求版本</dt><dd>{{ round.reviewer }}；{{ round.requestSpecifiedVersion ? '指定了读数版本' : '未指定读数版本（按规则采用）' }}</dd></div>
          <div v-if="round.reason"><dt>补资料原因</dt><dd>{{ round.reason }}</dd></div>
        </dl>
      </article>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { SIDE_NORTH_ID, SIDE_OTHER_ID } from '@/data/boundary-scenario'
import {
  buildSides,
  confirmSideCheck,
  requestSupplement,
  continueSideByOriginalNumber,
  listAuditRounds,
  loadCheckState,
  setReviewer,
  selectSide,
  getContinuation,
  type BoundarySide,
  type CheckRound,
  type ContinuationRecord,
} from '@/domain/boundary-check'

const tick = ref(0)
const busy = ref(false)
const reviewer = ref(loadCheckState().reviewer)
const supplementReason = ref('')
const actionMessage = ref('')
const actionOk = ref(true)
const currentSideId = ref<string>(loadCheckState().selectedSideId ?? SIDE_NORTH_ID)

const allSides = computed<BoundarySide[]>(() => {
  void tick.value
  return buildSides()
})

const scenarioSideIds = [SIDE_NORTH_ID, SIDE_OTHER_ID]

const side = computed<BoundarySide | null>(() => {
  void tick.value
  return allSides.value.find((s) => s.sideId === currentSideId.value) ?? null
})

const otherSide = computed<BoundarySide | null>(() => {
  void tick.value
  return allSides.value.find((s) => s.sideId === SIDE_OTHER_ID) ??
    allSides.value.find((s) => s.pointCode === 'P710') ?? null
})

const rounds = computed<CheckRound[]>(() => {
  void tick.value
  return listAuditRounds()
})

const continuation = computed<ContinuationRecord | undefined>(() => {
  void tick.value
  return getContinuation(SIDE_OTHER_ID)
})

const otherSideStatusText = computed(() => {
  const otherRounds = rounds.value.filter((r) => r.sideId === SIDE_OTHER_ID || r.pointCode === 'P710')
  const passed = otherRounds.find((r) => r.outcome === '核对通过')
  if (continuation.value) {
    return `此前 ${passed?.adopted?.value.toFixed(2) ?? '99.90'} 米的核对通过记录仍有效，已按原编号 ${continuation.value.boundaryNo} 继续办理；本轮未对该侧实际复查。`
  }
  return `此前 99.90 米已有核对通过记录（原编号 ${otherSide.value?.boundaryNo ?? 'BOUN-7010-P710'}）且仍然有效；本次 P71 北侧核对中没有实际复查该侧，故该侧本轮仍为待办，可按原编号继续办理。`
})

function sideShort(sideId: string): string {
  if (sideId === SIDE_NORTH_ID) return 'P71 北侧'
  if (sideId === SIDE_OTHER_ID) return 'P710 另一侧'
  return sideId
}

function sideStatusText(sideId: string): string {
  const round = rounds.value.find((r) => r.sideId === sideId)
  if (!round) return '待办理'
  if (round.outcome === '待补资料') return '等待补资料'
  return `已核对通过（采用 ${round.adopted?.value.toFixed(2) ?? '—'} 米）`
}

function saveReviewer() {
  setReviewer(reviewer.value)
}

function switchSide(sideId: string) {
  currentSideId.value = sideId
  selectSide(sideId)
  actionMessage.value = ''
}

function onSideChange() {
  selectSide(currentSideId.value)
  actionMessage.value = ''
}

function flash(ok: boolean, message: string) {
  actionOk.value = ok
  actionMessage.value = message
  tick.value += 1
}

function passCheck() {
  busy.value = true
  try {
    const result = confirmSideCheck({ sideId: currentSideId.value, reviewer: reviewer.value })
    flash(result.ok, result.message)
  } finally {
    busy.value = false
  }
}

function confirmWithReading(readingId: string) {
  busy.value = true
  try {
    const result = confirmSideCheck({ sideId: currentSideId.value, reviewer: reviewer.value, readingId })
    flash(result.ok, result.message)
  } finally {
    busy.value = false
  }
}

function holdForSupplement() {
  busy.value = true
  try {
    const result = requestSupplement({
      sideId: currentSideId.value,
      reviewer: reviewer.value,
      reason: supplementReason.value,
    })
    flash(result.ok, result.message)
  } finally {
    busy.value = false
  }
}

function continueOther() {
  const result = continueSideByOriginalNumber(SIDE_OTHER_ID)
  flash(result.ok, result.message)
}

onMounted(() => {
  // 从定位页跳来时选中的侧可能是任意侧；若状态里没有则回落到 P71 北侧
  const saved = loadCheckState().selectedSideId
  if (saved && allSides.value.some((s) => s.sideId === saved)) currentSideId.value = saved
  tick.value += 1
})
</script>

<style scoped>
.review-panel {
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 12px;
  padding: 16px;
  margin: 14px 0 18px;
  box-shadow: 0 1px 2px rgb(25 46 39 / 4%);
}
.rp-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; flex-wrap: wrap; }
.rp-head h3 { margin: 0; font-size: 17px; color: #163e32; }
.rp-head p { margin: 6px 0 0; font-size: 12.5px; color: #50665e; line-height: 1.7; max-width: 640px; }
.reviewer-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #50665e; flex: none; }
.reviewer-field input { border: 1px solid #9eafa4; border-radius: 8px; padding: 8px 10px; min-height: 40px; font: inherit; min-width: 180px; }
.rp-side-switch { display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap; margin: 14px 0; }
.rp-select-wrap { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #50665e; flex: 1 1 260px; min-width: 0; }
.rp-select-wrap select { border: 1px solid #9eafa4; border-radius: 8px; padding: 9px 10px; font: inherit; min-height: 42px; background: #fff; width: 100%; }
.rp-quick-sides { display: flex; gap: 8px; flex-wrap: wrap; }
.quick-side-btn { border: 1px solid #9eafa4; background: #f2f5f0; color: #175849; border-radius: 999px; padding: 8px 14px; min-height: 38px; font-size: 13px; font-weight: 700; cursor: pointer; }
.quick-side-btn.active { background: #175849; color: #dce9cc; border-color: #175849; }
.rp-dossier-card, .rp-other-card, .rp-audit { border: 1px solid #e3ebe5; border-radius: 10px; padding: 14px; margin-top: 12px; background: #fafcf9; }
.rp-card-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rp-card-title strong { font-size: 15px; color: #192e27; flex: 1; min-width: 200px; }
.point-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 48px; padding: 3px 10px; border-radius: 999px; background: #173c32; color: #dce9cc; font: 700 14px 'IBM Plex Mono', monospace; }
.sheet-tag { font-size: 11px; background: #e6ede7; color: #344e40; border-radius: 6px; padding: 2px 8px; }
.rp-dossier-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; margin: 12px 0; }
.rp-dossier-grid dt { font-size: 11.5px; color: #50665e; }
.rp-dossier-grid dd { margin: 2px 0 0; font-size: 13px; color: #192e27; word-break: break-all; }
.correction-banner { margin: 8px 0; background: #fef3c7; color: #92400e; border-radius: 8px; padding: 9px 12px; font-size: 12.5px; line-height: 1.7; }
.rp-subtitle { font-size: 14px; color: #163e32; margin: 14px 0 8px; }
.rp-reading-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.rp-reading { border: 1px solid #cfdbd5; border-radius: 10px; background: #fff; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.rp-reading.signed { border-color: #175849; box-shadow: inset 3px 0 0 #175849; }
.rp-reading-main { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.rp-reading-value { font: 700 22px 'IBM Plex Mono', monospace; color: #175849; }
.rp-reading-version { font-size: 13px; color: #344e40; font-weight: 600; }
.rp-reading-roles { display: flex; gap: 6px 12px; flex-wrap: wrap; font-size: 12px; color: #344e40; line-height: 1.6; }
.role-checker { color: #1d4ed8; }
.role-signer { color: #92400e; font-weight: 700; }
.qual-ok { background: #dcfce7; color: #166534; border-radius: 999px; padding: 1px 8px; font-size: 11px; }
.allow-ok { background: #e0ecff; color: #1d4ed8; border-radius: 999px; padding: 1px 8px; font-size: 11px; }
.reading-adopt-btn { align-self: flex-start; min-height: 36px; font-size: 12.5px; padding: 4px 12px; }
.rp-empty-readings { font-size: 13px; color: #50665e; }
.rp-actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 14px; }
.rp-pass-btn { min-height: 52px; padding: 8px 22px; font-size: 15px; font-weight: 800; }
.rp-reason-input { flex: 1 1 200px; min-width: 180px; border: 1px solid #9eafa4; border-radius: 8px; padding: 10px 12px; font: inherit; min-height: 44px; }
.rp-hold-btn { min-height: 44px; }
.rp-rule-hint { font-size: 11.5px; color: #50665e; line-height: 1.7; margin: 10px 0 0; }
.rp-message { border-radius: 8px; padding: 9px 12px; font-size: 13px; line-height: 1.7; margin: 10px 0 0; }
.rp-message.ok { background: #dcfce7; color: #166534; }
.rp-message.err { background: #fee2e2; color: #991b1b; }
.rp-goto-report { display: inline-block; margin-top: 12px; text-decoration: none; }
.rp-other-card h4, .rp-audit h4 { margin: 0 0 8px; font-size: 14px; color: #163e32; }
.rp-other-info { font-size: 12.5px; color: #344e40; line-height: 1.8; margin: 4px 0; }
.rp-other-status { font-size: 12.5px; color: #92400e; background: #fef3c7; border-radius: 8px; padding: 8px 10px; line-height: 1.7; margin: 6px 0; }
.rp-other-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 8px; }
.rp-continued { font-size: 12px; color: #166534; }
.rp-audit { background: #fff; }
.rp-audit-empty { font-size: 13px; color: #50665e; }
.audit-round { border: 1px solid #e3ebe5; border-radius: 10px; padding: 12px; margin-top: 10px; background: #fafcf9; }
.audit-round.seed { border-style: dashed; background: #f6f8f5; }
.audit-round.hold { border-color: #f0c36d; background: #fffaf0; }
.audit-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.audit-head strong { font-family: 'IBM Plex Mono', monospace; font-size: 13px; color: #163e32; }
.audit-outcome { font-size: 11px; border-radius: 999px; padding: 2px 10px; }
.audit-outcome.ok { background: #dcfce7; color: #166534; }
.audit-outcome.hold { background: #fef3c7; color: #92400e; }
.audit-time { font-size: 11px; color: #50665e; }
.audit-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; margin: 10px 0 0; }
.audit-grid dt { font-size: 11.5px; color: #50665e; }
.audit-grid dd { margin: 2px 0 0; font-size: 12.5px; color: #192e27; line-height: 1.6; word-break: break-all; }
.audit-adopted { color: #175849; font-weight: 800; }
@media (max-width: 560px) {
  .rp-dossier-grid, .audit-grid { grid-template-columns: 1fr; }
  .reviewer-field input { min-width: 0; width: 100%; }
  .rp-head { flex-direction: column; }
  .rp-pass-btn { width: 100%; }
  .rp-actions .btn { flex: 1 1 auto; }
}
</style>
