// ===================================================
// Seasons — follow the real calendar (northern hemisphere)
// ===================================================

export const SEASONS = {
  spring: {
    id: 'spring',
    icon: '🌸',
    color: '#ff8fc8',
    name_fr: 'Printemps',
    name_en: 'Spring',
    bonus_fr: '+25% de production passive',
    bonus_en: '+25% passive production',
    productionMulti: 1.25,
  },
  summer: {
    id: 'summer',
    icon: '☀️',
    color: '#ffd23f',
    name_fr: 'Été',
    name_en: 'Summer',
    bonus_fr: 'Abeilles dorées 2x plus fréquentes',
    bonus_en: 'Golden bees appear 2x more often',
    goldenSpawnMulti: 0.5,
  },
  autumn: {
    id: 'autumn',
    icon: '🍂',
    color: '#ff8c3a',
    name_fr: 'Automne',
    name_en: 'Autumn',
    bonus_fr: '+50% de puissance de clic',
    bonus_en: '+50% click power',
    clickMulti: 1.5,
  },
  winter: {
    id: 'winter',
    icon: '❄️',
    color: '#8fd8ff',
    name_fr: 'Hiver',
    name_en: 'Winter',
    bonus_fr: 'Gains hors-ligne à 75% & récompenses de quêtes +50%',
    bonus_en: '75% offline earnings & +50% quest rewards',
    offlineEfficiency: 0.75,
    questRewardMulti: 1.5,
  },
}

export function getSeason(date = new Date()) {
  const month = date.getMonth() // 0 = January
  if (month >= 2 && month <= 4) return SEASONS.spring
  if (month >= 5 && month <= 7) return SEASONS.summer
  if (month >= 8 && month <= 10) return SEASONS.autumn
  return SEASONS.winter
}
