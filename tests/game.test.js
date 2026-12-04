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
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-04T12:00:00Z') }))
  afterEach(() => vi.useRealTimers())

  const save = (lastSaved) => ({ ...initialState, upgrades: { babyBee: 10 }, lastSaved }) // 10 baby bees = 10 hps

  it('gives 50% of production for the time away', () => {
    const { seconds, amount } = computeOfflineEarnings(save('2026-12-04T11:00:00Z'))
    expect(seconds).toBe(3600)
    expect(amount).toBeCloseTo(10 * 3600 * 0.5)
  })

  it('is capped at 8 hours', () => {
    const { seconds } = computeOfflineEarnings(save('2026-11-01T00:00:00Z'))
    expect(seconds).toBe(OFFLINE_MAX_SECONDS)
  })

  it('gives nothing for less than a minute, a future date, or no date', () => {
    expect(computeOfflineEarnings(save('2026-12-04T11:59:30Z')).amount).toBe(0)
    expect(computeOfflineEarnings(save('2026-12-05T00:00:00Z')).amount).toBe(0)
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
