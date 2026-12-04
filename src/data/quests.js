// ===================================================
// Daily Quests — 3 quests a day (same for everyone), easy / medium / hard
// ===================================================

export const QUEST_TYPES = {
  clicks: {
    icon: '🖱️',
    targets: [300, 700, 1500],
    label_fr: (n) => `Cliquez ${n} fois sur l'abeille`,
    label_en: (n) => `Click the bee ${n} times`,
  },
  buildings: {
    icon: '🏠',
    targets: [10, 25, 60],
    label_fr: (n) => `Achetez ${n} ruches (onglet Ruches)`,
    label_en: (n) => `Buy ${n} hives (Hives tab)`,
  },
  golden: {
    icon: '✨',
    targets: [1, 2, 4],
    label_fr: (n) => `Attrapez ${n} abeille${n > 1 ? 's' : ''} dorée${n > 1 ? 's' : ''}`,
    label_en: (n) => `Catch ${n} golden bee${n > 1 ? 's' : ''}`,
  },
  honey: {
    icon: '🍯',
    // seconds of production at the start of the day, with a minimum
    seconds: [600, 1800, 3600],
    minimum: [500, 3000, 15000], // reachable by a brand-new player
    label_fr: (n, fmt) => `Récoltez ${fmt(n)} miel`,
    label_en: (n, fmt) => `Harvest ${fmt(n)} honey`,
  },
  fever: {
    icon: '🔥',
    targets: [1, 2, 4],
    label_fr: (n) => `Atteignez la FIÈVRE x5 ${n} fois`,
    label_en: (n) => `Reach FEVER x5 ${n} time${n > 1 ? 's' : ''}`,
  },
  playtime: {
    icon: '⏱️',
    targets: [300, 900, 1800], // seconds
    label_fr: (n) => `Jouez ${Math.round(n / 60)} minutes`,
    label_en: (n) => `Play for ${Math.round(n / 60)} minutes`,
  },
}

// Reward: seconds of production, by difficulty
export const QUEST_REWARD_SECONDS = [300, 900, 1800]
export const QUEST_REWARD_MINIMUM = [1000, 5000, 15000]
export const STREAK_BONUS_PER_DAY = 0.10
export const STREAK_BONUS_MAX = 1.0

export function getDateKey(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getPreviousDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number)
  return getDateKey(new Date(y, m - 1, d - 1))
}

function hashString(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

// Deterministic per day: everyone gets the same quest types
export function generateDailyQuests(dateKey, hps = 0) {
  const types = Object.keys(QUEST_TYPES)
  let seed = hashString(dateKey)
  const picked = []
  while (picked.length < 3) {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822519) >>> 0
    const type = types[seed % types.length]
    if (!picked.includes(type)) picked.push(type)
  }

  return picked.map((type, difficulty) => {
    const def = QUEST_TYPES[type]
    const target =
      type === 'honey'
        ? Math.max(def.minimum[difficulty], Math.floor(hps * def.seconds[difficulty]))
        : def.targets[difficulty]
    return { type, target, difficulty }
  })
}

export function emptyQuestProgress() {
  return { clicks: 0, buildings: 0, golden: 0, honey: 0, fever: 0, playtime: 0 }
}

export function getStreakMultiplier(streak = 0) {
  return 1 + Math.min(STREAK_BONUS_MAX, Math.max(0, streak) * STREAK_BONUS_PER_DAY)
}
