// ===================================================
// Bee Collection — collectible bees with passive bonuses
// ===================================================
// Sources : abeilles dorées (chance), coffre des quêtes quotidiennes, victoire de raid.
// Each extra copy levels the bee up (max level 5); the bonus scales with the level.

export const RARITIES = {
  common:    { id: 'common',    weight: 60, color: '#b8b8b8', name_fr: 'Commune',    name_en: 'Common' },
  rare:      { id: 'rare',      weight: 28, color: '#4da6ff', name_fr: 'Rare',       name_en: 'Rare' },
  epic:      { id: 'epic',      weight: 10, color: '#b377ff', name_fr: 'Épique',     name_en: 'Epic' },
  legendary: { id: 'legendary', weight: 2,  color: '#ffb300', name_fr: 'Légendaire', name_en: 'Legendary' },
}

export const MAX_BEE_LEVEL = 5

// bonus types: production (%), click (%), golden (% faster spawn), offline (+% efficiency),
// frenzy (+seconds), quest (+% quest rewards)
export const BEES = [
  // --- Common ---
  { id: 'worker',    icon: '🐝', rarity: 'common', bonus: 'production', perLevel: 2,
    name_fr: 'Ouvrière', name_en: 'Worker', desc_fr: 'Ne s\'arrête jamais de travailler.', desc_en: 'Never stops working.' },
  { id: 'forager',   icon: '🌼', rarity: 'common', bonus: 'click', perLevel: 3,
    name_fr: 'Butineuse', name_en: 'Forager', desc_fr: 'Rapporte le nectar à chaque clic.', desc_en: 'Brings nectar on every click.' },
  { id: 'sentinel',  icon: '🛡️', rarity: 'common', bonus: 'golden', perLevel: 2,
    name_fr: 'Sentinelle', name_en: 'Sentinel', desc_fr: 'Repère les abeilles dorées de loin.', desc_en: 'Spots golden bees from afar.' },
  { id: 'sleepy',    icon: '💤', rarity: 'common', bonus: 'offline', perLevel: 2,
    name_fr: 'Dormeuse', name_en: 'Sleepy', desc_fr: 'Travaille surtout quand vous dormez.', desc_en: 'Works best while you sleep.' },

  // --- Rare ---
  { id: 'carpenter', icon: '🪚', rarity: 'rare', bonus: 'production', perLevel: 4,
    name_fr: 'Charpentière', name_en: 'Carpenter', desc_fr: 'Agrandit les alvéoles de la ruche.', desc_en: 'Builds bigger honeycombs.' },
  { id: 'warrior',   icon: '⚔️', rarity: 'rare', bonus: 'click', perLevel: 6,
    name_fr: 'Guerrière', name_en: 'Warrior', desc_fr: 'Un dard redoutable.', desc_en: 'A fearsome stinger.' },
  { id: 'dreamer',   icon: '🌙', rarity: 'rare', bonus: 'offline', perLevel: 4,
    name_fr: 'Rêveuse', name_en: 'Dreamer', desc_fr: 'Récolte du miel dans ses rêves.', desc_en: 'Gathers honey in her dreams.' },
  { id: 'messenger', icon: '📜', rarity: 'rare', bonus: 'quest', perLevel: 10,
    name_fr: 'Messagère', name_en: 'Messenger', desc_fr: 'Négocie de meilleures récompenses.', desc_en: 'Negotiates better rewards.' },

  // --- Epic ---
  { id: 'alchemist', icon: '⚗️', rarity: 'epic', bonus: 'production', perLevel: 8,
    name_fr: 'Alchimiste', name_en: 'Alchemist', desc_fr: 'Transforme le pollen en or liquide.', desc_en: 'Turns pollen into liquid gold.' },
  { id: 'storm',     icon: '🌩️', rarity: 'epic', bonus: 'frenzy', perLevel: 3,
    name_fr: 'Tempête', name_en: 'Storm', desc_fr: 'Prolonge la frénésie.', desc_en: 'Makes frenzies last longer.' },
  { id: 'lucky',     icon: '🍀', rarity: 'epic', bonus: 'golden', perLevel: 6,
    name_fr: 'Chanceuse', name_en: 'Lucky', desc_fr: 'Attire les abeilles dorées.', desc_en: 'Attracts golden bees.' },

  // --- Legendary ---
  { id: 'queenMother', icon: '👑', rarity: 'legendary', bonus: 'production', perLevel: 15,
    name_fr: 'Reine-Mère', name_en: 'Queen Mother', desc_fr: 'La fondatrice de toutes les ruches.', desc_en: 'Founder of every hive.' },
  { id: 'cherry',    icon: '🌸', rarity: 'legendary', bonus: 'production', perLevel: 10, season: 'spring',
    name_fr: 'Cerisier', name_en: 'Cherry Blossom', desc_fr: 'Uniquement au printemps.', desc_en: 'Spring only.' },
  { id: 'solar',     icon: '☀️', rarity: 'legendary', bonus: 'golden', perLevel: 8, season: 'summer',
    name_fr: 'Solaire', name_en: 'Solar', desc_fr: 'Uniquement en été.', desc_en: 'Summer only.' },
  { id: 'pumpkin',   icon: '🎃', rarity: 'legendary', bonus: 'click', perLevel: 15, season: 'autumn',
    name_fr: 'Citrouille', name_en: 'Pumpkin', desc_fr: 'Uniquement en automne.', desc_en: 'Autumn only.' },
  { id: 'frost',     icon: '❄️', rarity: 'legendary', bonus: 'offline', perLevel: 6, season: 'winter',
    name_fr: 'Givrée', name_en: 'Frost', desc_fr: 'Uniquement en hiver.', desc_en: 'Winter only.' },
]

export const BONUS_LABELS = {
  production: { fr: (v) => `+${v}% production`, en: (v) => `+${v}% production` },
  click:      { fr: (v) => `+${v}% clic`, en: (v) => `+${v}% click` },
  golden:     { fr: (v) => `Abeilles dorées +${v}% plus fréquentes`, en: (v) => `Golden bees +${v}% more often` },
  offline:    { fr: (v) => `+${v}% gains hors-ligne`, en: (v) => `+${v}% offline earnings` },
  frenzy:     { fr: (v) => `Frénésie +${v}s`, en: (v) => `Frenzy +${v}s` },
  quest:      { fr: (v) => `+${v}% récompenses de quêtes`, en: (v) => `+${v}% quest rewards` },
}

export function getBeeLevel(collection, beeId) {
  return Math.min(MAX_BEE_LEVEL, collection?.[beeId] || 0)
}

// Sum of all bonuses from the collection, in their natural units
export function getCollectionBonuses(collection) {
  const totals = { production: 0, click: 0, golden: 0, offline: 0, frenzy: 0, quest: 0 }
  BEES.forEach((bee) => {
    const level = getBeeLevel(collection, bee.id)
    if (level > 0) totals[bee.bonus] += bee.perLevel * level
  })
  return totals
}

// Random bee. `minRarity` raises the floor (e.g. raid = at least rare).
// Seasonal legendaries can only drop during their season.
export function rollBee({ season = null, minRarity = 'common', random = Math.random } = {}) {
  const order = ['common', 'rare', 'epic', 'legendary']
  const allowed = order.slice(order.indexOf(minRarity))
  const totalWeight = allowed.reduce((sum, r) => sum + RARITIES[r].weight, 0)

  let roll = random() * totalWeight
  let rarity = allowed[allowed.length - 1]
  for (const r of allowed) {
    roll -= RARITIES[r].weight
    if (roll < 0) {
      rarity = r
      break
    }
  }

  const pool = BEES.filter((b) => b.rarity === rarity && (!b.season || b.season === season))
  return pool[Math.floor(random() * pool.length)] || BEES[0]
}
