// ===================================================
// Firestore rules tests — run with:
//   npx firebase emulators:exec --only firestore "npx vitest run tests/firestore.rules.test.js"
// ===================================================

import { readFileSync } from 'node:fs'
import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, addDoc, query, where,
  writeBatch, arrayUnion, arrayRemove, deleteField, increment,
} from 'firebase/firestore'

const ADMIN_EMAIL = 'ruebudu69@gmail.com'
let env

const ctx = (uid, email = `${uid}@test.dev`) =>
  env.authenticatedContext(uid, { email, email_verified: true }).firestore()

async function seed(fn) {
  await env.withSecurityRulesDisabled(async (c) => fn(c.firestore()))
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'bee-clicker-rules-test',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})

afterAll(async () => env?.cleanup())

beforeEach(async () => {
  await env.clearFirestore()
  await seed(async (db) => {
    await setDoc(doc(db, 'licenseKeys', 'AAAA-BBBB-CCCC'), { key: 'AAAA-BBBB-CCCC', used: false, usedBy: null, usedAt: null })
    await setDoc(doc(db, 'licenseKeys', 'USED-USED-USED'), { key: 'USED-USED-USED', used: true, usedBy: 'someone', usedAt: 'x' })
    await setDoc(doc(db, 'users', 'alice'), { uid: 'alice', displayName: 'Alice', friends: ['bob'], isAdmin: false, licenseKey: 'K1', createdAt: 'x' })
    await setDoc(doc(db, 'users', 'bob'), { uid: 'bob', displayName: 'Bob', friends: ['alice'], isAdmin: false, licenseKey: 'K2', createdAt: 'x' })
    await setDoc(doc(db, 'users', 'eve'), { uid: 'eve', displayName: 'Eve', friends: [], isAdmin: false, licenseKey: 'K3', createdAt: 'x' })
    await setDoc(doc(db, 'users', 'banned'), { uid: 'banned', displayName: 'B', isBanned: true, createdAt: 'x' })
    await setDoc(doc(db, 'users', 'boss'), { uid: 'boss', displayName: 'Admin', isAdmin: true, createdAt: 'x' })
    await setDoc(doc(db, 'accounts', 'alice'), { email: 'alice@test.dev' })
    await setDoc(doc(db, 'saves', 'alice'), { honey: 10, totalHoney: 1000, pendingGifts: [] })
    await setDoc(doc(db, 'saves', 'bob'), { honey: 10, totalHoney: 1000 })
    await setDoc(doc(db, 'saves', 'banned'), { honey: 10, totalHoney: 1000 })
  })
})

const newProfile = (uid, licenseKey, extra = {}) => ({
  uid, displayName: 'New', photoURL: null, createdAt: 'now', licenseKey, isAdmin: false, ...extra,
})

function signupBatch(db, uid, key, profileExtra = {}) {
  const b = writeBatch(db)
  b.set(doc(db, 'users', uid), newProfile(uid, key, profileExtra))
  b.set(doc(db, 'accounts', uid), { email: `${uid}@test.dev` })
  b.update(doc(db, 'licenseKeys', key), { used: true, usedBy: uid, usedAt: 'now' })
  return b.commit()
}

describe('license keys & sign-up', () => {
  it('anyone can check a key they know, nobody but admin can list keys', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'licenseKeys', 'AAAA-BBBB-CCCC')))
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'licenseKeys')))
    await assertFails(getDocs(collection(ctx('alice'), 'licenseKeys')))
    await assertSucceeds(getDocs(collection(ctx('boss'), 'licenseKeys')))
  })

  it('sign-up with a valid key (atomic batch) works', async () => {
    await assertSucceeds(signupBatch(ctx('newbie'), 'newbie', 'AAAA-BBBB-CCCC'))
  })

  it('sign-up with a used or missing key is refused', async () => {
    await assertFails(signupBatch(ctx('newbie'), 'newbie', 'USED-USED-USED'))
    await assertFails(setDoc(doc(ctx('newbie'), 'users', 'newbie'), newProfile('newbie', 'NOPE-NOPE-NOPE')))
    await assertFails(setDoc(doc(ctx('newbie'), 'users', 'newbie'), newProfile('newbie', 'AAAA-BBBB-CCCC')))
  })

  it('cannot create a profile as admin or banned=false-trick', async () => {
    await assertFails(signupBatch(ctx('newbie'), 'newbie', 'AAAA-BBBB-CCCC', { isAdmin: true }))
  })

  it('players cannot create, delete or forge keys', async () => {
    await assertFails(setDoc(doc(ctx('alice'), 'licenseKeys', 'MINE-MINE-MINE'), { key: 'MINE-MINE-MINE', used: false }))
    await assertFails(deleteDoc(doc(ctx('alice'), 'licenseKeys', 'AAAA-BBBB-CCCC')))
    await assertFails(updateDoc(doc(ctx('alice'), 'licenseKeys', 'USED-USED-USED'), { used: false }))
    // claiming a key without linking it to the profile in the same batch
    await assertFails(updateDoc(doc(ctx('alice'), 'licenseKeys', 'AAAA-BBBB-CCCC'), { used: true, usedBy: 'alice', usedAt: 'now' }))
  })

  it('changing key from settings (batch) works', async () => {
    const db = ctx('alice')
    const b = writeBatch(db)
    b.update(doc(db, 'licenseKeys', 'AAAA-BBBB-CCCC'), { used: true, usedBy: 'alice', usedAt: 'now' })
    b.update(doc(db, 'users', 'alice'), { licenseKey: 'AAAA-BBBB-CCCC' })
    await assertSucceeds(b.commit())
  })

  it('admin (verified email) can bootstrap its profile without a key', async () => {
    const db = ctx('owner', ADMIN_EMAIL)
    await assertSucceeds(setDoc(doc(db, 'users', 'owner'), newProfile('owner', null, { isAdmin: true })))
  })

  it('admin email NOT verified gets no admin rights', async () => {
    const db = env.authenticatedContext('fake', { email: ADMIN_EMAIL, email_verified: false }).firestore()
    await assertFails(setDoc(doc(db, 'users', 'fake'), newProfile('fake', null, { isAdmin: true })))
  })
})

describe('users profile', () => {
  it('owner can edit normal fields', async () => {
    await assertSucceeds(updateDoc(doc(ctx('alice'), 'users', 'alice'), { displayName: 'Alicia', photoURL: 'data:x' }))
    await assertSucceeds(updateDoc(doc(ctx('alice'), 'users', 'alice'), {
      friendRequestsSent: arrayUnion({ toUid: 'eve', toName: 'Eve', sentAt: 'now' }),
    }))
    await assertSucceeds(updateDoc(doc(ctx('alice'), 'users', 'alice'), { giftsSentToday: { date: 'd', recipients: ['bob'] } }))
    await assertSucceeds(updateDoc(doc(ctx('alice'), 'users', 'alice'), { pendingRaidInvite: null }))
  })

  it('owner cannot become admin, nor unban', async () => {
    await assertFails(updateDoc(doc(ctx('alice'), 'users', 'alice'), { isAdmin: true }))
    await assertFails(updateDoc(doc(ctx('banned'), 'users', 'banned'), { isBanned: false }))
    await assertFails(updateDoc(doc(ctx('banned'), 'users', 'banned'), { isBanned: false, banReason: null, bannedAt: null }))
  })

  it('anti-cheat self-ban still works', async () => {
    await assertSucceeds(updateDoc(doc(ctx('alice'), 'users', 'alice'), { isBanned: true, banReason: 'macro', bannedAt: 'now' }))
  })

  it('admin can ban/unban and edit anyone', async () => {
    await assertSucceeds(updateDoc(doc(ctx('boss'), 'users', 'banned'), { isBanned: false, banReason: null }))
    await assertSucceeds(updateDoc(doc(ctx('boss'), 'users', 'alice'), { isBanned: true }))
  })

  it('email migration out of public profile works', async () => {
    await seed((db) => setDoc(doc(db, 'users', 'old'), { uid: 'old', displayName: 'Old', email: 'old@test.dev' }))
    const db = ctx('old')
    await assertSucceeds(setDoc(doc(db, 'accounts', 'old'), { email: 'old@test.dev' }))
    await assertSucceeds(updateDoc(doc(db, 'users', 'old'), { email: deleteField() }))
  })
})

describe('accounts (emails)', () => {
  it('only the owner and the admin can read an email', async () => {
    await assertSucceeds(getDoc(doc(ctx('alice'), 'accounts', 'alice')))
    await assertFails(getDoc(doc(ctx('bob'), 'accounts', 'alice')))
    await assertFails(getDocs(collection(ctx('bob'), 'accounts')))
    await assertSucceeds(getDocs(query(collection(ctx('boss'), 'accounts'), where('email', '==', 'alice@test.dev'))))
  })

  it('cannot register someone else\'s email', async () => {
    await assertFails(setDoc(doc(ctx('eve'), 'accounts', 'eve'), { email: 'alice@test.dev' }))
  })
})

describe('friends (cross-user writes)', () => {
  it('send friend request to another player', async () => {
    await assertSucceeds(updateDoc(doc(ctx('alice'), 'users', 'eve'), {
      friendRequestsReceived: arrayUnion({ fromUid: 'alice', fromName: 'Alice', fromPhoto: null, sentAt: 'now' }),
    }))
  })

  it('cannot forge a request from someone else', async () => {
    await assertFails(updateDoc(doc(ctx('alice'), 'users', 'eve'), {
      friendRequestsReceived: arrayUnion({ fromUid: 'bob', fromName: 'Bob', sentAt: 'now' }),
    }))
  })

  it('remove myself from a friend\'s list', async () => {
    await assertSucceeds(updateDoc(doc(ctx('alice'), 'users', 'bob'), { friends: arrayRemove('alice') }))
  })

  it('cannot force myself into someone\'s friends, nor touch other fields', async () => {
    await assertFails(updateDoc(doc(ctx('alice'), 'users', 'eve'), { friends: arrayUnion('alice') }))
    await assertFails(updateDoc(doc(ctx('alice'), 'users', 'bob'), { displayName: 'hacked' }))
    await assertFails(updateDoc(doc(ctx('alice'), 'users', 'bob'), { isBanned: true }))
    await assertFails(updateDoc(doc(ctx('alice'), 'users', 'bob'), { friends: ['mallory'] }))
  })

  it('raid invites only between friends', async () => {
    const invite = { pendingRaidInvite: { roomId: 'room_alice', fromName: 'Alice', bossName: 'X', sentAt: 'now' } }
    await assertSucceeds(updateDoc(doc(ctx('alice'), 'users', 'bob'), invite))
    await assertFails(updateDoc(doc(ctx('alice'), 'users', 'eve'), invite))
  })
})

describe('saves', () => {
  const save = (totalHoney, honey = 5) => ({
    honey, totalHoney, clickPower: 1, honeyPerSecond: 0, upgrades: {}, clickUpgrades: {}, pendingGifts: [], lastSaved: 'now',
  })

  it('owner saves progress', async () => {
    await assertSucceeds(setDoc(doc(ctx('alice'), 'saves', 'alice'), save(2000)))
    await assertSucceeds(updateDoc(doc(ctx('alice'), 'saves', 'alice'), { intermissionEnabled: true }))
    await assertSucceeds(setDoc(doc(ctx('eve'), 'saves', 'eve'), save(0, 0)))
  })

  it('total honey can never go down (protects against empty-state overwrite)', async () => {
    await assertFails(setDoc(doc(ctx('alice'), 'saves', 'alice'), save(0, 0)))
  })

  it('reset progress = delete then fresh save', async () => {
    await assertSucceeds(deleteDoc(doc(ctx('alice'), 'saves', 'alice')))
    await assertSucceeds(setDoc(doc(ctx('alice'), 'saves', 'alice'), save(0, 0)))
  })

  it('rejects junk values', async () => {
    await assertFails(setDoc(doc(ctx('alice'), 'saves', 'alice'), save(Infinity)))
    await assertFails(setDoc(doc(ctx('alice'), 'saves', 'alice'), save('lots')))
    await assertFails(setDoc(doc(ctx('alice'), 'saves', 'alice'), save(5000, -1)))
  })

  it('cannot write someone else\'s save, banned players cannot save', async () => {
    await assertFails(setDoc(doc(ctx('eve'), 'saves', 'alice'), save(1e30)))
    await assertFails(setDoc(doc(ctx('banned'), 'saves', 'banned'), save(5000)))
  })

  it('leaderboard read works', async () => {
    await assertSucceeds(getDocs(collection(ctx('eve'), 'saves')))
  })

  it('auto-save with mergeFields keeps the gifts friends sent', async () => {
    await seed((db) => setDoc(doc(db, 'saves', 'alice'), { honey: 10, totalHoney: 1000, pendingGifts: [{ fromUid: 'bob' }] }))
    const db = ctx('alice')
    await assertSucceeds(setDoc(doc(db, 'saves', 'alice'), { honey: 20, totalHoney: 1010, lastSaved: 'now' }, { mergeFields: ['honey', 'totalHoney', 'lastSaved'] }))
    const snap = await getDoc(doc(db, 'saves', 'alice'))
    if (snap.data().pendingGifts.length !== 1) throw new Error('gift lost')
  })

  it('owner can remove a claimed gift', async () => {
    const gift = { fromUid: 'bob', fromName: 'Bob', type: 'nectar', amount: 0, sentAt: 'now' }
    await seed((db) => setDoc(doc(db, 'saves', 'alice'), { honey: 10, totalHoney: 1000, pendingGifts: [gift] }))
    await assertSucceeds(updateDoc(doc(ctx('alice'), 'saves', 'alice'), { pendingGifts: arrayRemove(gift) }))
  })

  it('friends can send one gift, non-friends cannot', async () => {
    const gift = (from) => ({ fromUid: from, fromName: 'x', type: 'nectar', amount: 0, sentAt: 'now' })
    await assertSucceeds(updateDoc(doc(ctx('bob'), 'saves', 'alice'), { pendingGifts: [gift('bob')] }))
    await assertFails(updateDoc(doc(ctx('eve'), 'saves', 'alice'), { pendingGifts: [gift('eve')] }))
    await assertFails(updateDoc(doc(ctx('bob'), 'saves', 'alice'), { pendingGifts: [{ ...gift('bob'), amount: 1e30 }] }))
    await assertFails(updateDoc(doc(ctx('bob'), 'saves', 'alice'), { pendingGifts: [gift('bob')], totalHoney: 0 }))
  })
})

describe('raids', () => {
  const room = {
    hostUid: 'alice', hostName: 'Alice', bossIndex: 0, bossName: 'B', bossHp: 1000, maxHp: 1000,
    rewardJelly: 1, rewardHoney: 1, status: 'lobby', speedUpCount: 0, claimedBy: {}, cooldownUntil: null,
    players: { alice: { displayName: 'Alice', damage: 0, isReady: true, isHost: true } },
  }
  const player = (name) => ({ displayName: name, damage: 0, isReady: false, isHost: false })

  it('full raid flow', async () => {
    await assertSucceeds(setDoc(doc(ctx('alice'), 'raids', 'room_alice'), room))
    await assertSucceeds(updateDoc(doc(ctx('bob'), 'raids', 'room_alice'), { 'players.bob': player('Bob') }))
    await assertSucceeds(updateDoc(doc(ctx('bob'), 'raids', 'room_alice'), { 'players.bob.isReady': true }))
    await assertSucceeds(updateDoc(doc(ctx('alice'), 'raids', 'room_alice'), { status: 'fighting' }))
    await assertSucceeds(updateDoc(doc(ctx('bob'), 'raids', 'room_alice'), {
      bossHp: 400, status: 'fighting', 'players.bob.damage': increment(600),
    }))
    await assertSucceeds(updateDoc(doc(ctx('bob'), 'raids', 'room_alice'), {
      bossHp: 0, status: 'cooldown', cooldownUntil: 'later', 'players.bob.damage': increment(400),
    }))
    await assertSucceeds(updateDoc(doc(ctx('bob'), 'raids', 'room_alice'), { 'claimedBy.bob': true }))
    await assertSucceeds(updateDoc(doc(ctx('bob'), 'raids', 'room_alice'), { cooldownUntil: 'sooner', speedUpCount: increment(1) }))
    // leave
    const snap = await getDoc(doc(ctx('bob'), 'raids', 'room_alice'))
    const remaining = { ...snap.data().players }
    delete remaining.bob
    await assertSucceeds(updateDoc(doc(ctx('bob'), 'raids', 'room_alice'), { players: remaining }))
    await assertSucceeds(deleteDoc(doc(ctx('alice'), 'raids', 'room_alice')))
  })

  it('players cannot hijack a room', async () => {
    await seed((db) => setDoc(doc(db, 'raids', 'room_alice'), { ...room, players: { ...room.players, bob: player('Bob') } }))
    await assertFails(updateDoc(doc(ctx('bob'), 'raids', 'room_alice'), { hostUid: 'bob' }))
    await assertFails(updateDoc(doc(ctx('bob'), 'raids', 'room_alice'), { 'players.alice.isReady': false }))
    await assertFails(updateDoc(doc(ctx('bob'), 'raids', 'room_alice'), { 'claimedBy.alice': true }))
    await assertFails(updateDoc(doc(ctx('bob'), 'raids', 'room_alice'), { bossHp: 999999 }))
    await assertFails(deleteDoc(doc(ctx('bob'), 'raids', 'room_alice')))
    await assertFails(setDoc(doc(ctx('eve'), 'raids', 'room_fake'), { ...room, hostUid: 'alice' }))
  })
})

describe('misc collections', () => {
  it('key requests: anyone can ask, only admin reads', async () => {
    await assertSucceeds(addDoc(collection(env.unauthenticatedContext().firestore(), 'keyRequests'), { email: 'a@b.c', status: 'pending', createdAt: 'now' }))
    await assertFails(getDocs(collection(ctx('alice'), 'keyRequests')))
    await assertSucceeds(getDocs(query(collection(ctx('boss'), 'keyRequests'), where('status', '==', 'pending'))))
  })

  it('feedbacks: own name only, admin reads', async () => {
    await assertSucceeds(addDoc(collection(ctx('alice'), 'feedbacks'), { userId: 'alice', userName: 'A', type: 'bug', content: 'hi', status: 'pending', createdAt: 'now' }))
    await assertFails(addDoc(collection(ctx('alice'), 'feedbacks'), { userId: 'bob', userName: 'B', type: 'bug', content: 'hi', status: 'pending', createdAt: 'now' }))
    await assertFails(getDocs(collection(ctx('alice'), 'feedbacks')))
  })

  it('server events: everyone reads, only admin writes', async () => {
    await assertSucceeds(getDoc(doc(ctx('alice'), 'serverEvents', 'intermission')))
    await assertFails(setDoc(doc(ctx('alice'), 'serverEvents', 'intermission'), { triggeredAt: 1 }))
    await assertSucceeds(setDoc(doc(ctx('boss'), 'serverEvents', 'intermission'), { triggeredAt: 1 }))
  })

  it('unknown collections are denied', async () => {
    await assertFails(setDoc(doc(ctx('alice'), 'whatever', 'x'), { a: 1 }))
  })
})
