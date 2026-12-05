<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { stationNames, previewMerge } from '../domain/merge'
import type { WeatherCheck } from '../domain/merge'
import { useWorkspace, workspace } from '../store'

const app = useWorkspace()
const editable = computed(() => app.state.role === 'operator')
const first = ref('')
const second = ref('')
const keep = ref('')
const error = ref('')

const names = computed(() => stationNames(app.state.items, app.state.aliases ?? {}))

// 规则页改动后，预览随当前转移条目重算；无关改动不影响已选的站点。
const preview = computed(() => previewMerge(app.state.items, app.state.aliases ?? {}, first.value, second.value))

watch(names, list => {
  if (!list.includes(first.value)) first.value = list[0] ?? ''
  if (!list.includes(second.value)) second.value = list[1] ?? list[0] ?? ''
  if (![preview.value.first, preview.value.second].includes(keep.value)) keep.value = preview.value.first
}, { immediate: true })

watch([first, second], () => {
  if (![preview.value.first, preview.value.second].includes(keep.value)) keep.value = preview.value.first
  error.value = ''
})

function actionText(actions: string[]) {
  return actions.length ? actions.join(' → ') : '空走法'
}

function walkText(check: WeatherCheck) {
  const distinction = check.distinction
  if (!distinction) return ''
  const sideName = distinction.side === 'first' ? preview.value.first : preview.value.second
  const otherName = distinction.side === 'first' ? preview.value.second : preview.value.first
  if (!distinction.actions.length) {
    return `${sideName} 起点即交信（空走法），${otherName} 不能以空走法通关；这是最短的单侧通关走法。`
  }
  const walk = distinction.steps.map(step => `${step.from} → ${step.to}（${step.action}）`).join('，')
  return `只有 ${sideName} 能走通 ${actionText(distinction.actions)}（${walk}）；${otherName} 走不通，这是最短的单侧通关走法。`
}

function confirmMerge() {
  error.value = workspace.mergeStations(preview.value.first, preview.value.second, keep.value)
  if (!error.value) {
    first.value = keep.value
    second.value = keep.value
  }
}
</script>

<template>
  <section class="panel merge-panel">
    <div class="merge-head">
      <div><h2>合并站点叫法</h2><p>晴雨分别核对：两处能走到交信的动作序列须完全相同，起点即交信也算空走法。有差别时给出最短的单侧通关走法。</p></div>
      <StatusPill :tone="preview.ready && preview.checks.every(check => check.same) ? 'good' : 'neutral'">
        {{ preview.ready && preview.checks.every(check => check.same) ? '可合并' : '待核对' }}
      </StatusPill>
    </div>
    <div class="merge-grid">
      <label class="field"><span>第一个叫法</span>
        <select v-model="first" :disabled="!editable"><option v-for="name in names" :key="name">{{ name }}</option></select>
      </label>
      <label class="field"><span>第二个叫法</span>
        <select v-model="second" :disabled="!editable"><option v-for="name in names" :key="name">{{ name }}</option></select>
      </label>
      <label class="field"><span>保留名称</span>
        <select v-model="keep" :disabled="!editable || !preview.ready"><option v-if="preview.first" :value="preview.first">{{ preview.first }}</option>
          <option v-if="preview.second && preview.second !== preview.first" :value="preview.second">{{ preview.second }}</option></select>
      </label>
    </div>
    <ul class="merge-checks">
      <li v-for="check in preview.checks" :key="check.weather">
        <div>
          <strong>{{ check.weather }}</strong>
          <p v-if="check.same">两处动作序列一致：{{ check.firstReaches && check.secondReaches ? '都能走到交信' : '两侧都走不到交信' }}。</p>
          <p v-else>有差别。{{ walkText(check) }}</p>
        </div>
        <StatusPill :tone="check.same ? 'good' : 'warn'">{{ check.same ? '一致' : '有差别' }}</StatusPill>
      </li>
    </ul>
    <p v-if="!preview.ready && preview.message" class="feedback">{{ preview.message }}</p>
    <div class="actions action-row">
      <AppButton primary :disabled="!editable || !preview.ready || preview.checks.some(check => !check.same)" @click="confirmMerge">确认合并</AppButton>
      <small>确认会改好转移两端，并把旧名保留为别名；新判例输入旧名也能选中合并后的站。</small>
    </div>
    <p v-if="error" class="feedback" role="alert">{{ error }}</p>
  </section>
</template>
