/** URL helpers that keep working both on 127.0.0.1 and under a GitHub Pages subpath. */
export function asset(path: string): string {
  if (/^(https?:|blob:|data:)/.test(path)) return path
  const base = import.meta.env.BASE_URL || '/'
  return base.replace(/\/?$/, '/') + path.replace(/^\.?\//, '')
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}

export function pad(n: number, len = 2) {
  return String(n).padStart(len, '0')
}

export function fmtTime(sec: number | null): string {
  if (sec == null || !Number.isFinite(sec)) return '—:——.———'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  const ms = Math.floor((sec * 1000) % 1000)
  return `${m}:${pad(s)}.${pad(ms, 3)}`
}
