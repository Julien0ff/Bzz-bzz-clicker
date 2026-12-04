// ===================================================
// CollectionPage — collectible bees and their bonuses
// ===================================================

import React from 'react'
import { useGame } from '../contexts/GameContext'
import { useLanguage } from '../contexts/LanguageContext'
import { BEES, RARITIES, MAX_BEE_LEVEL, BONUS_LABELS, getBeeLevel, getCollectionBonuses } from '../data/bees'
import { SEASONS, getSeason } from '../data/seasons'

export default function CollectionPage() {
  const { beeCollection } = useGame()
  const { t, language } = useLanguage()
  const fr = language === 'fr'
  const lang = fr ? 'fr' : 'en'

  const ownedCount = BEES.filter((b) => getBeeLevel(beeCollection, b.id) > 0).length
  const bonuses = getCollectionBonuses(beeCollection)
  const activeBonuses = Object.entries(bonuses).filter(([, v]) => v > 0)
  const currentSeason = getSeason().id

  return (
    <div className="collection-container">
      <div className="mc-panel">
        <h2>{t('collection_title')}</h2>
        <p className="collection-subtitle">{t('collection_subtitle')}</p>

        <div className="collection-summary">
          <div className="collection-count">
            {t('collection_progress', { owned: ownedCount, total: BEES.length })}
            <div className="quest-bar" aria-hidden="true">
              <div className="quest-bar-fill" style={{ width: `${(ownedCount / BEES.length) * 100}%` }} />
            </div>
          </div>
          <div className="collection-bonuses">
            <strong>{t('collection_bonuses')}</strong>
            {activeBonuses.length === 0 ? (
              <span className="collection-dim">{t('collection_none')}</span>
            ) : (
              activeBonuses.map(([type, value]) => (
                <span key={type} className="collection-bonus-chip">{BONUS_LABELS[type][lang](value)}</span>
              ))
            )}
          </div>
        </div>

        {Object.values(RARITIES).map((rarity) => (
          <div key={rarity.id} className="collection-group">
            <h3 style={{ color: rarity.color }}>{fr ? rarity.name_fr : rarity.name_en}</h3>
            <div className="collection-grid">
              {BEES.filter((b) => b.rarity === rarity.id).map((bee) => {
                const level = getBeeLevel(beeCollection, bee.id)
                const owned = level > 0
                const seasonOk = !bee.season || bee.season === currentSeason
                const seasonName = bee.season ? (fr ? SEASONS[bee.season].name_fr : SEASONS[bee.season].name_en) : null
                return (
                  <div
                    key={bee.id}
                    className={`bee-card ${owned ? 'owned' : 'unknown'}`}
                    style={{ '--rarity-color': rarity.color }}
                  >
                    <div className="bee-card-icon" aria-hidden="true">{owned ? bee.icon : '❔'}</div>
                    <div className="bee-card-name">{owned ? (fr ? bee.name_fr : bee.name_en) : '???'}</div>
                    {owned ? (
                      <>
                        <div className="bee-card-level">
                          {t('collection_level', { level })}
                          <span className="bee-card-pips" aria-hidden="true">
                            {Array.from({ length: MAX_BEE_LEVEL }, (_, i) => (
                              <i key={i} className={i < level ? 'on' : ''} />
                            ))}
                          </span>
                        </div>
                        <div className="bee-card-bonus">{BONUS_LABELS[bee.bonus][lang](bee.perLevel * level)}</div>
                        <div className="bee-card-desc">{fr ? bee.desc_fr : bee.desc_en}</div>
                      </>
                    ) : (
                      <div className="bee-card-desc">
                        {t('collection_unknown')}
                        <br />
                        {BONUS_LABELS[bee.bonus][lang](bee.perLevel)} / {fr ? "niv." : "lv."}
                      </div>
                    )}
                    {seasonName && (
                      <div className={`bee-card-season ${seasonOk ? 'now' : ''}`}>
                        {SEASONS[bee.season].icon} {t('collection_seasonal', { season: seasonName })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
