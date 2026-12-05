import type { Aliases } from '../core/aliases'
import { resolveName } from '../core/aliases'
import type { Item } from '../core/types'

export const finishName = '交信'
export const checkWeathers = ['晴天', '雨天'] as const
export type CheckWeather = (typeof checkWeathers)[number]

export type RuleEdge = { from: string; to: string; action: string }
export type WalkStep = { from: string; to: string; action: string }
export type Distinction = { side: 'first' | 'second'; actions: string[]; steps: WalkStep[] }
export type WeatherCheck = {
  weather: CheckWeather
  same: boolean
  firstReaches: boolean
  secondReaches: boolean
  distinction?: Distinction
}
export type MergePreview = {
  first: string
  second: string
  sameName: boolean
  ready: boolean
  message: string
  checks: WeatherCheck[]
}

function edgeList(items: Item[], aliases: Aliases, weather: CheckWeather): RuleEdge[] {
  return items
    .filter(item => {
      const when = String(item.values.when)
      return when === '任何' || when === weather
    })
    .map(item => ({
      from: resolveName(aliases, String(item.values.from ?? '')),
      to: resolveName(aliases, String(item.values.to ?? '')),
      action: String(item.values.action ?? '').trim(),
    }))
    .filter(edge => edge.from && edge.to && edge.action)
}

function actionsOf(edges: RuleEdge[]): string[] {
  return [...new Set(edges.map(edge => edge.action))].sort((a, b) => a.localeCompare(b, 'zh-CN'))
}

function move(states: Set<string>, action: string, edges: RuleEdge[]): Set<string> {
  const next = new Set<string>()
  for (const edge of edges) if (edge.action === action && states.has(edge.from)) next.add(edge.to)
  return next
}

function pairKey(first: Set<string>, second: Set<string>): string {
  return [...first].sort().join('\u0001') + '\u0002' + [...second].sort().join('\u0001')
}

/**
 * 两个起点各自接受的动作语言是否完全相同。
 * 空走法表示起点本来就是交信。若不同，返回最短的、只有一侧能走通的动作序列。
 */
function compareLanguages(firstStart: string, secondStart: string, edges: RuleEdge[]): Distinction | undefined {
  const alphabet = actionsOf(edges)
  const start: { first: Set<string>; second: Set<string>; actions: string[] } = {
    first: new Set([firstStart]), second: new Set([secondStart]), actions: [],
  }
  const queue = [start]
  const visited = new Set<string>([pairKey(start.first, start.second)])
  for (let index = 0; index < queue.length; index++) {
    const node = queue[index]
    const firstWins = node.first.has(finishName)
    const secondWins = node.second.has(finishName)
    if (firstWins !== secondWins) {
      const side = firstWins ? 'first' : 'second'
      const actions = node.actions
      return { side, actions, steps: trace(edges, side === 'first' ? firstStart : secondStart, actions, finishName) ?? [] }
    }
    for (const action of alphabet) {
      const nextFirst = move(node.first, action, edges)
      const nextSecond = move(node.second, action, edges)
      const key = pairKey(nextFirst, nextSecond)
      if (visited.has(key)) continue
      visited.add(key)
      queue.push({ first: nextFirst, second: nextSecond, actions: [...node.actions, action] })
    }
  }
  return undefined
}

/** 按动作序列回放一条实际走的路径，用于界面展示。 */
function trace(edges: RuleEdge[], start: string, actions: string[], finish: string): WalkStep[] | undefined {
  const memo = new Map<string, WalkStep[] | null>()
  function walk(state: string, index: number): WalkStep[] | undefined {
    if (index === actions.length) return state === finish ? [] : undefined
    const key = index + '\u0001' + state
    if (memo.has(key)) return memo.get(key) ?? undefined
    let result: WalkStep[] | undefined
    for (const edge of edges) {
      if (edge.from !== state || edge.action !== actions[index]) continue
      const rest = walk(edge.to, index + 1)
      if (rest) {
        result = [{ from: state, to: edge.to, action: edge.action }, ...rest]
        break
      }
    }
    memo.set(key, result ?? null)
    return result
  }
  return walk(start, 0)
}

export function stationNames(items: Item[], aliases: Aliases): string[] {
  const names = new Set<string>()
  for (const item of items) {
    names.add(resolveName(aliases, String(item.values.from ?? '')))
    names.add(resolveName(aliases, String(item.values.to ?? '')))
  }
  names.delete('')
  return [...names].sort((a, b) => a.localeCompare(b, 'zh-CN'))
}

export function previewMerge(items: Item[], aliases: Aliases, rawFirst: string, rawSecond: string): MergePreview {
  const first = resolveName(aliases, rawFirst)
  const second = resolveName(aliases, rawSecond)
  const names = stationNames(items, aliases)
  const sameName = Boolean(first && first === second)
  let message = ''
  if (!first || !second) message = '请选择两个站点名称。'
  else if (sameName) message = '这两个叫法已经指向同一站点。'
  else if (!names.includes(first) || !names.includes(second)) message = '所选站点不在当前转移条目中。'
  const ready = Boolean(first && second && !sameName && names.includes(first) && names.includes(second))

  const checks: WeatherCheck[] = ready
    ? checkWeathers.map(weather => {
      const edges = edgeList(items, aliases, weather)
      const distinction = compareLanguages(first, second, edges)
      return {
        weather,
        same: !distinction,
        firstReaches: reachesFinish(edges, first),
        secondReaches: reachesFinish(edges, second),
        distinction,
      }
    })
    : []

  return { first, second, sameName, ready, message, checks }
}

function hasFinish(edges: RuleEdge[], start: string): boolean {
  const seen = new Set([start])
  const queue = [start]
  for (const state of queue) {
    if (state === finishName) return true
    for (const edge of edges) {
      if (edge.from !== state || seen.has(edge.to)) continue
      seen.add(edge.to)
      queue.push(edge.to)
    }
  }
  return false
}

/** 起点即交信也算空走法走通。 */
function reachesFinish(edges: RuleEdge[], start: string): boolean {
  return start === finishName || hasFinish(edges, start)
}
