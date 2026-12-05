export type Aliases = Record<string, string>

/** 把旧叫法沿别名链解析到当前保留的站点名称，遇到环时停在最后一次有效名称。 */
export function resolveName(aliases: Aliases | undefined, raw: string): string {
  let name = raw.trim()
  if (!aliases) return name
  const seen = new Set<string>()
  while (aliases[name] !== undefined && !seen.has(name)) {
    seen.add(name)
    name = aliases[name].trim()
  }
  return name
}
