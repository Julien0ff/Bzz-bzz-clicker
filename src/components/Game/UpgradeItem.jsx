// ===================================================
// UpgradeItem — Individual upgrade in the shop (bulk buy aware)
// ===================================================

import React from 'react'
import { useGame } from '../../contexts/GameContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { formatNumber } from '../../data/upgrades'
import { formatEta } from '../../utils/format'

export default function UpgradeItem({
  upgrade,
  count,
  type,
  purchase,            // { quantity, cost, affordable } for the selected buy amount
  effectiveHps = 0,
  milestone = 1,
  nextMilestone = null,
}) {
  const { honey, buyProductionUpgrade, buyClickUpgrade } = useGame()
  const { t, getLocalized, language } = useLanguage()

  const maxedOut = upgrade.maxCount && count >= upgrade.maxCount
  const canAfford = !maxedOut && purchase.affordable
  const name = getLocalized(upgrade, 'name')
  const description = getLocalized(upgrade, 'description')

  const missing = Math.max(0, purchase.cost - honey)
  const progress = purchase.cost > 0 ? Math.min(100, (honey / purchase.cost) * 100) : 100
  const eta = !canAfford && !maxedOut && effectiveHps > 0 ? formatEta(missing / effectiveHps, language) : null

  const handleClick = () => {
    if (maxedOut || !canAfford) return
    if (type === 'production') {
      buyProductionUpgrade(upgrade.id, purchase.quantity)
    } else {
      buyClickUpgrade(upgrade.id, purchase.quantity)
    }
  }

  const perUnit =
    type === 'production'
      ? `+${formatNumber(upgrade.baseProduction * milestone)}/s`
      : `+${formatNumber(upgrade.clickBonus)}/clic${upgrade.hpsPercent > 0 ? ` (+${upgrade.hpsPercent}% HPS)` : ''}`

  return (
    <div
      className={`upgrade-item ${canAfford ? 'can-afford' : 'cannot-afford'} ${maxedOut ? 'maxed' : ''}`}
      onClick={handleClick}
      id={`upgrade-${upgrade.id}`}
      title={description}
      role="button"
      tabIndex={canAfford ? 0 : -1}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleClick())}
      aria-disabled={!canAfford}
    >
      <div className="upgrade-icon">{upgrade.icon}</div>
      <div className="upgrade-info">
        <div className="upgrade-title-row">
          <span className="upgrade-name">{name}</span>
          {milestone > 1 && (
            <span className="milestone-badge" title={t('milestone_tooltip', { multi: milestone })}>
              {t('milestone_badge', { multi: milestone })}
            </span>
          )}
        </div>
        <div className="upgrade-effect">
          {perUnit}
          {nextMilestone && count > 0 && (
            <span className="upgrade-milestone-hint">
              ({count}/{nextMilestone} → x{milestone * 2})
            </span>
          )}
        </div>
        <div className="upgrade-cost">
          {maxedOut ? (
            t('max_reached')
          ) : (
            <>
              {purchase.quantity > 1 && <span className="upgrade-qty">×{purchase.quantity}</span>}
              🍯 {formatNumber(purchase.cost)}
              {eta && <span className="upgrade-eta">· {t('time_to_afford', { time: eta })}</span>}
            </>
          )}
        </div>
        {!maxedOut && !canAfford && (
          <div className="upgrade-progress" aria-hidden="true">
            <div className="upgrade-progress-fill" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>
      <div className="upgrade-count" title={t('owned')}>{count}</div>
    </div>
  )
}
