// ===================================================
// GamePage — Main game view (bee + shop + combo gauge)
// ===================================================

import React, { useState } from 'react'
import BeeButton from '../components/Game/BeeButton'
import HoneyCounter from '../components/Game/HoneyCounter'
import UpgradeShop from '../components/Game/UpgradeShop'
import FloatingBees from '../components/Game/FloatingBees'
import GoldenBee from '../components/Game/GoldenBee'
import QuestsPanel from '../components/Game/QuestsPanel'
import SeasonBadge from '../components/Game/SeasonBadge'
import { useGame, getTalentLevel, getEffectiveHPS, getFrenzyBaseDuration, COMBO_TIERS } from '../contexts/GameContext'
import { useLanguage } from '../contexts/LanguageContext'
import { formatNumber } from '../data/upgrades'

export default function GamePage() {
  const [shopOpen, setShopOpen] = useState(false)
  const [questsOpen, setQuestsOpen] = useState(false)
  const gameState = useGame()
  const {
    totalHoney, clickPower,
    frenzyTimeLeft, clickStormTimeLeft, blessingTimeLeft,
    comboCount, comboTier, prestigeTalents, beeCollection, daily
  } = gameState
  const effectiveHps = getEffectiveHPS(gameState)
  const questsReady = daily?.quests?.filter((q, i) => !daily.claimed?.[i] && (daily.progress?.[q.type] || 0) >= q.target).length || 0
  const { t, language } = useLanguage()

  const hyperFrenzyLevel = getTalentLevel(prestigeTalents, 'hyperFrenzy')
  const frenzyMulti = 7 + (hyperFrenzyLevel * 5)

  const localizeTier = (tier) => tier && { ...tier, name: language === 'fr' ? tier.name_fr : tier.name_en }
  const tierInfo = localizeTier(COMBO_TIERS[comboTier] || COMBO_TIERS[0])
  const nextTier = localizeTier(COMBO_TIERS[comboTier + 1])
  const comboPercent = nextTier
    ? Math.min(100, ((comboCount - tierInfo.threshold) / (nextTier.threshold - tierInfo.threshold)) * 100)
    : 100

  return (
    <div className="app-container">
      {/* Hex background pattern */}
      <div className="hex-bg" />

      {/* Floating bees in background */}
      <FloatingBees />
      
      {/* Golden bee spawn system */}
      <GoldenBee />

      {/* Main game area */}
      <div className="game-area">
        {/* Active buffs, with a bar showing the time left */}
        <div className="buff-list" aria-live="polite">
          {[
            { left: frenzyTimeLeft, max: getFrenzyBaseDuration(prestigeTalents, beeCollection), cls: 'buff-frenzy', label: t('frenzy_active', { multi: frenzyMulti }) },
            { left: clickStormTimeLeft, max: 12, cls: 'buff-storm', label: t('click_storm_active') },
            { left: blessingTimeLeft, max: 30, cls: 'buff-blessing', label: t('blessing_active') },
          ]
            .filter((b) => b.left > 0)
            .map((b) => (
              <div key={b.cls} className={`buff-indicator ${b.cls}`}>
                <span>{b.label} · {Math.ceil(b.left)}s</span>
                <div className="buff-timer" aria-hidden="true">
                  <div className="buff-timer-fill" style={{ width: `${Math.min(100, (b.left / Math.max(b.max, b.left)) * 100)}%` }} />
                </div>
              </div>
            ))}
        </div>

        <HoneyCounter />
        <BeeButton />

        {/* Combo Gauge */}
        {comboTier > 0 || comboCount > 3 ? (
          <div className="combo-gauge-container">
            <div className="combo-label" style={{ color: tierInfo.color }}>
              {tierInfo.name || (comboCount > 3 ? 'Combo...' : '')}
            </div>
            <div className="combo-bar-bg">
              <div
                className="combo-bar-fill"
                style={{
                  width: `${comboPercent}%`,
                  background: `linear-gradient(90deg, ${tierInfo.color}, ${nextTier?.color || tierInfo.color})`,
                  boxShadow: comboTier >= 3 ? `0 0 15px ${tierInfo.color}` : 'none',
                }}
              />
            </div>
            {nextTier && (
              <div className="combo-next" style={{ color: nextTier.color }}>
                → {nextTier.name}
              </div>
            )}
          </div>
        ) : null}

        {/* Stats bar */}
        <div className="stat-bar">
          <div className="stat-item">
            <div className="stat-value">{formatNumber(Math.floor(totalHoney))}</div>
            <div className="stat-label">Total</div>
          </div>
          <div className="stat-item" title={t('hps_effective')}>
            <div className="stat-value">+{formatNumber(effectiveHps)}</div>
            <div className="stat-label">{t('honey_per_sec')}</div>
          </div>
          <div className="stat-item">
            <div className="stat-value">+{formatNumber(clickPower)}</div>
            <div className="stat-label">{t('click_power')}</div>
          </div>
        </div>

        {/* Mobile toggles */}
        <div className="mobile-toggles">
          <button
            className="mc-button quests-toggle"
            onClick={() => setQuestsOpen(!questsOpen)}
            id="btn-quests-toggle"
            aria-expanded={questsOpen}
          >
            {questsOpen ? '✕ ' + t('settings_close') : t('quests_title')}
            {!questsOpen && questsReady > 0 && <span className="notif-dot">{questsReady}</span>}
          </button>
          <button
            className="mc-button primary shop-toggle-mobile"
            onClick={() => setShopOpen(!shopOpen)}
            id="btn-shop-toggle"
          >
            {shopOpen ? '✕ ' + t('settings_close') : t('shop_title')}
          </button>
        </div>
      </div>

      {/* Left column: season + daily quests */}
      <aside className={`game-sidebar ${questsOpen ? 'open' : ''}`}>
        <SeasonBadge />
        <QuestsPanel />
      </aside>

      {/* Upgrade shop panel (right side) */}
      <UpgradeShop isOpen={shopOpen} onToggle={() => setShopOpen(!shopOpen)} />
    </div>
  )
}
