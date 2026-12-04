// ===================================================
// QuestsPanel — 3 daily quests, a chest when all are done, and a streak
// ===================================================

import React, { useEffect, useState } from 'react'
import { useGame, getQuestReward, isQuestComplete, getActiveStreak } from '../../contexts/GameContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { QUEST_TYPES, getStreakMultiplier } from '../../data/quests'
import { formatNumber } from '../../data/upgrades'
import { formatEta, secondsUntilMidnight } from '../../utils/format'
import { awardRandomBee } from '../../utils/beeRewards'

const DIFFICULTY_COLORS = ['#5dba3b', '#ffaa00', '#ff5555']

export default function QuestsPanel() {
  const gameState = useGame()
  const { daily, dispatch } = gameState
  const { t, language } = useLanguage()
  const [resetIn, setResetIn] = useState(secondsUntilMidnight())

  useEffect(() => {
    const id = setInterval(() => setResetIn(secondsUntilMidnight()), 30000)
    return () => clearInterval(id)
  }, [])

  // A loaded save may carry no (or an old) day: start today's quests right away
  const today = daily?.date
  useEffect(() => {
    dispatch({ type: 'ENSURE_DAY' })
  }, [today, dispatch])

  if (!daily?.quests) return null

  const fr = language === 'fr'
  const streak = getActiveStreak(daily)
  const streakBonus = Math.round((getStreakMultiplier(streak) - 1) * 100)
  const allClaimed = daily.claimed?.every(Boolean)

  const claim = (index) => {
    const reward = getQuestReward(gameState, index)
    dispatch({ type: 'CLAIM_QUEST', index })
    window.dispatchEvent(
      new CustomEvent('system_toast', {
        detail: { type: 'success', title: '📜 ' + t('quest_reward_toast'), message: `+${formatNumber(reward)} 🍯` },
      })
    )
  }

  const openChest = () => {
    dispatch({ type: 'OPEN_QUEST_CHEST' })
    // Better odds from a long streak: rare guaranteed after 3 days
    awardRandomBee(dispatch, gameState, { minRarity: streak >= 2 ? 'rare' : 'common', language, source: '🎁' })
  }

  return (
    <section className="quests-panel mc-panel" aria-label={t('quests_title')}>
      <h3 className="quests-title">{t('quests_title')}</h3>
      <div className="quests-meta">{t('quests_reset', { time: formatEta(resetIn, language) })}</div>

      <ul className="quests-list">
        {daily.quests.map((quest, i) => {
          const def = QUEST_TYPES[quest.type]
          if (!def) return null
          const progress = Math.min(quest.target, daily.progress?.[quest.type] || 0)
          const done = isQuestComplete(daily, i)
          const claimed = daily.claimed?.[i]
          const label = (fr ? def.label_fr : def.label_en)(quest.target, formatNumber)
          const shown = quest.type === 'playtime'
            ? `${Math.floor(progress / 60)}/${Math.round(quest.target / 60)} min`
            : `${formatNumber(Math.floor(progress))}/${formatNumber(quest.target)}`

          return (
            <li key={i} className={`quest ${claimed ? 'claimed' : done ? 'done' : ''}`}>
              <span className="quest-icon" style={{ borderColor: DIFFICULTY_COLORS[quest.difficulty] }}>{def.icon}</span>
              <div className="quest-body">
                <div className="quest-label">{label}</div>
                <div className="quest-bar" aria-hidden="true">
                  <div className="quest-bar-fill" style={{ width: `${(progress / quest.target) * 100}%` }} />
                </div>
                <div className="quest-progress">{shown}</div>
              </div>
              {claimed ? (
                <span className="quest-claimed">{t('quest_claimed')}</span>
              ) : (
                <button className="mc-button primary quest-claim" disabled={!done} onClick={() => claim(i)}>
                  {done ? `${t('quest_claim')} +${formatNumber(getQuestReward(gameState, i))}` : '…'}
                </button>
              )}
            </li>
          )
        })}
      </ul>

      {daily.chestOpened ? (
        <div className="quest-chest-state">{t('quest_chest_done')}</div>
      ) : allClaimed ? (
        <button className="mc-button primary quest-chest" onClick={openChest}>{t('quest_chest')}</button>
      ) : (
        <div className="quest-chest-state">{t('quest_chest_locked')}</div>
      )}

      {streak > 0 && <div className="quest-streak">{t('quest_streak', { days: streak, bonus: streakBonus })}</div>}
    </section>
  )
}
