// ===================================================
// Game logic tests — run with: npm test
// ===================================================

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// GameContext imports AuthContext (Firebase); the reducer does not need it.
vi.mock('../src/contexts/AuthContext', () => ({ useAuth: () => ({}) }))

const { gameReducer, initialState, computeOfflineEarnings, getEffectiveHPS, OFFLINE_MAX_SECONDS } =
  await import('../src/contexts/GameContext.jsx')

const withHps = (hps, extra = {}) => ({ ...initialState, honeyPerSecond: hps, ...extra })

describe('TICK', () => {
  it('produces honeyPerSecond × delta with no buff', () => {
    const s = gameReducer(withHps(10), { type: 'TICK', delta: 2 })
    expect(s.honey).toBeCloseTo(20)
    expect(s.totalHoney).toBeCloseTo(20)
  })

  it('applies frenzy only while it lasts during a long delta (background tab)', () => {
    // frenzy x7 for 10s, then normal for 90s => 10*7 + 90 = 160 seconds of production
    const s = gameReducer(withHps(1, { frenzyTimeLeft: 10 }), { type: 'TICK', delta: 100 })
    expect(s.honey).toBeCloseTo(160)
    expect(s.frenzyTimeLeft).toBe(0)
  })

  it('stacks frenzy and blessing exactly on their overlap', () => {
    // frenzy x7 for 10s, blessing x10 for 30s, delta 40s:
    // [0,10] 70/s, [10,30] 10/s, [30,40] 1/s => 700 + 200 + 10 = 910
    const s = gameReducer(withHps(1, { frenzyTimeLeft: 10, blessingTimeLeft: 30 }), { type: 'TICK', delta: 40 })
    expect(s.honey).toBeCloseTo(910)
  })

  it('buff timers expire even with 0 honey per second', () => {
    const s = gameReducer(withHps(0, { clickStormTimeLeft: 12 }), { type: 'TICK', delta: 13 })
    expect(s.clickStormTimeLeft).toBe(0)
  })

  it('applies the friends bonus', () => {
    const s = gameReducer(withHps(100), { type: 'TICK', delta: 1, friendsCount: 5 })
    expect(s.honey).toBeCloseTo(105)
  })
})

describe('getEffectiveHPS', () => {
  it('includes the friends bonus (capped at 10)', () => {
    expect(getEffectiveHPS(withHps(100, { friendsCount: 3 }))).toBeCloseTo(103)
    expect(getEffectiveHPS(withHps(100, { friendsCount: 50 }))).toBeCloseTo(110)
  })
})

describe('offline earnings', () => {
  // A summer day: no seasonal offline bonus
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-07-04T12:00:00') }))
  afterEach(() => vi.useRealTimers())

  const save = (lastSaved, extra = {}) => ({ ...initialState, upgrades: { babyBee: 10 }, lastSaved, ...extra }) // 10 hps

  it('gives 50% of production for the time away', () => {
    const { seconds, amount } = computeOfflineEarnings(save('2026-07-04T11:00:00'))
    expect(seconds).toBe(3600)
    expect(amount).toBeCloseTo(10 * 3600 * 0.5)
  })

  it('gives 75% in winter', () => {
    vi.setSystemTime(new Date('2026-12-04T12:00:00'))
    const { amount, efficiency } = computeOfflineEarnings(save('2026-12-04T11:00:00'))
    expect(efficiency).toBeCloseTo(0.75)
    expect(amount).toBeCloseTo(10 * 3600 * 0.75)
  })

  it('adds the offline bonus of collected bees', () => {
    // sleepy bee level 2 = +4%
    const { efficiency } = computeOfflineEarnings(save('2026-07-04T11:00:00', { beeCollection: { sleepy: 2 } }))
    expect(efficiency).toBeCloseTo(0.54)
  })

  it('is capped at 8 hours', () => {
    const { seconds } = computeOfflineEarnings(save('2026-06-01T00:00:00'))
    expect(seconds).toBe(OFFLINE_MAX_SECONDS)
  })

  it('gives nothing for less than a minute, a future date, or no date', () => {
    expect(computeOfflineEarnings(save('2026-07-04T11:59:30')).amount).toBe(0)
    expect(computeOfflineEarnings(save('2026-07-05T00:00:00')).amount).toBe(0)
    expect(computeOfflineEarnings(save(null)).amount).toBe(0)
    expect(computeOfflineEarnings(save('garbage')).amount).toBe(0)
  })
})

describe('ADD_HONEY / SET_GIFTS / PRESTIGE', () => {
  it('ADD_HONEY ignores invalid amounts', () => {
    expect(gameReducer(initialState, { type: 'ADD_HONEY', amount: NaN })).toBe(initialState)
    expect(gameReducer(initialState, { type: 'ADD_HONEY', amount: -5 })).toBe(initialState)
    expect(gameReducer(initialState, { type: 'ADD_HONEY', amount: 50 }).totalHoney).toBe(50)
  })

  it('SET_GIFTS replaces pending gifts', () => {
    const gifts = [{ fromUid: 'bob', type: 'nectar', amount: 0 }]
    expect(gameReducer(initialState, { type: 'SET_GIFTS', gifts }).pendingGifts).toEqual(gifts)
  })

  it('prestige keeps totalJellyClaimed so jelly cannot be claimed twice', () => {
    const rich = { ...initialState, totalHoney: 1e14, honey: 1e14 }
    const once = gameReducer(rich, { type: 'PRESTIGE' })
    expect(once.royalJelly).toBeGreaterThan(0)
    const again = gameReducer({ ...once, honey: 0 }, { type: 'PRESTIGE' })
    expect(again).toEqual({ ...once, honey: 0 }) // nothing new to claim
  })
})

const { getBulkPurchase } = await import('../src/data/upgrades.js')
const { rollBee, BEES, MAX_BEE_LEVEL } = await import('../src/data/bees.js')
const { getSeason } = await import('../src/data/seasons.js')
const { generateDailyQuests } = await import('../src/data/quests.js')

describe('bulk buy', () => {
  const costAt = (n) => 10 * 2 ** n // 10, 20, 40, 80…

  it('sums the cost of ×N purchases', () => {
    expect(getBulkPurchase(costAt, 0, 3, 1000)).toEqual({ quantity: 3, cost: 70, affordable: true })
    expect(getBulkPurchase(costAt, 0, 3, 50).affordable).toBe(false)
  })

  it('Max buys as many as affordable, and respects maxCount', () => {
    expect(getBulkPurchase(costAt, 0, 'max', 75)).toEqual({ quantity: 3, cost: 70, affordable: true })
    expect(getBulkPurchase(costAt, 0, 'max', 5)).toEqual({ quantity: 1, cost: 10, affordable: false })
    expect(getBulkPurchase(costAt, 2, 'max', 1e9, 4).quantity).toBe(2)
    expect(getBulkPurchase(costAt, 4, 10, 1e9, 4).quantity).toBe(0)
  })

  it('the reducer buys ×10 at the exact cost of 10 single buys', () => {
    let single = { ...initialState, honey: 1e6 }
    for (let i = 0; i < 10; i++) single = gameReducer(single, { type: 'BUY_PRODUCTION_UPGRADE', upgradeId: 'babyBee' })
    const bulk = gameReducer({ ...initialState, honey: 1e6 }, { type: 'BUY_PRODUCTION_UPGRADE', upgradeId: 'babyBee', quantity: 10 })
    expect(bulk.upgrades.babyBee).toBe(10)
    expect(bulk.honey).toBeCloseTo(single.honey)
  })

  it('stops a bulk buy when honey runs out', () => {
    const s = gameReducer({ ...initialState, honey: 250 }, { type: 'BUY_PRODUCTION_UPGRADE', upgradeId: 'babyBee', quantity: 100 })
    expect(s.upgrades.babyBee).toBeGreaterThan(0)
    expect(s.upgrades.babyBee).toBeLessThan(100)
    expect(s.honey).toBeGreaterThanOrEqual(0)
  })
})

describe('daily quests', () => {
  const day = (state, today) => gameReducer(state, { type: 'ENSURE_DAY', today })
  const completeAll = (state) => ({
    ...state,
    daily: {
      ...state.daily,
      progress: Object.fromEntries(state.daily.quests.map((q) => [q.type, q.target])),
    },
  })
  const claimAll = (state) => [0, 1, 2].reduce((s, index) => gameReducer(s, { type: 'CLAIM_QUEST', index }), state)

  it('generates the same 3 distinct quests for a given day', () => {
    const a = generateDailyQuests('2026-07-04', 100)
    expect(a).toEqual(generateDailyQuests('2026-07-04', 100))
    expect(a).toHaveLength(3)
    expect(new Set(a.map((q) => q.type)).size).toBe(3)
  })

  it('ENSURE_DAY keeps the same day and resets on a new one', () => {
    const s1 = day(initialState, '2026-07-04')
    expect(day(s1, '2026-07-04')).toBe(s1)
    expect(day(s1, '2026-07-05').daily.date).toBe('2026-07-05')
  })

  it('a quest can only be claimed once complete, and only once', () => {
    const s = day(initialState, '2026-07-04')
    expect(gameReducer(s, { type: 'CLAIM_QUEST', index: 0 })).toBe(s)
    const done = completeAll(s)
    const claimed = gameReducer(done, { type: 'CLAIM_QUEST', index: 0 })
    expect(claimed.honey).toBeGreaterThan(done.honey)
    expect(gameReducer(claimed, { type: 'CLAIM_QUEST', index: 0 })).toBe(claimed)
  })

  it('the chest opens after all claims and counts the streak', () => {
    let s = day(initialState, '2026-07-04')
    expect(gameReducer(s, { type: 'OPEN_QUEST_CHEST' })).toBe(s)
    s = gameReducer(claimAll(completeAll(s)), { type: 'OPEN_QUEST_CHEST', beeId: 'worker' })
    expect(s.daily.streak).toBe(1)
    expect(s.beeCollection.worker).toBe(1)

    s = gameReducer(claimAll(completeAll(day(s, '2026-07-05'))), { type: 'OPEN_QUEST_CHEST' })
    expect(s.daily.streak).toBe(2)

    // A day skipped: the streak starts over
    s = gameReducer(claimAll(completeAll(day(s, '2026-07-07'))), { type: 'OPEN_QUEST_CHEST' })
    expect(s.daily.streak).toBe(1)
  })
})

describe('bee collection', () => {
  it('GRANT_BEE levels up to the max, then converts to honey', () => {
    let s = initialState
    for (let i = 0; i < MAX_BEE_LEVEL; i++) s = gameReducer(s, { type: 'GRANT_BEE', beeId: 'worker' })
    expect(s.beeCollection.worker).toBe(MAX_BEE_LEVEL)
    const after = gameReducer(s, { type: 'GRANT_BEE', beeId: 'worker' })
    expect(after.beeCollection.worker).toBe(MAX_BEE_LEVEL)
    expect(after.honey).toBeGreaterThan(s.honey)
  })

  it('ignores unknown bees', () => {
    expect(gameReducer(initialState, { type: 'GRANT_BEE', beeId: 'nope' })).toBe(initialState)
  })

  it('rollBee only gives seasonal bees in their season, and respects the minimum rarity', () => {
    for (let i = 0; i < 200; i++) {
      const bee = rollBee({ season: 'summer', minRarity: 'legendary', random: Math.random })
      expect(bee.rarity).toBe('legendary')
      expect(!bee.season || bee.season === 'summer').toBe(true)
    }
    expect(BEES.every((b) => b.id)).toBe(true)
  })
})

describe('seasons', () => {
  it('follow the calendar', () => {
    expect(getSeason(new Date('2026-04-10T12:00:00')).id).toBe('spring')
    expect(getSeason(new Date('2026-07-10T12:00:00')).id).toBe('summer')
    expect(getSeason(new Date('2026-10-10T12:00:00')).id).toBe('autumn')
    expect(getSeason(new Date('2026-01-10T12:00:00')).id).toBe('winter')
  })
})
