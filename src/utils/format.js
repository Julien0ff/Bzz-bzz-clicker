// ===================================================
// Formatting helpers
// ===================================================

// Short duration for "time to afford": 45s, 3m 20s, 2h 05m, 4j / 4d
export function formatEta(seconds, language = 'fr') {
  if (!Number.isFinite(seconds) || seconds < 0) return '∞'
  const s = Math.ceil(seconds)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
  if (s < 86400) return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`
  const days = Math.floor(s / 86400)
  if (days > 999) return '∞'
  return `${days}${language === 'en' ? 'd' : 'j'}`
}

// Time left until local midnight, for the daily quests reset
export function secondsUntilMidnight(now = new Date()) {
  const midnight = new Date(now)
  midnight.setHours(24, 0, 0, 0)
  return (midnight - now) / 1000
}
