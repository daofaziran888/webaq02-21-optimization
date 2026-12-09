<template>
  <section class="report-edge-panel" data-testid="report-edge-review" aria-label="测绘报告边长复核">
    <header class="rep-head">
      <div>
        <h3>测绘报告 · 界址边长复核</h3>
        <p>分别读取本轮核对确实采用的边长与未采用的另一份有效实测，按规划原定范围 13.00 米判定报告去向。</p>
      </div>
      <label class="rep-round-field">
        <span>核对轮次</span>
        <select v-model="roundId" data-testid="report-round-select" @change="refresh">
          <option v-for="r in rounds" :key="r.roundId" :value="r.roundId">
            {{ r.roundId }}｜{{ r.pointCode }} {{ r.location }}｜{{ r.outcome }}
          </option>
          <option v-if="rounds.length === 0" value="">暂无轮次</option>
        </select>
      </label>
    </header>

    <div v-if="review.round" class="rep-body">
      <div class="rep-headline" :class="dispositionClass" data-testid="report-headline">
        {{ review.headline }}
      </div>
      <p class="rep-detail" data-testid="report-detail">{{ review.detail }}</p>

      <div class="rep-adopted-grid">
        <div class="rep-adopted-card adopted" data-testid="report-adopted-card">
          <span class="rep-card-label">本次确实采用</span>
          <strong class="rep-big-value" data-testid="report-adopted-value">
            {{ review.round.adopted ? `${review.round.adopted.value.toFixed(2)} 米` : '—' }}
          </strong>
          <span class="rep-card-meta">{{ review.round.adopted?.label ?? '—' }}</span>
          <span class="rep-card-meta">核对/签认：{{ review.round.adopted?.verifier || '—' }}</span>
          <span class="rep-card-meta">审查记录：{{ review.round.roundId }}｜地点：{{ review.round.location }}｜登记号：{{ review.round.credentialNo }}／{{ review.round.boundaryNo }}</span>
        </div>
        <div class="rep-adopted-card unadopted" data-testid="report-unadopted-card">
          <span class="rep-card-label">未采用的另一份</span>
          <strong class="rep-big-value" data-testid="report-unadopted-value">
            {{ review.round.alternatives.length ? `${review.round.alternatives[0].value.toFixed(2)} 米` : '无' }}
          </strong>
          <span class="rep-card-meta" v-for="alt in review.round.alternatives" :key="alt.readingId">
            {{ alt.label }}｜{{ alt.verifier || '—' }}
          </span>
          <span class="rep-card-meta" v-if="review.round.alternatives.length === 0">该轮只有一份读数</span>
        </div>
      </div>

      <table class="rep-compare-table" data-testid="report-compare-table">
        <thead>
          <tr>
            <th>实测读数</th>
            <th>来源 / 签认</th>
            <th>对比原定范围 {{ review.requiredLength?.toFixed(2) ?? '13.00' }} 米</th>
            <th>报告复核结论</th>
            <th>是否本次采用</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="cmp in review.comparisons"
            :key="cmp.reading.readingId"
            :data-testid="`report-comparison-${cmp.reading.value.toFixed(2)}`"
            :class="{ 'row-adopted': cmp.adopted }"
          >
            <td class="num">{{ cmp.reading.value.toFixed(2) }} 米</td>
            <td>{{ cmp.reading.versionLabel }}<br /><span class="muted">{{ cmp.reading.signer || cmp.reading.checker || cmp.reading.measurer }}</span></td>
            <td>{{ cmp.meets === null ? '—' : cmp.meets ? '满足（≥）' : '不满足（&lt;）' }}</td>
            <td>{{ cmp.consequence }}</td>
            <td>
              <span class="adopt-flag" :class="cmp.adopted ? 'yes' : 'no'">
                {{ cmp.adopted ? '✓ 本次采用' : '未采用' }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      <div class="rep-actions">
        <button
          v-if="review.disposition === 'submit-original'"
          type="button"
          class="btn primary rep-submit-btn"
          data-testid="submit-original-report"
          @click="decide('submit-original')"
        >
          提交测绘报告（按原定界址）
        </button>
        <button
          v-if="review.disposition === 'return-draftsman'"
          type="button"
          class="btn rep-return-btn"
          data-testid="return-to-draftsman"
          @click="decide('return-draftsman')"
        >
          交回绘图员调整范围
        </button>
        <p v-if="review.disposition === 'waiting-supplement'" class="rep-waiting" data-testid="report-waiting">
          该轮正在等待补资料，暂不出具报告提交/退回决定；补资料完成后重新核对。
        </p>
        <p v-if="decision" class="rep-decision" :class="decision.decision === 'submit-original' ? 'ok' : 'warn'" data-testid="report-decision-record">
          已登记报告决定（{{ decision.at }}，{{ decision.by }}）：
          {{ decision.decision === 'submit-original' ? '报告能够提交原定界址' : '测绘报告只能交回绘图员调整范围' }}。
        </p>
        <p v-if="message" class="rep-message" :class="ok ? 'ok' : 'err'" data-testid="report-decision-message" role="status">{{ message }}</p>
      </div>
    </div>

    <div v-else class="rep-empty" data-testid="report-empty-round">
      暂无界址核对轮次。请先到「界址记录」按 P71 选出北侧一侧，在「内业审查」完成核对通过。
      <RouterLink class="rep-link" to="/boundary">去界址记录定位 →</RouterLink>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import {
  buildReportReview,
  listAuditRounds,
  loadCheckState,
  recordReportDecision,
  type CheckRound,
  type ReportDisposition,
} from '@/domain/boundary-check'

const tick = ref(0)
const rounds = ref<CheckRound[]>([])
const roundId = ref('')
const message = ref('')
const ok = ref(true)

const review = computed(() => {
  void tick.value
  return buildReportReview(roundId.value || undefined)
})

const decision = computed(() => {
  void tick.value
  if (!review.value.round) return undefined
  return loadCheckState().reportDecisions[review.value.round.roundId]
})

const dispositionClass = computed(() => {
  switch (review.value.disposition) {
    case 'submit-original': return 'hl-pass'
    case 'return-draftsman': return 'hl-return'
    case 'waiting-supplement': return 'hl-hold'
    default: return 'hl-empty'
  }
})

function refresh() {
  rounds.value = listAuditRounds()
  if (!roundId.value && rounds.value.length > 0) {
    const north = rounds.value.find((r) => r.sideId === 'SIDE-7010-P71-N')
    roundId.value = (north ?? rounds.value[0]).roundId
  }
  tick.value += 1
}

function decide(decisionValue: Extract<ReportDisposition, 'submit-original' | 'return-draftsman'>) {
  if (!review.value.round) return
  const result = recordReportDecision(review.value.round.roundId, decisionValue)
  ok.value = result.ok
  message.value = result.message
  refresh()
}

onMounted(refresh)
</script>

<style scoped>
.report-edge-panel {
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 12px;
  padding: 16px;
  margin: 14px 0 18px;
  box-shadow: 0 1px 2px rgb(25 46 39 / 4%);
}
.rep-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; flex-wrap: wrap; }
.rep-head h3 { margin: 0; font-size: 17px; color: #163e32; }
.rep-head p { margin: 6px 0 0; font-size: 12.5px; color: #50665e; line-height: 1.7; max-width: 660px; }
.rep-round-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #50665e; flex: none; min-width: 260px; }
.rep-round-field select { border: 1px solid #9eafa4; border-radius: 8px; padding: 9px 10px; font: inherit; min-height: 42px; background: #fff; max-width: 100%; }
.rep-body { margin-top: 14px; display: flex; flex-direction: column; gap: 12px; }
.rep-headline { border-radius: 10px; padding: 12px 14px; font-size: 15px; font-weight: 800; line-height: 1.7; }
.hl-pass { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
.hl-return { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
.hl-hold { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
.hl-empty { background: #eef2f7; color: #50665e; }
.rep-detail { margin: 0; font-size: 13px; color: #344e40; line-height: 1.9; background: #fafcf9; border: 1px solid #e3ebe5; border-radius: 8px; padding: 10px 12px; }
.rep-adopted-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.rep-adopted-card { border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 4px; border: 1px solid; }
.rep-adopted-card.adopted { background: #f0fdf4; border-color: #86efac; }
.rep-adopted-card.unadopted { background: #fffbeb; border-color: #fcd34d; }
.rep-card-label { font-size: 12px; font-weight: 700; color: #50665e; }
.rep-big-value { font: 800 30px 'IBM Plex Mono', monospace; color: #175849; }
.unadopted .rep-big-value { color: #92400e; }
.rep-card-meta { font-size: 11.5px; color: #50665e; line-height: 1.6; word-break: break-all; }
.rep-compare-table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid var(--border, #cfdbd5); border-radius: 10px; overflow: hidden; }
.rep-compare-table th, .rep-compare-table td { border-bottom: 1px solid #e3ebe5; padding: 10px 12px; font-size: 12.5px; text-align: left; vertical-align: top; }
.rep-compare-table th { background: #e6ede7; color: #344e40; white-space: nowrap; }
.rep-compare-table td.num { font-family: 'IBM Plex Mono', monospace; font-weight: 700; white-space: nowrap; }
.rep-compare-table tr.row-adopted { background: #f4faf6; }
.muted { color: #7a8a82; font-size: 11px; }
.adopt-flag { font-size: 11px; padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
.adopt-flag.yes { background: #dcfce7; color: #166534; font-weight: 700; }
.adopt-flag.no { background: #eef2f7; color: #50665e; }
.rep-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.rep-submit-btn, .rep-return-btn { min-height: 52px; padding: 8px 24px; font-size: 15px; font-weight: 800; }
.rep-return-btn { background: #b42318; border-color: #b42318; color: #fff; }
.rep-waiting { margin: 0; color: #92400e; font-size: 13px; }
.rep-decision, .rep-message { margin: 0; border-radius: 8px; padding: 9px 12px; font-size: 13px; line-height: 1.7; width: 100%; }
.rep-decision.ok, .rep-message.ok { background: #dcfce7; color: #166534; }
.rep-decision.warn, .rep-message.err { background: #fee2e2; color: #991b1b; }
.rep-empty { font-size: 13px; color: #50665e; line-height: 2; padding: 20px 4px; }
.rep-link { color: #1f6feb; margin-left: 6px; }
@media (max-width: 640px) {
  .rep-adopted-grid { grid-template-columns: 1fr; }
  .rep-round-field { min-width: 0; width: 100%; }
  .rep-compare-table { display: block; overflow-x: auto; white-space: normal; }
  .rep-compare-table thead, .rep-compare-table tbody { display: table; width: 720px; }
}
</style>
