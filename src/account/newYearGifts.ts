/**
 * «Новогодние подарки» (owner, 26.11.2026, 27.11.2026 and 30.11.2026; server/src/routes/newYearGifts.ts, src/shared/newYearGifts.ts):
 * the LEDX and the bitcoin on the app's New Year tree give a day each, the dry ration under it two, once per account. On
 * «granted» the standard popup «Вам зачислено N дней» comes at once (the inbox is asked again; the server writes it, the tree
 * shows none of its own), and so does the new end of the subscription (the status and the entitlement are asked again).
 *
 * The server alone grants and keeps what was taken (owner, 30.11.2026: «один раз нажали на биткоин, он пропал уже навсегда…
 * чтобы через настройки нельзя было, чтобы оно снова появилось»). Here a gift the server answered as taken — granted, the
 * owner's test, or «already» by this account or by another one on this device — is gone for this account for good: kept in
 * memory and in this device's storage per account, so neither an offline restart nor a change of settings brings it back. A
 * claim is sent once per click, never again by itself, and never for a gift known as taken: the server counts every refused
 * claim, and past two the owner gets «Попытка обмана». Nothing here throws into the UI.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { isNewYearGift, NEW_YEAR_GIFTS_PATH, type NewYearGift } from '../shared/newYearGifts'
import { reloadInbox } from '../notices/noticeInbox'
import { accountIdentity, cleanIpcError, refreshServerStatus, useServerStatus } from '../sync/serverSync'
import { serviceClient } from './nicknameBinding'

export type { NewYearGift } from '../shared/newYearGifts'
export { NEW_YEAR_GIFTS, newYearGiftWindow } from '../shared/newYearGifts'

export type NewYearGiftResult =
  /** `test`: the owner's claim, taken once without days (the popup comes that once); `lifetime`: taken with 0 days, no popup. */
  | { status: 'granted'; days: number; paidUntil?: string; test?: true; lifetime?: true }
  /** Taken by this account, or (`device`) by another account on this device: gone from this account's tree for good. */
  | { status: 'already'; device?: true }
  /** Opens at `from` (ISO). */
  | { status: 'not-yet'; from: string }
  | { status: 'over' }
  | { status: 'signed-out' }
  /** Offline, an older server or app, this device to be signed in again. */
  | { status: 'failed' }

/** The claims on their way, per account and gift: a second click while one goes waits for its answer, nothing is sent twice. */
const claiming = new Map<string, Promise<NewYearGiftResult>>()

/** Takes the gift for the signed-in account (POST /v1/me/new-year-gifts/:gift). */
export function claimNewYearGift(gift: NewYearGift): Promise<NewYearGiftResult> {
  const account = accountIdentity()
  const key = `${account ?? ''}\n${gift}`
  const running = claiming.get(key)
  if (running) return running
  const claim = send(gift, account).finally(() => { claiming.delete(key) })
  claiming.set(key, claim)
  return claim
}

async function send(gift: NewYearGift, account: string | null): Promise<NewYearGiftResult> {
  const request = serviceClient()
  if (!request) return { status: 'signed-out' }
  // Known as taken: the server would refuse it, and count the refusal.
  if (account && takenBy(account).has(gift)) return { status: 'already' }
  let raw: unknown
  try {
    raw = await request('POST', `${NEW_YEAR_GIFTS_PATH}/${gift}`)
  } catch (error) {
    if (!/Сессия истекла/i.test(cleanIpcError(error))) return { status: 'failed' }
    void refreshServerStatus()
    return { status: 'signed-out' }
  }
  if (raw === null) return { status: 'signed-out' }
  const result = parseClaim(raw)
  if (account && (result.status === 'granted' || result.status === 'already')) noteTaken(account, gift)
  if (result.status === 'granted' && !result.lifetime) {
    void reloadInbox()
    void refreshServerStatus()
  }
  return result
}

/** The server's answer, shape-checked (the server is trusted, the network is not). */
function parseClaim(raw: unknown): NewYearGiftResult {
  const answer = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const date = (value: unknown) => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined)
  if (answer.status === 'granted' && typeof answer.days === 'number' && Number.isInteger(answer.days) && answer.days >= 0) {
    const paidUntil = date(answer.paidUntil)
    return { status: 'granted', days: answer.days, ...(paidUntil ? { paidUntil } : {}), ...(answer.test === true ? { test: true as const } : {}), ...(answer.lifetime === true ? { lifetime: true as const } : {}) }
  }
  if (answer.status === 'already') return { status: 'already', ...(answer.device === true ? { device: true as const } : {}) }
  const from = date(answer.from)
  if (answer.status === 'not-yet' && from) return { status: 'not-yet', from }
  if (answer.status === 'over') return { status: 'over' }
  return { status: 'failed' }
}

// ------------------------------------------------------------------------------------------------------------
// What this account took (on this device: what it can no longer take here)
// ------------------------------------------------------------------------------------------------------------

/** This device's copy, per account (the account identity: the server and the e-mail or phone). */
const STORAGE_KEY = 'raidos-new-year-gifts:'

function stored(account: string): NewYearGift[] {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY + account) ?? '[]') as unknown
    return Array.isArray(value) ? value.filter(isNewYearGift) : []
  } catch {
    return []
  }
}

function store(account: string, gifts: ReadonlySet<NewYearGift>) {
  try { localStorage.setItem(STORAGE_KEY + account, JSON.stringify([...gifts])) } catch { /* storage unavailable: memory still keeps it */ }
}

interface Taken { account: string; gifts: ReadonlySet<NewYearGift> }
let taken: Taken | null = null
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
const publish = (next: Taken | null) => { taken = next; for (const listener of listeners) listener() }

/** What the account took as far as this app knows: memory, then this device's copy. */
function takenBy(account: string): ReadonlySet<NewYearGift> {
  return taken?.account === account ? taken.gifts : new Set(stored(account))
}

/** Adds gifts to the account's taken ones (never removes: a taken gift does not come back) and keeps them on this device. */
function addTaken(account: string, gifts: Iterable<NewYearGift>) {
  const next = new Set([...takenBy(account), ...stored(account), ...gifts])
  store(account, next)
  if (accountIdentity() === account) publish({ account, gifts: next })
}

function noteTaken(account: string, gift: NewYearGift) {
  addTaken(account, [gift])
}

/** The gifts the signed-in account took on the server (GET /v1/me/new-year-gifts); null while that is not known. */
export async function loadNewYearGifts(): Promise<NewYearGift[] | null> {
  const request = serviceClient()
  const account = accountIdentity()
  if (!request || !account) return null
  try {
    const raw = await request('GET', NEW_YEAR_GIFTS_PATH) as { gifts?: unknown } | null
    if (!raw || !Array.isArray(raw.gifts)) return null
    const gifts = raw.gifts.map((entry: unknown) => (entry && typeof entry === 'object' ? (entry as { gift?: unknown }).gift : undefined)).filter(isNewYearGift)
    addTaken(account, gifts)
    return gifts
  } catch {
    return null
  }
}

/**
 * The gifts the signed-in account can no longer take here: this device's copy at once, then what the server says and what
 * claims answer. null while signed out.
 */
export function useNewYearGiftsTaken(): ReadonlySet<NewYearGift> | null {
  const status = useServerStatus()
  const account = accountIdentity(status)
  useEffect(() => {
    if (!account) return
    if (taken?.account !== account) publish({ account, gifts: new Set(stored(account)) })
    void loadNewYearGifts()
  }, [account])
  const snapshot = useSyncExternalStore(subscribe, () => taken, () => taken)
  return account && snapshot?.account === account ? snapshot.gifts : null
}

/** Tests: forget what was taken (this device's copies are the test's localStorage). */
export function resetNewYearGifts() {
  claiming.clear()
  publish(null)
}
