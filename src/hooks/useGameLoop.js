// ===================================================
// useGameLoop — Passive Production Game Loop
// ===================================================

import { useEffect, useRef } from 'react'
import { useGame } from '../contexts/GameContext'
import { ACHIEVEMENTS } from '../data/achievements'

const TICK_MS = 100              // 10 updates per second (enough for the counter, cheap to render)
const MAX_TICK_SECONDS = 24 * 3600

export function useGameLoop() {
  const gameState = useGame()
  const { tick, click, clickUpgrades, dispatch } = gameState

  // Latest state, readable from intervals without restarting them
  const stateRef = useRef(gameState)
  stateRef.current = gameState

  // Game Loop — always runs (buff timers must expire even with 0 honey/s).
  // setInterval keeps running in background tabs (throttled by the browser), and
  // the reducer integrates buffs exactly, so a long delta is handled correctly.
  useEffect(() => {
    let last = performance.now()
    const id = setInterval(() => {
      const now = performance.now()
      const delta = (now - last) / 1000
      last = now
      if (delta > 0) tick(Math.min(delta, MAX_TICK_SECONDS))
    }, TICK_MS)
    return () => clearInterval(id)
  }, [tick])

  // Daily quests: start a new day when the date changes
  useEffect(() => {
    dispatch({ type: 'ENSURE_DAY' })
    const id = setInterval(() => dispatch({ type: 'ENSURE_DAY' }), 5000)
    return () => clearInterval(id)
  }, [dispatch])

  // Auto-Clicker Loop (runs every 1 second if upgrade is owned)
  const hasAutoClicker = !!clickUpgrades?.['autoClicker']
  useEffect(() => {
    if (!hasAutoClicker) return

    const autoClick = setInterval(() => {
      click()
      window.dispatchEvent(new CustomEvent('auto_click_particle'))
    }, 1000)

    return () => clearInterval(autoClick)
  }, [hasAutoClicker, click])

  // Achievement Check Loop (every second). Reads the state through a ref: depending
  // on the state itself would restart the interval on every tick, so it never fired.
  useEffect(() => {
    const checkAchievements = setInterval(() => {
      const state = stateRef.current
      if (!state) return
      const unlocked = state.achievements || []
      let toasts = 0

      ACHIEVEMENTS.forEach((ach) => {
        if (!unlocked.includes(ach.id) && ach.condition(state)) {
          dispatch({ type: 'UNLOCK_ACHIEVEMENT', id: ach.id, achievement: ach })
          // Avoid a flood of toasts when many unlock at once (e.g. first load)
          if (toasts < 3) {
            window.dispatchEvent(new CustomEvent('achievement_unlocked', { detail: ach }))
            toasts++
          }
        }
      })
    }, 1000)

    return () => clearInterval(checkAchievements)
  }, [dispatch])
}
