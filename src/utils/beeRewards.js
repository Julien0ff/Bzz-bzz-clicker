// ===================================================
// Bee rewards — roll a collectible bee, grant it and show a toast
// ===================================================

import { rollBee, RARITIES, MAX_BEE_LEVEL } from '../data/bees'
import { getSeason } from '../data/seasons'

export function awardRandomBee(dispatch, state, { minRarity = 'common', language = 'fr', source = '' } = {}) {
  const bee = rollBee({ season: getSeason().id, minRarity })
  const level = state?.beeCollection?.[bee.id] || 0
  dispatch({ type: 'GRANT_BEE', beeId: bee.id })

  const fr = language === 'fr'
  const rarity = RARITIES[bee.rarity]
  const name = fr ? bee.name_fr : bee.name_en
  const rarityName = fr ? rarity.name_fr : rarity.name_en
  let message
  if (level >= MAX_BEE_LEVEL) {
    message = fr ? 'Déjà au niveau max : convertie en miel !' : 'Already max level: converted into honey!'
  } else if (level > 0) {
    message = fr ? `Niveau ${level + 1} !` : `Level ${level + 1}!`
  } else {
    message = fr ? 'Nouvelle abeille dans votre collection !' : 'New bee in your collection!'
  }

  window.dispatchEvent(
    new CustomEvent('system_toast', {
      detail: {
        type: 'success',
        title: `${bee.icon} ${name} (${rarityName})${source ? ' · ' + source : ''}`,
        message,
      },
    })
  )
  return bee
}
