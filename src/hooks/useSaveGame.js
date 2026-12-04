// ===================================================
// useSaveGame — Cloud save to Firestore (v3)
// ===================================================
// - Never saves before the cloud save has been loaded (avoids overwriting a good
//   save with an empty state when loading is slow or fails).
// - Saves every 30s, and when the tab is hidden or closed.
// - Grants offline earnings on load.
// - Listens to pendingGifts: friends append gifts to our save document.

import { useEffect, useRef } from 'react'
import { useGame, computeOfflineEarnings } from '../contexts/GameContext'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { doc, setDoc, getDoc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase'
import { formatNumber } from '../data/upgrades'

const SAVE_INTERVAL = 30000 // Save every 30 seconds
const LOAD_RETRY_MS = 5000

// Fields written by the player's own client. pendingGifts is deliberately absent:
// friends append gifts to it, so a save must never overwrite it.
export const SAVE_FIELDS = [
  'honey',
  'totalHoney',
  'clickPower',
  'honeyPerSecond',
  'upgrades',
  'clickUpgrades',
  'synergyUpgrades',
  'totalClicks',
  'goldenBeesClicked',
  'prestigeCount',
  'totalJellyClaimed',
  'playTime',
  'achievements',
  'royalJelly',
  'prestigeTalents',
  'intermissionEnabled',
  'beeCollection',
  'daily',
  'lastSaved',
]

export function buildSaveData(state) {
  return {
    honey: state.honey || 0,
    totalHoney: state.totalHoney || 0,
    clickPower: state.clickPower || 1,
    honeyPerSecond: state.honeyPerSecond || 0,
    upgrades: state.upgrades || {},
    clickUpgrades: state.clickUpgrades || {},
    synergyUpgrades: state.synergyUpgrades || {},
    totalClicks: state.totalClicks || 0,
    goldenBeesClicked: state.goldenBeesClicked || 0,
    prestigeCount: state.prestigeCount || 0,
    totalJellyClaimed: state.totalJellyClaimed || 0,
    playTime: state.playTime || 0,
    achievements: state.achievements || [],
    royalJelly: state.royalJelly || 0,
    prestigeTalents: state.prestigeTalents || {},
    intermissionEnabled: state.intermissionEnabled || false,
    beeCollection: state.beeCollection || {},
    daily: state.daily || null,
    lastSaved: new Date().toISOString(),
  }
}

// Only one module-level flag: the save may only be written once it has been loaded.
let cloudSaveLoadedFor = null

export function isCloudSaveLoaded(uid) {
  return !!uid && cloudSaveLoadedFor === uid
}

// Writes the save (replacing each listed field, keeping pendingGifts untouched).
// Returns false when skipped because the save is not loaded yet.
export async function saveGameNow(uid, state) {
  if (!isCloudSaveLoaded(uid) || window.isResetting) return false
  const saveData = buildSaveData(state)
  await setDoc(doc(db, 'saves', uid), saveData, { mergeFields: SAVE_FIELDS })
  state.dispatch?.({ type: 'SET_LAST_SAVED', time: saveData.lastSaved })
  return true
}

function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`
}

export function useSaveGame() {
  const gameState = useGame()
  const { user } = useAuth()
  const { language } = useLanguage()
  const gameStateRef = useRef(gameState)
  gameStateRef.current = gameState
  const languageRef = useRef(language)
  languageRef.current = language

  const uid = user?.uid || null

  // --- Load (with retry), then offline earnings ---
  useEffect(() => {
    if (!uid) {
      cloudSaveLoadedFor = null
      return
    }
    if (cloudSaveLoadedFor === uid) return

    let cancelled = false
    let retryTimer = null

    const loadGame = async () => {
      try {
        const saveDoc = await getDoc(doc(db, 'saves', uid))
        if (cancelled) return

        if (saveDoc.exists()) {
          const savedState = saveDoc.data()
          gameStateRef.current.loadSave(savedState)

          const { seconds, amount, efficiency } = computeOfflineEarnings(savedState, gameStateRef.current.friendsCount || 0)
          if (amount > 0) {
            gameStateRef.current.dispatch({ type: 'ADD_HONEY', amount })
            const fr = languageRef.current === 'fr'
            window.dispatchEvent(
              new CustomEvent('system_toast', {
                detail: {
                  type: 'success',
                  title: fr ? '🐝 Pendant votre absence…' : '🐝 While you were away…',
                  message: fr
                    ? `Vos abeilles ont récolté +${formatNumber(amount)} 🍯\n(${formatDuration(seconds)} à ${Math.round(efficiency * 100)}% de production)`
                    : `Your bees gathered +${formatNumber(amount)} 🍯\n(${formatDuration(seconds)} at ${Math.round(efficiency * 100)}% production)`,
                },
              })
            )
          }
        }

        cloudSaveLoadedFor = uid
      } catch (err) {
        console.error('Error loading save, retrying:', err)
        if (!cancelled) retryTimer = setTimeout(loadGame, LOAD_RETRY_MS)
      }
    }

    loadGame()
    return () => {
      cancelled = true
      clearTimeout(retryTimer)
    }
  }, [uid])

  // --- Gifts sent by friends (they append to saves/{uid}.pendingGifts) ---
  useEffect(() => {
    if (!uid) return
    const unsub = onSnapshot(
      doc(db, 'saves', uid),
      (snap) => {
        if (!snap.exists() || !isCloudSaveLoaded(uid)) return
        gameStateRef.current.dispatch({ type: 'SET_GIFTS', gifts: snap.data().pendingGifts || [] })
      },
      (err) => console.warn('Gift listener notice:', err.message)
    )
    return () => unsub()
  }, [uid])

  // --- Auto-save: periodic, tab hidden, page closed ---
  useEffect(() => {
    if (!uid) return

    const save = () => {
      saveGameNow(uid, gameStateRef.current).catch((err) => console.error('Error saving game:', err))
    }

    const timer = setInterval(save, SAVE_INTERVAL)
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') save()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', save)

    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', save)
    }
  }, [uid])
}
