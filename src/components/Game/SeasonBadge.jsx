// ===================================================
// SeasonBadge — current real-world season and its bonus
// ===================================================

import React from 'react'
import { useLanguage } from '../../contexts/LanguageContext'
import { getSeason } from '../../data/seasons'

export default function SeasonBadge() {
  const { t, language } = useLanguage()
  const season = getSeason()
  const fr = language === 'fr'

  return (
    <div className="season-badge" style={{ '--season-color': season.color }}>
      <span className="season-icon" aria-hidden="true">{season.icon}</span>
      <div>
        <div className="season-name">
          {t('season_label')} : {fr ? season.name_fr : season.name_en}
        </div>
        <div className="season-bonus">{fr ? season.bonus_fr : season.bonus_en}</div>
      </div>
    </div>
  )
}
