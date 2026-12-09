<template>
  <details class="sheet-analysis" data-testid="sheet-analysis-panel" @toggle="onToggle">
    <summary class="sheet-analysis-toggle" data-testid="sheet-analysis-toggle">
      <span class="sheet-toggle-title">
        <span class="sheet-code">图7010</span>
        界址边分析（按侧分列，不混并读数）
      </span>
      <span class="toggle-indicator">{{ open ? '收起' : '展开' }}</span>
    </summary>
    <div class="sheet-analysis-body" data-testid="sheet-analysis-body">
      <p class="sheet-note">
        同一图幅上的不同界址边分别列示：P71 北侧边的两份实测（12.90 / 13.15）归在该侧；
        P710 另一侧的 99.90 米独立成侧。关联依据是边自身的图幅号、宗地与登记凭据，
        不再按点号前缀或尾号猜邻宗地。
      </p>
      <div v-for="side in sheetSides" :key="side.sideId" class="sheet-side" :data-testid="`sheet-side-${side.sideId}`">
        <header class="sheet-side-head">
          <span class="point-badge">{{ side.pointCode }}</span>
          <strong>{{ side.location }}</strong>
          <span class="side-status" :class="statusClass(side.sideId)">{{ sideStatusText(side.sideId) }}</span>
        </header>
        <dl class="sheet-dossier">
          <div><dt>所在宗地</dt><dd>{{ side.parcelName }}（{{ side.parcelNo }}）</dd></div>
          <div><dt>登记凭据号</dt><dd>{{ side.credentialNo }}</dd></div>
          <div><dt>界址记录号</dt><dd>{{ side.boundaryNo }}</dd></div>
          <div><dt>规划原定范围</dt><dd>{{ side.requiredLength !== null ? `${side.requiredLength.toFixed(2)} 米` : '—' }}</dd></div>
        </dl>
        <ul class="sheet-reading-list">
          <li v-for="reading in side.readings" :key="reading.readingId" class="sheet-reading" :data-testid="`sheet-reading-${reading.value.toFixed(2)}`">
            <span class="reading-value">{{ reading.value.toFixed(2) }} 米</span>
            <span class="reading-meta">
              {{ reading.versionLabel }}
              <template v-if="reading.checker">｜经办人核对：{{ reading.checker }}</template>
              <template v-if="reading.signer">｜组长签认：{{ reading.signer }}</template>
              <span class="qual-tag" :class="reading.qualified ? 'ok' : 'bad'">{{ reading.qualified ? '有效实测' : '不合格' }}</span>
              <span class="allow-tag">本次核对已允许</span>
            </span>
          </li>
          <li v-if="side.readings.length === 0" class="sheet-reading muted">该侧暂无可解析边长读数</li>
        </ul>
        <p v-if="side.correction" class="correction-note" data-testid="sheet-correction">
          并发更正：{{ side.correction.at }} 由 {{ side.correction.by }} 更正该边（{{ side.correction.note }}）；
          不影响其他侧已通过的核对记录。
        </p>
      </div>
      <p v-if="sheetSides.length === 0" class="sheet-empty">图7010 暂未关联到界址边。</p>
    </div>
  </details>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { buildSides, listAuditRounds } from '@/domain/boundary-check'

const open = ref(false)
const refreshTick = ref(0)

function onToggle(event: Event) {
  open.value = (event.target as HTMLDetailsElement).open
}

defineExpose({ refresh: () => { refreshTick.value += 1 } })

const sheetSides = computed(() => {
  void refreshTick.value
  return buildSides().filter((side) => side.sheetNo === '7010' || side.sheetLabel === '图7010')
})

const rounds = computed(() => {
  void refreshTick.value
  return listAuditRounds()
})

function latestRound(sideId: string) {
  return rounds.value.find((r) => r.sideId === sideId)
}

function sideStatusText(sideId: string): string {
  const round = latestRound(sideId)
  if (!round) return '本轮待办'
  if (round.outcome === '待补资料') return '等待补资料'
  return `已核对通过（采用 ${round.adopted?.value.toFixed(2) ?? '—'} 米）`
}

function statusClass(sideId: string): string {
  const round = latestRound(sideId)
  if (!round) return 'st-pending'
  return round.outcome === '待补资料' ? 'st-hold' : 'st-pass'
}
</script>

<style scoped>
.sheet-analysis {
  margin-top: 14px;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 10px;
  background: #fff;
  overflow: hidden;
}
.sheet-analysis-toggle {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 700;
  color: #192e27;
  list-style: none;
  user-select: none;
  min-height: 48px;
}
.sheet-analysis-toggle::-webkit-details-marker { display: none; }
.sheet-toggle-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sheet-code {
  background: #173c32;
  color: #dce9cc;
  border-radius: 6px;
  padding: 2px 8px;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 13px;
}
.toggle-indicator { font-size: 12px; color: #50665e; flex-shrink: 0; }
.sheet-analysis-body { padding: 0 14px 14px; border-top: 1px solid var(--border, #cfdbd5); }
.sheet-note { font-size: 12px; color: #50665e; line-height: 1.7; margin: 10px 0; }
.sheet-side {
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 8px;
  padding: 10px 12px;
  margin-top: 10px;
  background: #fafcf9;
}
.sheet-side-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sheet-side-head strong { font-size: 13px; flex: 1; min-width: 160px; }
.point-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #e6ede7;
  color: #163e32;
  font-weight:  700;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 13px;
}
.side-status { font-size: 11px; padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
.st-pending { background: #eef2f7; color: #50665e; }
.st-pass { background: #dcfce7; color: #166534; }
.st-hold { background: #fef3c7; color: #92400e; }
.sheet-dossier {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 12px;
  margin: 8px 0;
}
.sheet-dossier dt { font-size: 11px; color: #50665e; }
.sheet-dossier dd { margin: 0; font-size: 12px; color: #192e27; word-break: break-all; }
.sheet-reading-list { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.sheet-reading {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 8px;
  border-radius: 6px;
  background: #fff;
  border: 1px solid #e3ebe5;
  font-size: 12px;
}
.reading-value { font: 700 15px 'IBM Plex Mono', monospace; color: #175849; }
.reading-meta { flex: 1; min-width: 180px; color: #344e40; line-height: 1.6; }
.qual-tag, .allow-tag { font-size: 10px; padding: 1px 7px; border-radius: 999px; }
.qual-tag.ok { background: #dcfce7; color: #166534; }
.qual-tag.bad { background: #fee2e2; color: #991b1b; }
.allow-tag { background: #e0ecff; color: #1d4ed8; }
.correction-note { font-size: 11px; color: #92400e; background: #fef3c7; border-radius: 6px; padding: 6px 8px; margin: 8px 0 0; line-height: 1.6; }
.sheet-empty, .muted { color: #50665e; font-size: 12px; }
@media (max-width: 480px) {
  .sheet-dossier { grid-template-columns: 1fr; }
  .reading-meta { min-width: 0; }
}
</style>
