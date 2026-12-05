import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { previewMerge } from '../domain/merge'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import { resolveName } from './aliases'
import type { Item, Parameters, Role, State } from './types'

export function createWorkspace() {
  const stored = readState()
  let current: State = stored ? normalize(stored) : { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator', aliases: {} }
  const observers = new Set<() => void>()

  function normalize(source: State): State {
    return { ...source, aliases: { ...source.aliases } }
  }

  function commit(next: State) {
    // 整份状态一次写入；失败时不改动内存与订阅者，旧版完整保留。
    const error = writeState(next)
    if (!error) {
      current = normalize(next)
      for (const refresh of observers) refresh()
    }
    return error
  }

  function resolveItem(source: Item, aliases: Record<string, string>): Item {
    // 起始/目标状态是站点名称，合并后改写两端；其余字段原样保留。
    return {
      ...source,
      values: {
        ...source.values,
        from: resolveName(aliases, String(source.values.from ?? '')),
        to: resolveName(aliases, String(source.values.to ?? '')),
      },
    }
  }

  function resolveParameters(parameters: Parameters, aliases: Record<string, string>): Parameters {
    // 判例输入用旧名也能选中合并后的站。
    return {
      ...parameters,
      start: resolveName(aliases, String(parameters.start ?? '')),
      finish: resolveName(aliases, String(parameters.finish ?? '')),
    }
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      item.values.from = resolveName(current.aliases, String(item.values.from)) as Item['values'][string]
      item.values.to = resolveName(current.aliases, String(item.values.to)) as Item['values'][string]
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    mergeStations(first: string, second: string, name: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const keep = name.trim()
      if (!keep) return '请选择要保留的站点名称。'
      // 每次确认都先按当前规则重算，只有两处语言一致才允许合并。
      const preview = previewMerge(current.items, current.aliases, first, second)
      if (!preview.ready) return preview.message || '请选择两个不同的站点。'
      if (preview.first !== keep && preview.second !== keep) return '只能保留两个叫法中的一个作为站点名称。'
      if (!preview.checks.every(check => check.same)) return '晴雨核对仍有差别，暂不能合并。'
      const target = preview.first === keep ? preview.second : preview.first
      const aliases: Record<string, string> = { ...current.aliases }
      aliases[target] = keep
      // 旧名仍能选中合并后的站：转移两端和判例起点/终局一起解析到保留名称。
      const items = current.items.map(item => resolveItem(item, aliases))
      return commit({ ...current, items, aliases })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const resolved = resolveParameters(parameters, current.aliases)
      // 判例用旧名也能选中合并后的站：校验和演算都使用解析后的名称。
      const error = validateFields(controls, resolved)
      if (error) return error
      try {
        const run = createSnapshot(items, resolved, scenario, current.aliases)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()
