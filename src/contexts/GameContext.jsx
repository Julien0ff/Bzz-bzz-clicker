// ===================================================
// Game Context — State Management & Balance Calculations
// ===================================================

import React, { createContext, useContext, useReducer, useCallback } from 'react'
import { useAuth } from './AuthContext'
import {
  PRODUCTION_UPGRADES,
  CLICK_UPGRADES,
  SYNERGY_UPGRADES,
  PRESTIGE_TALENTS,
  getUpgradeCost,
  getClickUpgradeCost,
  getSynergyCost,
  getPrestigeTalentCost,
  getMilestoneMultiplier,
  BUILDING_MILESTONES,
} from '../data/upgrades'
import { getSeason } from '../data/seasons'
import { getCollectionBonuses, MAX_BEE_LEVEL, BEES } from '../data/bees'
import {
  generateDailyQuests,
  emptyQuestProgress,
  getDateKey,
  getPreviousDateKey,
  getStreakMultiplier,
  QUEST_REWARD_SECONDS,
  QUEST_REWARD_MINIMUM,
} from '../data/quests'

const GameContext = createContext(null)

// --- Initial State ---
export const initialState = {
  honey: 0,
  totalHoney: 0,        // lifetime total (for leaderboard)
  clickPower: 1,         // honey per click (base, before multipliers)
  honeyPerSecond: 0,     // passive income (base, before multipliers)
  upgrades: {},          // { upgradeId: count }
  clickUpgrades: {},     // { upgradeId: count }
  synergyUpgrades: {},   // { synergyId: count }
  totalClicks: 0,        // lifetime clicks
  goldenBeesClicked: 0,  // lifetime golden bees captured
  playTime: 0,           // total play time in seconds
  achievements: [],      // array of unlocked achievement ids
  royalJelly: 0,         // prestige currency
  totalJellyClaimed: 0,  // lifetime royal jelly claimed through ascensions
  prestigeTalents: {},   // { talentId: count }
  prestigeCount: 0,      // total ascensions performed
  frenzyTimeLeft: 0,     // seconds left for frenzy
  clickStormTimeLeft: 0, // seconds left for x77 click storm
  blessingTimeLeft: 0,   // seconds left for x10 blessing
  comboCount: 0,         // current combo hits
  comboDecayTimer: 0,    // time since last click (for combo decay)
  comboTier: 0,          // current combo tier (0=none, 1=x1.5, 2=x2, 3=x3, 4=FEVER x5)
  intermissionEnabled: false,
  lastSaved: null,
  // Gift system
  pendingGifts: [],      // array of { fromUid, fromName, type, amount, sentAt }
  // Bee collection: { beeId: level }
  beeCollection: {},
  // Daily quests: { date, quests, progress, claimed, chestOpened, streak, lastChestDate }
  daily: null,
}

// --- Season & bee collection multipliers ---
export function getBonusMultipliers(state) {
  const season = getSeason()
  const bees = getCollectionBonuses(state?.beeCollection)
  return {
    season,
    bees,
    production: (1 + bees.production / 100) * (season.productionMulti || 1),
    click: (1 + bees.click / 100) * (season.clickMulti || 1),
    // Golden bee spawn interval multiplier (< 1 = more frequent)
    goldenSpawn: (season.goldenSpawnMulti || 1) / (1 + bees.golden / 100),
    offlineEfficiency: Math.min(1, (season.offlineEfficiency || OFFLINE_EFFICIENCY) + bees.offline / 100),
    questReward: (season.questRewardMulti || 1) * (1 + bees.quest / 100),
  }
}

// Adds to today's quest progress (no-op without an active day)
function bumpQuest(daily, key, amount) {
  if (!daily || !amount) return daily
  return { ...daily, progress: { ...daily.progress, [key]: (daily.progress?.[key] || 0) + amount } }
}

// Honey reward for a daily quest (production-based, buffs excluded)
export function getQuestReward(state, index) {
  const quest = state.daily?.quests?.[index]
  if (!quest) return 0
  const baseHps = getEffectiveHPS({ ...state, frenzyTimeLeft: 0, blessingTimeLeft: 0 })
  const { questReward } = getBonusMultipliers(state)
  const raw = Math.max(QUEST_REWARD_MINIMUM[quest.difficulty], baseHps * QUEST_REWARD_SECONDS[quest.difficulty])
  return Math.floor(raw * questReward * getStreakMultiplier(getActiveStreak(state.daily)))
}

// A streak only counts if the last chest was opened today or yesterday
export function getActiveStreak(daily) {
  if (!daily?.lastChestDate) return 0
  const alive = daily.lastChestDate === daily.date || daily.lastChestDate === getPreviousDateKey(daily.date)
  return alive ? daily.streak || 0 : 0
}

export function isQuestComplete(daily, index) {
  const quest = daily?.quests?.[index]
  return !!quest && (daily.progress?.[quest.type] || 0) >= quest.target
}

// --- Helper: Get prestige talent level ---
export function getTalentLevel(prestigeTalents, talentId) {
  return prestigeTalents?.[talentId] || 0
}

// --- Effective HPS helper ---
export function getEffectiveHPS(state) {
  if (!state) return 0
  const talents = state.prestigeTalents || {}
  const achievementMulti = 1 + (state.achievements?.length || 0) * 0.01
  
  // Royal Jelly multiplier with Royal Synergy bonus
  const royalSynergyLevel = getTalentLevel(talents, 'royalSynergy')
  const baseJellyBonus = 0.10 + (royalSynergyLevel * 0.0005)
  const jellyMulti = 1 + (state.royalJelly || 0) * baseJellyBonus

  // Frenzy multiplier with Hyper Frenzy talent
  const hyperFrenzyLevel = getTalentLevel(talents, 'hyperFrenzy')
  const frenzyBase = 7 + (hyperFrenzyLevel * 5)
  const frenzyMulti = state.frenzyTimeLeft > 0 ? frenzyBase : 1

  const blessingMulti = state.blessingTimeLeft > 0 ? 10 : 1
  const prestigeProdMulti = getPrestigeProductionMultiplier(talents)
  const friendMulti = 1 + Math.min(state.friendsCount || 0, 10) * 0.01

  const bonusProdMulti = getBonusMultipliers(state).production

  return (state.honeyPerSecond || 0) * achievementMulti * jellyMulti * friendMulti * frenzyMulti * blessingMulti * prestigeProdMulti * bonusProdMulti
}

// --- Offline earnings (no temporary buffs) ---
export const OFFLINE_EFFICIENCY = 0.5        // 50% of the normal production
export const OFFLINE_MAX_SECONDS = 8 * 3600  // capped at 8 hours

export function computeOfflineEarnings(savedState, friendsCount = 0) {
  const efficiency = getBonusMultipliers(savedState).offlineEfficiency
  if (!savedState?.lastSaved) return { seconds: 0, amount: 0, efficiency }
  const elapsed = (Date.now() - new Date(savedState.lastSaved).getTime()) / 1000
  if (!Number.isFinite(elapsed) || elapsed < 60) return { seconds: 0, amount: 0, efficiency }

  const seconds = Math.min(elapsed, OFFLINE_MAX_SECONDS)
  const talents = savedState.prestigeTalents || {}
  const hps = calculateHPS(savedState.upgrades || {}, savedState.synergyUpgrades || {}, talents)
  const effective = getEffectiveHPS({
    ...savedState,
    honeyPerSecond: hps,
    friendsCount,
    frenzyTimeLeft: 0,
    blessingTimeLeft: 0,
  })
  const amount = effective * seconds * efficiency
  return { seconds, amount: Number.isFinite(amount) && amount > 0 ? amount : 0, efficiency }
}

// --- Combo Tiers (shared with the combo gauge in GamePage) ---
export const COMBO_TIERS = [
  { threshold: 0,   multiplier: 1,   name_fr: '',               name_en: '',              color: '#555' },
  { threshold: 10,  multiplier: 1.5, name_fr: 'COMBO x1.5',     name_en: 'COMBO x1.5',    color: '#5dba3b' },
  { threshold: 25,  multiplier: 2,   name_fr: 'COMBO x2',       name_en: 'COMBO x2',      color: '#ffaa00' },
  { threshold: 50,  multiplier: 3,   name_fr: 'COMBO x3',       name_en: 'COMBO x3',      color: '#ff6600' },
  { threshold: 100, multiplier: 5,   name_fr: '🔥 FIÈVRE x5 🔥', name_en: '🔥 FEVER x5 🔥', color: '#ff0040' },
]

function getComboTier(comboCount) {
  let tier = 0
  for (let i = COMBO_TIERS.length - 1; i >= 0; i--) {
    if (comboCount >= COMBO_TIERS[i].threshold) {
      tier = i
      break
    }
  }
  return tier
}

// --- Helper: Calculate total HPS with all multipliers ---
function calculateHPS(upgrades, synergyUpgrades, prestigeTalents) {
  let totalHPS = 0
  const buildingHPS = {} // store per-building HPS for synergy calc
  const milestoneBoost = getTalentLevel(prestigeTalents, 'milestonePower') > 0 ? 2.5 : 2

  PRODUCTION_UPGRADES.forEach((u) => {
    const count = upgrades[u.id] || 0
    if (count <= 0) return

    const milestoneMulti = getMilestoneMultiplier(count, milestoneBoost)
    const baseHPS = u.baseProduction * count * milestoneMulti
    buildingHPS[u.id] = baseHPS
  })

  // Apply synergy bonuses
  SYNERGY_UPGRADES.forEach((syn) => {
    const synCount = synergyUpgrades?.[syn.id] || 0
    if (synCount <= 0 || !syn.targetBuilding || !syn.bonusPerSource) return

    const sourceCount = upgrades[syn.sourceBuilding] || 0
    if (sourceCount <= 0) return

    const bonusMultiplier = 1 + (syn.bonusPerSource * sourceCount)
    if (buildingHPS[syn.targetBuilding]) {
      buildingHPS[syn.targetBuilding] *= bonusMultiplier
    }
  })

  // Sum all
  Object.values(buildingHPS).forEach((hps) => {
    totalHPS += hps
  })

  return totalHPS
}

// --- Helper: Calculate click power with HPS synergy & Celestial boosts ---
function calculateClickPower(clickUpgrades, honeyPerSecond, prestigeTalents) {
  let baseClickPower = 1
  let totalHpsPercent = 0

  CLICK_UPGRADES.forEach((u) => {
    const count = clickUpgrades[u.id] || 0
    baseClickPower += u.clickBonus * count
    totalHpsPercent += (u.hpsPercent || 0) * count
  })

  // Add percentage of HPS to click power
  const hpsBonus = honeyPerSecond * (totalHpsPercent / 100)
  const rawClickPower = baseClickPower + hpsBonus

  // Cosmic Touch multiplier (+100% per level)
  const cosmicTouchLevel = getTalentLevel(prestigeTalents, 'cosmicTouch')
  const cosmicTouchMulti = 1 + (cosmicTouchLevel * 1.0)

  return rawClickPower * cosmicTouchMulti
}

// --- Helper: Get prestige multipliers ---
export function getPrestigeClickMultiplier(prestigeTalents) {
  const level = getTalentLevel(prestigeTalents, 'clickForce')
  const baseForce = Math.pow(1.5, level)
  const infiniteAsc = Math.pow(2.0, getTalentLevel(prestigeTalents, 'infiniteAscension'))
  const godhoodMulti = getTalentLevel(prestigeTalents, 'godhood') > 0 ? 6.0 : 1.0
  return baseForce * infiniteAsc * godhoodMulti
}

export function getPrestigeProductionMultiplier(prestigeTalents) {
  const boostLevel = getTalentLevel(prestigeTalents, 'productionBoost')
  const astralLevel = getTalentLevel(prestigeTalents, 'astralSwarm')
  const infiniteAsc = Math.pow(2.0, getTalentLevel(prestigeTalents, 'infiniteAscension'))
  const godhoodMulti = getTalentLevel(prestigeTalents, 'godhood') > 0 ? 6.0 : 1.0

  const prodBoost = Math.pow(1.25, boostLevel)
  const astralBoost = 1 + (astralLevel * 0.50)

  return prodBoost * astralBoost * infiniteAsc * godhoodMulti
}

export function getFrenzyBaseDuration(prestigeTalents, beeCollection = null) {
  const level = getTalentLevel(prestigeTalents, 'frenzyDuration')
  const beeSeconds = getCollectionBonuses(beeCollection).frenzy
  return 25 + (level * 10) + beeSeconds // base 25s + 10s per level + collection
}

export function getComboSpeedBonus(prestigeTalents) {
  const level = getTalentLevel(prestigeTalents, 'comboSpeed')
  return 1 + (level * 0.20) // +20% combo build speed per level
}

export function getBossDamageMultiplier(prestigeTalents) {
  const slayerLevel = getTalentLevel(prestigeTalents, 'bossSlayer')
  const godhoodBoost = getTalentLevel(prestigeTalents, 'godhood') > 0 ? 1.5 : 1.0
  return (1 + slayerLevel * 0.25) * godhoodBoost
}

export function getGlobalDiscount(prestigeTalents, synergyUpgrades, upgrades) {
  const discountTalentLevel = getTalentLevel(prestigeTalents, 'celestialDiscount')
  let discount = Math.min(0.40, discountTalentLevel * 0.05)

  // Cyber Overclock synergy
  const cyberOverclockCount = synergyUpgrades?.['cyberOverclock'] || 0
  if (cyberOverclockCount > 0) {
    const cyberHiveCount = upgrades?.['cyberHive'] || 0
    discount += Math.min(0.30, cyberHiveCount * 0.02)
  }

  return Math.min(0.70, discount)
}

// --- Reducer ---
export function gameReducer(state, action) {
  switch (action.type) {
    case 'CLICK': {
      const talents = state.prestigeTalents || {}
      const achievementMulti = 1 + (state.achievements?.length || 0) * 0.01
      
      const royalSynergyLevel = getTalentLevel(talents, 'royalSynergy')
      const baseJellyBonus = 0.10 + (royalSynergyLevel * 0.0005)
      const jellyMulti = 1 + (state.royalJelly || 0) * baseJellyBonus

      const friendMulti = 1 + (action.friendsCount || 0) * 0.01

      const hyperFrenzyLevel = getTalentLevel(talents, 'hyperFrenzy')
      const frenzyBase = 7 + (hyperFrenzyLevel * 5)
      const frenzyMulti = state.frenzyTimeLeft > 0 ? frenzyBase : 1

      const clickStormMulti = state.clickStormTimeLeft > 0 ? 77 : 1
      const blessingMulti = state.blessingTimeLeft > 0 ? 10 : 1
      const prestigeClickMulti = getPrestigeClickMultiplier(talents)

      // Combo multiplier
      const comboMulti = COMBO_TIERS[state.comboTier]?.multiplier || 1

      // Critical Sting check
      const critLevel = getTalentLevel(talents, 'critMaster')
      const critChance = critLevel * 0.05
      const isCrit = critChance > 0 && Math.random() < critChance
      const critMulti = isCrit ? 10 : 1

      // Nectar Duplicator check
      const duplicatorLevel = getTalentLevel(talents, 'nectarDuplicator')
      const doubleChance = duplicatorLevel * 0.10
      const isDouble = doubleChance > 0 && Math.random() < doubleChance
      const doubleMulti = isDouble ? 2 : 1

      // Recalculate clickPower with HPS synergy
      const effectiveClickPower = calculateClickPower(state.clickUpgrades, state.honeyPerSecond, talents)

      const totalMulti =
        achievementMulti *
        jellyMulti *
        friendMulti *
        frenzyMulti *
        clickStormMulti *
        blessingMulti *
        prestigeClickMulti *
        comboMulti *
        critMulti *
        doubleMulti *
        getBonusMultipliers(state).click

      const clickAmount = effectiveClickPower * totalMulti

      // Increase combo
      const comboSpeed = getComboSpeedBonus(talents)
      const newComboCount = state.comboCount + (1 * comboSpeed)
      const newComboTier = getComboTier(newComboCount)

      let daily = bumpQuest(state.daily, 'clicks', 1)
      daily = bumpQuest(daily, 'honey', clickAmount)
      if (newComboTier === COMBO_TIERS.length - 1 && state.comboTier < COMBO_TIERS.length - 1) {
        daily = bumpQuest(daily, 'fever', 1)
      }

      return {
        ...state,
        honey: state.honey + clickAmount,
        totalHoney: state.totalHoney + clickAmount,
        totalClicks: (state.totalClicks || 0) + 1,
        clickPower: effectiveClickPower,
        comboCount: newComboCount,
        comboTier: newComboTier,
        comboDecayTimer: 0,
        daily,
      }
    }

    case 'TICK': {
      const delta = action.delta // seconds since last tick
      const talents = state.prestigeTalents || {}
      const achievementMulti = 1 + (state.achievements?.length || 0) * 0.01

      const royalSynergyLevel = getTalentLevel(talents, 'royalSynergy')
      const baseJellyBonus = 0.10 + (royalSynergyLevel * 0.0005)
      const jellyMulti = 1 + (state.royalJelly || 0) * baseJellyBonus

      const friendMulti = 1 + (action.friendsCount || 0) * 0.01

      const hyperFrenzyLevel = getTalentLevel(talents, 'hyperFrenzy')
      const frenzyBase = 7 + (hyperFrenzyLevel * 5)

      const prestigeProdMulti = getPrestigeProductionMultiplier(talents)

      // Buffs only apply while they last: integrate exactly over the delta, so a
      // long delta (background tab) does not keep frenzy/blessing on the whole time.
      const frenzyTime = Math.min(delta, state.frenzyTimeLeft || 0)
      const blessingTime = Math.min(delta, state.blessingTimeLeft || 0)
      const buffedSeconds =
        delta +
        frenzyTime * (frenzyBase - 1) +
        blessingTime * (10 - 1) +
        Math.min(frenzyTime, blessingTime) * (frenzyBase - 1) * (10 - 1)

      const earned =
        state.honeyPerSecond *
        buffedSeconds *
        achievementMulti *
        jellyMulti *
        friendMulti *
        prestigeProdMulti *
        getBonusMultipliers(state).production

      // Decay combo if not clicking
      const newDecayTimer = state.comboDecayTimer + delta
      let newComboCount = state.comboCount
      let newComboTier = state.comboTier

      if (newDecayTimer > 0.8) {
        newComboCount = Math.max(0, state.comboCount - (delta * 15))
        newComboTier = getComboTier(Math.floor(newComboCount))
      }

      const newFrenzyTimeLeft = state.frenzyTimeLeft > 0 ? Math.max(0, state.frenzyTimeLeft - delta) : 0
      const newClickStormTimeLeft = state.clickStormTimeLeft > 0 ? Math.max(0, state.clickStormTimeLeft - delta) : 0
      const newBlessingTimeLeft = state.blessingTimeLeft > 0 ? Math.max(0, state.blessingTimeLeft - delta) : 0

      return {
        ...state,
        honey: state.honey + earned,
        totalHoney: state.totalHoney + earned,
        playTime: (state.playTime || 0) + delta,
        frenzyTimeLeft: newFrenzyTimeLeft,
        clickStormTimeLeft: newClickStormTimeLeft,
        blessingTimeLeft: newBlessingTimeLeft,
        comboCount: newComboCount,
        comboTier: newComboTier,
        comboDecayTimer: newDecayTimer,
        daily: bumpQuest(bumpQuest(state.daily, 'honey', earned), 'playtime', delta),
      }
    }

    case 'GOLDEN_BEE_EFFECT': {
      const frenzyDuration = getFrenzyBaseDuration(state.prestigeTalents, state.beeCollection)
      const caught = {
        ...state,
        goldenBeesClicked: (state.goldenBeesClicked || 0) + 1,
        daily: bumpQuest(state.daily, 'golden', 1),
      }

      if (action.effectType === 'frenzy') {
        return { ...caught, frenzyTimeLeft: frenzyDuration }
      } else if (action.effectType === 'click_storm') {
        return { ...caught, clickStormTimeLeft: 12 }
      } else if (action.effectType === 'honey_rain') {
        const effectiveHps = getEffectiveHPS(state)
        const bonus = action.bonus || Math.max(50000, Math.floor(effectiveHps * 900))
        return {
          ...caught,
          honey: state.honey + bonus,
          totalHoney: state.totalHoney + bonus,
          daily: bumpQuest(caught.daily, 'honey', bonus),
        }
      } else if (action.effectType === 'blessing') {
        return { ...caught, blessingTimeLeft: 30 }
      }
      return caught
    }

    case 'PRESTIGE': {
      const jellyBonusLevel = getTalentLevel(state.prestigeTalents, 'jellyHarvest')
      const jellyBonusMulti = 1 + (jellyBonusLevel * 0.10)
      const lifetimePotentialJelly = Math.floor(Math.cbrt(state.totalHoney / 100000000) * jellyBonusMulti)
      const jellyEarned = Math.max(0, lifetimePotentialJelly - (state.totalJellyClaimed || 0))

      if (jellyEarned <= 0) return state

      // Starting honey from prestige talent
      const headStartLevel = getTalentLevel(state.prestigeTalents, 'headStart')
      const startingHoney = headStartLevel * 10000

      return {
        ...initialState,
        honey: startingHoney,
        totalHoney: state.totalHoney,
        totalClicks: state.totalClicks,
        goldenBeesClicked: state.goldenBeesClicked || 0,
        prestigeCount: (state.prestigeCount || 0) + 1,
        playTime: state.playTime,
        achievements: state.achievements,
        royalJelly: (state.royalJelly || 0) + jellyEarned,
        totalJellyClaimed: (state.totalJellyClaimed || 0) + jellyEarned,
        prestigeTalents: state.prestigeTalents, // keep prestige talents!
        beeCollection: state.beeCollection || {},
        daily: state.daily,
        intermissionEnabled: state.intermissionEnabled,
      }
    }

    case 'BUY_PRESTIGE_TALENT': {
      const talent = PRESTIGE_TALENTS.find((t) => t.id === action.talentId)
      if (!talent) return state

      const currentLevel = state.prestigeTalents?.[talent.id] || 0
      if (talent.maxCount && currentLevel >= talent.maxCount) return state

      const cost = getPrestigeTalentCost(talent, currentLevel)
      if ((state.royalJelly || 0) < cost) return state

      const newPrestigeTalents = {
        ...state.prestigeTalents,
        [talent.id]: currentLevel + 1,
      }

      // Recalculate HPS and Click Power with new talent levels
      const newHPS = calculateHPS(state.upgrades, state.synergyUpgrades, newPrestigeTalents)
      const newClickPower = calculateClickPower(state.clickUpgrades, newHPS, newPrestigeTalents)

      return {
        ...state,
        royalJelly: state.royalJelly - cost,
        prestigeTalents: newPrestigeTalents,
        honeyPerSecond: newHPS,
        clickPower: newClickPower,
      }
    }

    case 'UNLOCK_ACHIEVEMENT': {
      if (state.achievements?.includes(action.id)) return state
      return {
        ...state,
        achievements: [...(state.achievements || []), action.id],
      }
    }

    case 'BUY_PRODUCTION_UPGRADE': {
      // Bulk buy: repeat single purchases while affordable (exact same costs)
      const quantity = Math.max(1, Math.floor(action.quantity || 1))
      if (quantity > 1) {
        let next = state
        for (let i = 0; i < quantity; i++) {
          const after = gameReducer(next, { type: 'BUY_PRODUCTION_UPGRADE', upgradeId: action.upgradeId })
          if (after === next) break
          next = after
        }
        return next
      }

      const upgrade = PRODUCTION_UPGRADES.find((u) => u.id === action.upgradeId)
      if (!upgrade) return state

      const currentCount = state.upgrades[upgrade.id] || 0
      if (upgrade.maxCount && currentCount >= upgrade.maxCount) return state

      const discount = getGlobalDiscount(state.prestigeTalents, state.synergyUpgrades, state.upgrades)
      const cost = getUpgradeCost(upgrade, currentCount, discount)
      if (state.honey < cost) return state

      const newCount = currentCount + 1
      const newUpgrades = { ...state.upgrades, [upgrade.id]: newCount }

      // Recalculate total honey per second with milestones, synergies & prestige
      const newHPS = calculateHPS(newUpgrades, state.synergyUpgrades, state.prestigeTalents)
      const newClickPower = calculateClickPower(state.clickUpgrades, newHPS, state.prestigeTalents)

      return {
        ...state,
        honey: state.honey - cost,
        upgrades: newUpgrades,
        honeyPerSecond: newHPS,
        clickPower: newClickPower,
        daily: bumpQuest(state.daily, 'buildings', 1),
      }
    }

    case 'BUY_CLICK_UPGRADE': {
      const quantity = Math.max(1, Math.floor(action.quantity || 1))
      if (quantity > 1) {
        let next = state
        for (let i = 0; i < quantity; i++) {
          const after = gameReducer(next, { type: 'BUY_CLICK_UPGRADE', upgradeId: action.upgradeId })
          if (after === next) break
          next = after
        }
        return next
      }

      const upgrade = CLICK_UPGRADES.find((u) => u.id === action.upgradeId)
      if (!upgrade) return state

      const currentCount = state.clickUpgrades[upgrade.id] || 0
      if (upgrade.maxCount && currentCount >= upgrade.maxCount) return state

      const discount = getGlobalDiscount(state.prestigeTalents, state.synergyUpgrades, state.upgrades)
      const cost = getClickUpgradeCost(upgrade, currentCount, discount)
      if (state.honey < cost) return state

      const newClickUpgrades = { ...state.clickUpgrades, [upgrade.id]: currentCount + 1 }

      // Recalculate click power with HPS synergy & Celestial boosts
      const newClickPower = calculateClickPower(newClickUpgrades, state.honeyPerSecond, state.prestigeTalents)

      return {
        ...state,
        honey: state.honey - cost,
        clickUpgrades: newClickUpgrades,
        clickPower: newClickPower,
      }
    }

    case 'BUY_SYNERGY_UPGRADE': {
      const synergy = SYNERGY_UPGRADES.find((s) => s.id === action.synergyId)
      if (!synergy) return state

      const currentCount = state.synergyUpgrades?.[synergy.id] || 0
      if (synergy.maxCount && currentCount >= synergy.maxCount) return state

      const cost = getSynergyCost(synergy, currentCount)
      if (state.honey < cost) return state

      const newSynergyUpgrades = { ...state.synergyUpgrades, [synergy.id]: currentCount + 1 }

      // Recalculate HPS with new synergies
      const newHPS = calculateHPS(state.upgrades, newSynergyUpgrades, state.prestigeTalents)
      const newClickPower = calculateClickPower(state.clickUpgrades, newHPS, state.prestigeTalents)

      return {
        ...state,
        honey: state.honey - cost,
        synergyUpgrades: newSynergyUpgrades,
        honeyPerSecond: newHPS,
        clickPower: newClickPower,
      }
    }

    case 'CLAIM_GIFT': {
      const gifts = state.pendingGifts || []
      const gift = gifts[action.giftIndex]
      if (!gift) return state

      let newState = { ...state }
      if (gift.type === 'nectar') {
        const bonus = gift.amount || (state.honeyPerSecond * 60)
        newState.honey = state.honey + bonus
        newState.totalHoney = state.totalHoney + bonus
      } else if (gift.type === 'boost') {
        newState.blessingTimeLeft = (state.blessingTimeLeft || 0) + 30
      }

      newState.pendingGifts = gifts.filter((_, i) => i !== action.giftIndex)
      return newState
    }

    case 'ADD_GIFT': {
      return {
        ...state,
        pendingGifts: [...(state.pendingGifts || []), action.gift],
      }
    }

    case 'LOAD_SAVE': {
      const loaded = action.savedState || {}
      const talents = loaded.prestigeTalents || {}
      const upgrades = loaded.upgrades || {}
      const clickUpgrades = loaded.clickUpgrades || {}
      const synergyUpgrades = loaded.synergyUpgrades || {}

      const hps = calculateHPS(upgrades, synergyUpgrades, talents)
      const clickP = calculateClickPower(clickUpgrades, hps, talents)

      return {
        ...initialState,
        ...loaded,
        honeyPerSecond: hps,
        clickPower: clickP,
      }
    }

    case 'ADD_HONEY': {
      const amount = action.amount
      if (!Number.isFinite(amount) || amount <= 0) return state
      return { ...state, honey: state.honey + amount, totalHoney: state.totalHoney + amount }
    }

    case 'SET_GIFTS': {
      return { ...state, pendingGifts: action.gifts || [] }
    }

    // --- Daily quests ---
    case 'ENSURE_DAY': {
      const today = action.today || getDateKey()
      if (state.daily?.date === today) return state
      const baseHps = getEffectiveHPS({ ...state, frenzyTimeLeft: 0, blessingTimeLeft: 0 })
      return {
        ...state,
        daily: {
          date: today,
          quests: generateDailyQuests(today, baseHps),
          progress: emptyQuestProgress(),
          claimed: [false, false, false],
          chestOpened: false,
          streak: state.daily?.streak || 0,
          lastChestDate: state.daily?.lastChestDate || null,
        },
      }
    }

    case 'CLAIM_QUEST': {
      const daily = state.daily
      const i = action.index
      if (!daily || daily.claimed?.[i] || !isQuestComplete(daily, i)) return state
      const reward = getQuestReward(state, i)
      const claimed = [...(daily.claimed || [false, false, false])]
      claimed[i] = true
      return {
        ...state,
        honey: state.honey + reward,
        totalHoney: state.totalHoney + reward,
        daily: { ...daily, claimed },
      }
    }

    case 'OPEN_QUEST_CHEST': {
      const daily = state.daily
      if (!daily || daily.chestOpened || !daily.claimed?.every(Boolean)) return state
      const streak = daily.lastChestDate === getPreviousDateKey(daily.date) ? (daily.streak || 0) + 1 : 1
      const opened = { ...state, daily: { ...daily, chestOpened: true, streak, lastChestDate: daily.date } }
      return action.beeId ? gameReducer(opened, { type: 'GRANT_BEE', beeId: action.beeId }) : opened
    }

    // --- Bee collection ---
    case 'GRANT_BEE': {
      if (!BEES.some((b) => b.id === action.beeId)) return state
      const level = state.beeCollection?.[action.beeId] || 0
      if (level >= MAX_BEE_LEVEL) {
        // Already maxed: converted into 10 minutes of production
        const bonus = Math.max(1000, getEffectiveHPS({ ...state, frenzyTimeLeft: 0, blessingTimeLeft: 0 }) * 600)
        return { ...state, honey: state.honey + bonus, totalHoney: state.totalHoney + bonus }
      }
      return { ...state, beeCollection: { ...(state.beeCollection || {}), [action.beeId]: level + 1 } }
    }

    case 'SET_LAST_SAVED': {
      return { ...state, lastSaved: action.time }
    }

    case 'TOGGLE_INTERMISSION': {
      return { ...state, intermissionEnabled: !state.intermissionEnabled }
    }

    default:
      return state
  }
}

// --- Provider ---
export function GameProvider({ children }) {
  const [state, dispatch] = useReducer(gameReducer, initialState)

  let friendsCount = 0
  try {
    const { userProfile } = useAuth()
    friendsCount = Math.min(userProfile?.friends?.length || 0, 10)
  } catch (err) {
    // Auth context not available yet
  }

  const click = useCallback(() => {
    dispatch({ type: 'CLICK', friendsCount })
  }, [friendsCount])

  const tick = useCallback((delta) => {
    dispatch({ type: 'TICK', delta, friendsCount })
  }, [friendsCount])

  const buyProductionUpgrade = useCallback((upgradeId, quantity = 1) => {
    dispatch({ type: 'BUY_PRODUCTION_UPGRADE', upgradeId, quantity })
  }, [])

  const buyClickUpgrade = useCallback((upgradeId, quantity = 1) => {
    dispatch({ type: 'BUY_CLICK_UPGRADE', upgradeId, quantity })
  }, [])

  const buySynergyUpgrade = useCallback((synergyId) => {
    dispatch({ type: 'BUY_SYNERGY_UPGRADE', synergyId })
  }, [])

  const buyPrestigeTalent = useCallback((talentId) => {
    dispatch({ type: 'BUY_PRESTIGE_TALENT', talentId })
  }, [])

  const loadSave = useCallback((savedState) => {
    dispatch({ type: 'LOAD_SAVE', savedState })
  }, [])

  const value = {
    ...state,
    friendsCount,
    click,
    tick,
    buyProductionUpgrade,
    buyClickUpgrade,
    buySynergyUpgrade,
    buyPrestigeTalent,
    loadSave,
    dispatch,
  }

  return (
    <GameContext.Provider value={value}>
      {children}
    </GameContext.Provider>
  )
}

// --- Hook ---
export function useGame() {
  const context = useContext(GameContext)
  if (!context) {
    throw new Error('useGame must be used within a GameProvider')
  }
  return context
}

export default GameContext
