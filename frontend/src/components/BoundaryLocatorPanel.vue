<template>
  <section class="locator-card" data-testid="boundary-locator" aria-label="界址点号定位与选侧核对">
    <header class="locator-head">
      <div>
        <h3>界址记录定位 · 按点号选侧</h3>
        <p>输入界址点号精确选出要办理的一侧（P71 不会再带出 P710），确认宗地与登记凭据后进入内业审查核对。</p>
      </div>
    </header>

    <form class="locator-search" @submit.prevent="doQuery">
      <label class="locator-field">
        <span>界址点号</span>
        <input
          v-model="query"
          data-testid="boundary-point-input"
          placeholder="如 P71 / P710"
          autocomplete="off"
          aria-label="界址点号查询输入"
        />
      </label>
      <button class="btn primary locator-query-btn" data-testid="boundary-query" type="submit">定位</button>
      <button class="btn ghost locator-clear-btn" data-testid="boundary-clear" type="button" @click="clearQuery">清空</button>
    </form>

    <div class="quick-queries" aria-label="常用点号">
      <button
        v-for="code in quickCodes"
        :key="code"
        type="button"
        class="quick-chip"
        :data-testid="`quick-query-${code}`"
        @click="quickQuery(code)"
      >
        {{ code }}
      </button>
      <span class="match-hint">点号按编号记号精确匹配，同一点的多份实测归为同一侧</span>
    </div>

    <p class="locator-meta" data-testid="boundary-result-meta" aria-live="polite">{{ metaText }}</p>

    <!-- 固定高度结果视口：1 条与 2 条结果切换时不推动下方核对操作 -->
    <div class="side-list" data-testid="side-list">
      <article
        v-for="side in sides"
        :key="side.sideId"
        class="side-card"
        :data-testid="`side-card-${side.sideId}`"
        :data-point="side.pointCode"
      >
        <div class="side-card-top">
          <span class="point-badge" :data-testid="`point-badge-${side.pointCode}`">{{ side.pointCode }}</span>
          <span class="side-label">{{ side.sideLabel }}</span>
          <span class="sheet-tag">{{ side.sheetLabel || '未关联图幅' }}</span>
          <span v-if="side.correction" class="corrected-tag" data-testid="corrected-tag">该边已被他人更正</span>
        </div>

        <dl class="side-dossier">
          <div class="dossier-row"><dt>地点</dt><dd data-testid="side-location">{{ side.location }}</dd></div>
          <div class="dossier-row"><dt>所在宗地</dt><dd>{{ side.parcelName }}（{{ side.parcelNo }}）</dd></div>
          <div class="dossier-row"><dt>相邻宗地</dt><dd>{{ side.neighborParcel || '—' }}</dd></div>
          <div class="dossier-row"><dt>登记凭据</dt><dd data-testid="side-credential">{{ side.credentialNo }}</dd></div>
          <div class="dossier-row"><dt>界址记录号</dt><dd>{{ side.boundaryNo }}</dd></div>
        </dl>

        <div class="reading-chips">
          <span
            v-for="reading in side.readings"
            :key="reading.readingId"
            class="reading-chip"
            :class="{ signed: !!reading.signer }"
            :data-testid="`locator-reading-${reading.value.toFixed(2)}`"
          >
            <strong>{{ reading.value.toFixed(2) }} 米</strong>
            <small>{{ readingRoleText(reading) }}</small>
          </span>
          <span v-if="side.readings.length === 0" class="muted-chip">该侧记录暂无数值边长</span>
        </div>

        <p v-if="side.correction" class="correction-note">
          并发更正：{{ side.correction.at }} 由 {{ side.correction.by }} 更正（{{ side.correction.note }}）。
          以最新边数据办理，其他侧已通过的 99.90 米记录仍然有效。
        </p>

        <div class="side-card-actions">
          <button
            class="btn select-btn"
            type="button"
            :data-testid="`select-side-${side.sideId}`"
            :aria-pressed="selectedId === side.sideId"
            @click="choose(side)"
          >
            {{ selectedId === side.sideId ? '✓ 已选择这一侧' : '选择这一侧' }}
          </button>
          <button
            class="link quick-check"
            type="button"
            :data-testid="`quick-check-${side.sideId}`"
            @click="chooseAndGo(side)"
          >
            核对该侧 →
          </button>
          <button
            class="link correction-sim"
            type="button"
            :data-testid="`simulate-correct-${side.sideId}`"
            @click="simulateCorrection(side)"
          >
            模拟他人更正此边
          </button>
        </div>
      </article>

      <div v-if="sides.length === 0" class="side-empty" data-testid="side-empty">
        没有查到点号完全一致的界址边。P71 与 P710 是不同界址点，请核对点号后重试。
      </div>
    </div>

    <!-- 稳定核对操作坞：纵向位置不随结果条数变化 -->
    <div class="check-dock" data-testid="check-dock">
      <div class="dock-summary">
        <template v-if="selected">
          <strong data-testid="selected-side-label">{{ selected.pointCode }} · {{ selected.sideLabel }}</strong>
          <span class="dock-meta" data-testid="selected-side-meta">
            {{ selected.parcelName }}｜登记凭据 {{ selected.credentialNo }}｜{{ selected.location }}
          </span>
        </template>
        <span v-else class="dock-placeholder">请先在上方按界址点号选出要办理的一侧</span>
      </div>
      <button
        class="btn primary check-op"
        type="button"
        data-testid="check-operation-entry"
        :disabled="!selected"
        aria-label="核对操作：进入内业审查确认核对"
        @click="goReview"
      >
        <span class="check-op-title">核对操作</span>
        <span class="check-op-sub">进入内业审查确认核对</span>
      </button>
    </div>

    <p v-if="notice" class="locator-notice" data-testid="locator-notice" role="status">{{ notice }}</p>

    <SheetAnalysisPanel ref="sheetAnalysisRef" />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import SheetAnalysisPanel from '@/components/SheetAnalysisPanel.vue'
import {
  locateSides,
  selectSide,
  getSelectedSideId,
  recordCorrection,
  type BoundarySide,
  type Reading,
} from '@/domain/boundary-check'

const router = useRouter()
const query = ref('')
const appliedQuery = ref('')
const sides = ref<BoundarySide[]>([])
const selectedId = ref<string | null>(null)
const notice = ref('')
const sheetAnalysisRef = ref<{ refresh: () => void } | null>(null)

const quickCodes = ['P71', 'P710']

const selected = computed(() => sides.value.find((s) => s.sideId === selectedId.value) ?? null)

const metaText = computed(() => {
  if (appliedQuery.value.trim() === '') {
    return `共 ${sides.value.length} 个界址边分组（默认展示全部，可输入 P71 精确定位）`
  }
  const sideCount = sides.value.length
  const readingCount = sides.value.reduce((sum, s) => sum + s.readings.length, 0)
  return `点号「${appliedQuery.value}」精确命中 ${sideCount} 侧、${readingCount} 份实测读数；已排除尾号相近的其他点`
})

function refresh() {
  sides.value = locateSides(appliedQuery.value)
  if (selectedId.value && !sides.value.some((s) => s.sideId === selectedId.value)) {
    // 选中侧不在当前查询结果中时仍保留选择（坞内展示），不随查询清空
    const all = locateSides('')
    const kept = all.find((s) => s.sideId === selectedId.value)
    if (kept) sides.value = [kept, ...sides.value.filter((s) => s.sideId !== kept.sideId)]
  }
  sheetAnalysisRef.value?.refresh?.()
}

function doQuery() {
  appliedQuery.value = query.value.trim()
  notice.value = ''
  refresh()
}

function quickQuery(code: string) {
  query.value = code
  appliedQuery.value = code
  notice.value = ''
  refresh()
}

function clearQuery() {
  query.value = ''
  appliedQuery.value = ''
  notice.value = ''
  refresh()
}

function choose(side: BoundarySide) {
  selectedId.value = side.sideId
  selectSide(side.sideId)
  notice.value = `已选择 ${side.pointCode} 的${side.sideLabel}：${side.parcelName}，登记凭据 ${side.credentialNo}。可进入内业审查核对。`
}

function goReview() {
  if (!selectedId.value) return
  selectSide(selectedId.value)
  void router.push('/review')
}

function chooseAndGo(side: BoundarySide) {
  choose(side)
  void router.push('/review')
}

function simulateCorrection(side: BoundarySide) {
  recordCorrection(side.sideId, '陈岸（另一测量员）', '更正该边点号连线与边长版本说明')
  notice.value = `检测到他人刚更正了 ${side.pointCode} 这一侧；已按最新边数据定位，其他侧（如 P710 的 99.90 米）原核对记录不受影响。`
  refresh()
}

function readingRoleText(r: Reading): string {
  const roles: string[] = []
  if (r.checker) roles.push(`经办人核对 ${r.checker.replace(/（.*?）/g, '')}`)
  if (r.signer) roles.push(`组长签认 ${r.signer.replace(/（.*?）/g, '')}`)
  if (!roles.length) roles.push(r.qualified ? '有效实测' : '实测')
  return roles.join(' · ')
}

onMounted(() => {
  selectedId.value = getSelectedSideId()
  refresh()
})
</script>

<style scoped>
.locator-card {
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 12px;
  padding: 16px;
  margin: 14px 0 18px;
  box-shadow: 0 1px 2px rgb(25 46 39 / 4%);
}
.locator-head h3 { margin: 0; font-size: 17px; color: #163e32; }
.locator-head p { margin: 6px 0 0; font-size: 12.5px; color: #50665e; line-height: 1.7; }
.locator-search {
  display: flex;
  gap: 8px;
  align-items: flex-end;
  margin-top: 14px;
}
.locator-field { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.locator-field span { font-size: 12px; color: #50665e; }
.locator-field input {
  width: 100%;
  min-width: 0;
  font: inherit;
  border: 1px solid #9eafa4;
  border-radius: 8px;
  padding: 10px 12px;
  min-height: 44px;
}
.locator-query-btn, .locator-clear-btn { min-height: 44px; padding: 0 18px; white-space: nowrap; }
.quick-queries { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.quick-chip {
  border: 1px solid #9eafa4;
  background: #f2f5f0;
  color: #175849;
  border-radius: 999px;
  padding: 5px 14px;
  font: 700 13px 'IBM Plex Mono', monospace;
  cursor: pointer;
  min-height: 32px;
}
.quick-chip:hover { background: #dce9cc; }
.match-hint { font-size: 11px; color: #50665e; flex: 1; min-width: 200px; line-height: 1.5; }
.locator-meta { font-size: 12px; color: #344e40; margin: 10px 0 8px; min-height: 36px; line-height: 1.5; }
.side-list {
  height: 232px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid #e3ebe5;
  border-radius: 10px;
  background: #fafcf9;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.side-card {
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 10px;
  padding: 12px;
  flex: none;
  /* 固定最小卡高并把操作行钉在卡底：P71（两份读数）与 P710（一份）切换时，
     卡内「选择/核对」按钮的文档纵向位置也保持一致。 */
  min-height: 380px;
  display: flex;
  flex-direction: column;
}
.side-card-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.point-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 48px;
  padding: 3px 10px;
  border-radius: 999px;
  background: #173c32;
  color: #dce9cc;
  font: 700 14px 'IBM Plex Mono', monospace;
}
.side-label { font-weight: 700; font-size: 14px; color: #192e27; }
.sheet-tag { font-size: 11px; background: #e6ede7; color: #344e40; border-radius: 6px; padding: 2px 8px; }
.corrected-tag { font-size: 11px; background: #fef3c7; color: #92400e; border-radius: 999px; padding: 2px 8px; }
.side-dossier { margin: 8px 0; display: flex; flex-direction: column; gap: 3px; }
.dossier-row { display: flex; gap: 8px; font-size: 12px; line-height: 1.5; }
.dossier-row dt { flex: 0 0 64px; color: #50665e; }
.dossier-row dd { margin: 0; color: #192e27; word-break: break-all; }
.reading-chips { display: flex; gap: 8px; flex-wrap: wrap; margin: 6px 0; }
.reading-chip {
  display: inline-flex;
  flex-direction: column;
  gap: 2px;
  border: 1px solid #b9cdc0;
  background: #f2f7f3;
  border-radius: 8px;
  padding: 6px 10px;
  min-width: 132px;
}
.reading-chip.signed { border-color: #175849; background: #e6f0e9; }
.reading-chip strong { font: 700 16px 'IBM Plex Mono', monospace; color: #175849; }
.reading-chip small { font-size: 10.5px; color: #50665e; line-height: 1.4; }
.muted-chip { font-size: 12px; color: #50665e; }
.correction-note { font-size: 11px; color: #92400e; background: #fef3c7; border-radius: 6px; padding: 6px 8px; line-height: 1.6; margin: 6px 0 0; }
.side-card-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: auto; padding-top: 12px; }
.select-btn { min-height: 38px; padding: 6px 16px; }
.quick-check, .correction-sim { font-size: 13px; min-height: auto; padding: 4px 2px; }
.correction-sim { color: #92400e; }
.side-empty { text-align: center; color: #50665e; font-size: 13px; padding: 28px 12px; line-height: 1.8; }
.check-dock {
  margin-top: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  border: 1px solid #175849;
  border-radius: 12px;
  background: linear-gradient(180deg, #f4f9f5, #e9f2ec);
  padding: 12px 14px;
  min-height: 76px;
}
.dock-summary { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dock-summary strong { font-size: 14px; color: #163e32; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dock-meta { font-size: 11.5px; color: #50665e; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dock-placeholder { font-size: 13px; color: #7a8a82; }
.check-op {
  flex: none;
  min-height: 52px;
  padding: 6px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  border-radius: 10px;
}
.check-op-title { font-size: 16px; font-weight: 800; letter-spacing: 0.08em; }
.check-op-sub { font-size: 11px; font-weight: 400; opacity: 0.9; }
.check-op:disabled { opacity: 0.5; cursor: not-allowed; }
.locator-notice { margin: 10px 2px 0; font-size: 12.5px; color: #166534; background: #dcfce7; border-radius: 8px; padding: 8px 10px; line-height: 1.6; }
@media (max-width: 480px) {
  .locator-card { padding: 12px; }
  .locator-search { flex-wrap: nowrap; }
  .locator-query-btn, .locator-clear-btn { padding: 0 12px; font-size: 13px; }
  .side-list { height: 224px; padding: 8px; }
  .check-dock { flex-direction: row; padding: 10px; gap: 10px; }
  .check-op { padding: 6px 14px; min-height: 52px; }
  .check-op-title { font-size: 15px; }
}
</style>
