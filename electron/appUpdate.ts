import { createHash } from 'node:crypto'
import { closeSync, createWriteStream, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pauseOneSecond, runHiddenScript } from './hiddenScript.js'
import { pipeline } from 'node:stream/promises'
import { app, shell } from 'electron'
import { buildDefaultServerUrl, isOwnerBuild } from './buildEdition.js'
import { runningBuild } from './localServer.js'
import { apiBaseUrl, loadServerUrl, ownerExeLink, ownerExeManifest } from './serviceGateway.js'
import { verifiedUpdateManifest } from './updateManifest.js'
import { fetchSetupManifest, installedExe, openSetupForPortable, prepareSetupDownloadFolder, runSetupWhenClosed, SETUP_FILE_PATH, setupDownloadFile, updatableExe } from './appInstall.js'
import type { DeltaInfo } from './appDelta.js'
import { activateDeltaUpdate, classifyStagedUpdate, failureKind, fetchDeltaInfo, liveRendererIndex, markStagedBuildBad, relaunchWhenClosed, stagedBuildBad, stageDeltaUpdate, tellUpdateProblem } from './deltaUpdate.js'

/**
 * «Автообновление» (owner, 17.10.2026: «обновление приложения в фоновом режиме… не закрывая приложение… главное, чтобы
 * не было проблем с работоспособностью»): at startup it installs at once as before (restart within seconds of the
 * launch); while the app is open a newer release is downloaded and checked in the background and
 *  - a build that changes only the page (electron/appDelta.ts classifyStagedBuild) is loaded into the open window when
 *    it is not in use — the main process and preload stay, settings and progress (localStorage / IndexedDB of file://)
 *    stay — and starts in full next time; a page that fails to load goes back to the old one and is never tried again;
 *  - anything else waits for the next start (a staged build is started by electron/boot.ts, the whole exe by the
 *    startup installation). The open app never restarts by itself and nothing is installed on close.
 * Never in a raid: the raid gate is asked before the download and again before the page is switched. With «Автообновление»
 * the download goes on while the game runs, out of a raid (owner, 11.11.2026: «У кого стоит автообновление, файлы должны
 * скачаться и сами установиться без каких-либо нажатий… скачивай при открытой игре» — told that a player had stutters in
 * the menu for about 2 minutes, 03.11.2026, while a partial update rebuilt the ~200 MB archive). Without it nothing is
 * downloaded or built in the background while the game runs: it waits for the game to close or for the next start;
 * «Установить обновление» pressed by the player still downloads at once.
 *
 * Without «Автообновление» (owner, 29.10.2026: «приложение должно автоматически начать скачиваться при выходе обновления,
 * но устанавливается по нажатию… «Установить обновление»»): a new release is still downloaded and checked in the
 * background, but nothing is switched — neither into the window nor for the next start; «Установить обновление» in the
 * top bar installs what was downloaded (installUpdate reuses it) and restarts.
 */
export type UpdateState = 'idle' | 'available' | 'downloading' | 'installing' | 'error'
/**
 * ready: verified download retained when a raid blocked installation. ownerExe: the owner's copy, a release only a whole
 * owner exe brings, and no signed manifest of that exe on the server — the fallback: «Скачать новую версию» opens the
 * admin panel. With a signed manifest the owner's copy installs that exe here instead (a normal «Обновить приложение»).
 */
/**
 * nextStart: downloaded in the background and starts with the next launch («Обновление скачано — применится при следующем
 * запуске»). liveVersion: the open window was switched to this version without a restart (the page shows it once).
 * While downloading (owner, 03.11.2026: «обновление загружается очень медленно… ты до сих пор не обновляешь приложение
 * кусочками»): received of size bytes, speed in bytes per second over the last seconds; parts: only the release's changed
 * files come (electron/appDelta.ts), whole: the size of the whole exe they spare.
 */
/**
 * heldByGame: a release the background does not download while the game runs (owner, 03.11.2026: «пусть появится кнопка
 * загрузить обновление и после скачивания вылезет кнопка обновить да или нет»): the top bar offers «Загрузить обновление».
 * askInstall: that click's download is ready: «Обновить сейчас?» — «Да» installs and restarts, «Нет» leaves it for later.
 */
export interface UpdateStatus { state: UpdateState; version?: string; commit?: string; progress?: number; error?: string; ready?: boolean; phase?: 'verifying'; background?: boolean; notify?: boolean; blockedByRaid?: boolean; ownerExe?: boolean; nextStart?: boolean; liveVersion?: string; received?: number; size?: number; speed?: number; parts?: boolean; whole?: number; heldByGame?: boolean; askInstall?: boolean }
// Preserve the existing persisted keys: autoCheck controls notifications, autoInstall «Автообновление» (startup and background).
export interface UpdateSettings { autoCheck: boolean; autoInstall: boolean }
/**
 * Result of a check by hand: what the settings line says. unsigned: the server's build has no valid signature (not
 * offered). owner-exe: the owner's copy, a release that cannot come in parts and no signed owner exe on the server —
 * the owner downloads the whole owner exe in the admin panel.
 */
export type UpdateCheckOutcome = 'available' | 'latest' | 'offline' | 'unsigned' | 'no-server' | 'not-portable' | 'disabled' | 'busy' | 'owner-exe'
export interface UpdateCheckResult { outcome: UpdateCheckOutcome; status: UpdateStatus; current: string; checkedAt: string }

/**
 * delta: the release in parts (electron/deltaUpdate.ts) instead of a whole exe. deltaOnly: the owner's copy, whose
 * edition has no whole exe on the site (it hands out the players' one); a player's copy falls back to the whole exe.
 * owner: the owner's copy and a release with another Electron or other files outside the archive — parts cannot bring
 * it, so the whole owner exe comes from the owner-only route (server/src/routes/serverDownload.ts); version, build,
 * size and SHA-256 are those of its own signed manifest (edition 'owner'), downloaded, checked and swapped in exactly
 * like the players' exe. ownerExe: the same release while the server has no such signed manifest — the owner
 * downloads it in the admin panel («Серверная версия») as before. setup: a copy installed by RaidOSSetup.exe and a release
 * parts cannot bring: the installer itself (electron/appInstall.ts), its own signed manifest's size and SHA-256.
 */
interface Remote { version: string; build: number; commit: string; size: number; sha256: string; delta?: DeltaInfo; deltaOnly?: boolean; ownerExe?: boolean; owner?: boolean; setup?: boolean }

const CHECK_DELAY_MS = 3_000
const CHECK_EVERY_MS = 5 * 60_000
/** A staged page waits until the window is not in use; asked this often. */
const LIVE_CHECK_EVERY_MS = 15_000
/** ...and for this long in a row (a quick alt-tab to the game is not «not in use»). */
const LIVE_IDLE_GRACE_MS = 60_000
/**
 * «Автообновление» on by default for everyone (owner, 05.12.2026: «сделай что бы по умолчанию автообновление было включено у
 * всех»): a new copy starts with it on, and a saved choice from before that day is switched on once. The file then carries
 * AUTO_INSTALL_ON_FOR_ALL, and a player's later «off» is kept.
 */
const DEFAULT_SETTINGS: UpdateSettings = { autoCheck: true, autoInstall: true }
const AUTO_INSTALL_ON_FOR_ALL = 1

let status: UpdateStatus = { state: 'idle' }
let remote: Remote | null = null
let source = ''
let notify: (status: UpdateStatus) => void = () => {}
let timer: NodeJS.Timeout | null = null
let firstCheck: NodeJS.Timeout | null = null
/** startUpdateChecks was called: a normal (not server, not test) copy of the app. */
let enabled = false
let inRaid: () => boolean | Promise<boolean> = () => false
/** Whether Escape from Tarkov runs now (main.ts: its process): background downloads wait while it does. */
let gameRunning: () => boolean | Promise<boolean> = () => false
let settings: UpdateSettings | null = null
/** A verified file retained for a later manual retry, never installed on close. */
let downloaded: { file: string; build: number; size: number; sha256: string } | null = null
let swapStarted = false
let startupConsumed = false
let checking: Promise<UpdateCheckOutcome> | null = null
/**
 * A release whose parts failed in this session, and when: a portable player's copy takes its whole exe from then on; an
 * installed copy tries the parts again DELTA_RETRY_MS later and never takes the whole exe or the installer for it (owner,
 * 25.11.2026: «нужно что бы приложение установилось один раз после этого не нужно предлагать установить заного, только
 * частичное обновление внутри приложения»).
 */
let deltaFailedBuild: number | null = null
let deltaFailedAt = 0
const DELTA_RETRY_MS = 30 * 60_000

/** The releases whose installer this installed copy has run (the last few), so that it runs each one once at most. */
const INSTALLER_RUNS_FILE = 'installer-runs.json'

function installerRuns(): number[] {
  try {
    const saved = JSON.parse(readFileSync(join(app.getPath('userData'), INSTALLER_RUNS_FILE), 'utf8')) as { builds?: unknown }
    return Array.isArray(saved.builds) ? saved.builds.filter((build): build is number => Number.isSafeInteger(build)) : []
  } catch {
    return []
  }
}

function noteInstallerRun(build: number) {
  try {
    writeFileSync(join(app.getPath('userData'), INSTALLER_RUNS_FILE), JSON.stringify({ builds: [...installerRuns().filter((seen) => seen !== build), build].slice(-5) }))
  } catch { /* the folder is not writable: the installer may run again for this release, as before */ }
}

/** Whether a release's parts may be tried now: not after they failed, but for an installed copy again after a while. */
function partsAllowed(build: number, installed: boolean) {
  return deltaFailedBuild !== build || (installed && Date.now() - deltaFailedAt >= DELTA_RETRY_MS)
}
/** The build whose page the window shows after a live update (the main process still runs its own build-info.json). */
let live: { build: number; version: string; commit: string } | null = null
/** A staged page-only release waiting for the window to be unused. */
let pendingLive: { target: Remote; delta: DeltaInfo } | null = null
/** A release downloaded in the background for the next start (a staged build, or the whole exe next to this one). */
let nextStartBuild: number | null = null
let background: Promise<void> | null = null
/** A background download of this release failed: the next launch tries again (or «Обновить» now). */
let backgroundFailedBuild: number | null = null
let liveTimer: NodeJS.Timeout | null = null
let idleSince = 0
let applying = false
/**
 * main.ts: load a verified staged page into the window. true: it works; false: it failed and the old page is back;
 * null: not tried (no window, or the file is not one the IPC guard may trust) — the build then waits for the next start.
 */
let applyLive: ((indexFile: string) => Promise<boolean | null>) | null = null
/** main.ts: the window is not in use (minimized, hidden, not focused, or no input for a while). */
let windowIdle: () => boolean = () => false

function set(next: UpdateStatus) {
  status = { ...next, notify: updateSettings().autoCheck, ...(live ? { liveVersion: live.version } : {}) }
  notify(status)
}

/** Bytes per second over the last `windowMs` of a download, from its running byte count (0 for the first half second). */
export function speedMeter(windowMs = 4_000, now: () => number = Date.now) {
  const samples: Array<{ at: number; bytes: number }> = []
  return (bytes: number) => {
    const at = now()
    samples.push({ at, bytes })
    while (samples.length > 1 && at - samples[0].at > windowMs) samples.shift()
    const first = samples[0]
    return at - first.at >= 500 ? Math.max(0, Math.round((bytes - first.bytes) * 1000 / (at - first.at))) : 0
  }
}

/** The status of a running download: its percent, bytes and speed, sent on a new percent or at most every 250 ms. */
function downloadReporter(base: Omit<UpdateStatus, 'state'>) {
  const speed = speedMeter()
  let lastShown = -1, shownAt = 0
  return (done: number, total: number) => {
    const progress = total ? Math.min(99, Math.floor(done / total * 100)) : 99
    const perSecond = speed(done)
    const at = Date.now()
    if (progress === lastShown && at - shownAt < 250) return
    lastShown = progress
    shownAt = at
    set({ state: 'downloading', ...base, progress, received: done, size: total, speed: perSecond })
  }
}

/** The version the window shows (app:version): after a live update that of the page, not of the main process. */
export async function rendererVersion() {
  return live?.version ?? (await runningBuild()).version
}

export function updateStatus() {
  return status
}

/**
 * Where updates come from, or '' when there is nothing to update from. A player's copy (client build): only the server
 * built into it (build-info defaultServerUrl, HTTPS), never the address typed in the app, so another server cannot
 * offer it an exe. The owner's copy: the other computer's site (the public server address) as before; it never takes
 * the players' build anyway (see probe).
 */
async function updateSource() {
  if (!isOwnerBuild()) {
    const builtIn = buildDefaultServerUrl()
    return builtIn.startsWith('https://') ? builtIn : ''
  }
  await loadServerUrl()
  let base: URL
  try { base = new URL(apiBaseUrl()) } catch { return '' }
  if (['127.0.0.1', 'localhost'].includes(base.hostname)) return '' // this PC's own server runs this very exe
  return base.origin
}

async function probe(): Promise<UpdateCheckOutcome> {
  if (checking) return checking
  checking = probeOnce()
  try { return await checking } finally { checking = null }
}

async function probeOnce(): Promise<UpdateCheckOutcome> {
  const exe = updatableExe()
  if (status.state === 'downloading' || status.state === 'installing') return 'busy'
  if (!exe) return 'not-portable'
  const local = await runningBuild()
  const base = await updateSource()
  if (!base) return 'no-server'
  if (!local.build) return 'not-portable'
  // After a live update the page is already that build: it is not offered again.
  const localBuild = Math.max(local.build, live?.build ?? 0)
  try {
    const response = await fetch(`${base}/download/version.json?ts=${Date.now()}`, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' }, cache: 'no-store' })
    if (!response.ok) return 'offline'
    // Only the copy whose signature verified is used from here on (its size and SHA-256 check the download).
    const signed = verifiedUpdateManifest(await response.json())
    if (!signed) return 'unsigned'
    // The site hands out the players' (client) exe: the owner's own app never replaces itself with it, but takes the
    // same release in parts and turns it into an owner build (electron/appDelta.ts).
    const ownerDelta = local.edition === 'owner' && signed.edition === 'client'
    if (signed.edition !== local.edition && !ownerDelta) return 'latest'
    if (signed.build <= localBuild) { remote = null; if (status.state === 'available') set({ state: 'idle' }); return 'latest' }
    // A player's copy takes the release in parts too (owner, 11.10.2026), but only when the release signed its partial
    // update with the update key; otherwise, and after a failed attempt, the whole exe as before.
    let wholeExe = false
    const installed = !ownerDelta && Boolean(installedExe())
    const delta = ownerDelta || partsAllowed(signed.build, installed) ? await fetchDeltaInfo(base, signed, { signed: !ownerDelta, onWholeExe: () => { wholeExe = true } }) : null
    // The owner's copy: no parts published (yet) — nothing to offer; parts that cannot bring this release — say so.
    if (ownerDelta && !delta && !wholeExe) return 'latest'
    // Parts cannot bring it: the whole owner exe when the server has its signed manifest (installed here like the
    // players' exe), otherwise the admin panel as before.
    const ownerWhole = ownerDelta && !delta ? await signedOwnerExe(localBuild) : null
    const ownerExe = ownerDelta && !delta && !ownerWhole
    // An installed copy (owner, 25.11.2026: «установилось один раз … только частичное обновление внутри приложения»): no
    // parts yet, parts that failed a moment ago or wait — it waits for them, it never reinstalls for that. The installer
    // only for a release parts cannot bring at all (another Electron, another native module: wholeExe), the installer of
    // that very release, and once: a copy still older after running it tells the site and waits, it does not loop.
    if (installed && !delta && !wholeExe) return 'latest'
    if (installed && !delta && installerRuns().includes(signed.build)) { tellUpdateProblem(base, signed.build, 'stuck', 'installer ran, still older'); return 'latest' }
    const setup = installed && !delta ? await fetchSetupManifest(base) : null
    if (installed && !delta && setup?.build !== signed.build) return 'latest'
    const next: Remote = ownerWhole
      ? { version: ownerWhole.version, build: ownerWhole.build, commit: ownerWhole.commit, size: ownerWhole.size, sha256: ownerWhole.sha256, owner: true }
      : setup
      ? { version: setup.version, build: setup.build, commit: setup.commit, size: setup.size, sha256: setup.sha256, setup: true }
      : { version: signed.version, build: signed.build, commit: signed.commit, size: signed.size, sha256: signed.sha256, ...(delta ? { delta, deltaOnly: ownerDelta } : {}), ...(ownerExe ? { ownerExe } : {}) }
    const known = remote?.build === next.build && status.state === 'available' && Boolean(status.ownerExe) === ownerExe
    remote = next
    source = base
    if (!known) set({ state: 'available', version: next.version, commit: next.commit, ...(ownerExe ? { ownerExe } : { ready: downloaded?.build === next.build || staged === next.build, ...(nextStartBuild === next.build && updateSettings().autoInstall ? { nextStart: true } : {}) }) })
    return ownerExe ? 'owner-exe' : 'available'
  } catch { return 'offline' } // server offline: try again later
}

/**
 * The owner's copy only: the whole owner exe's manifest from the owner-only route, when its signature verifies with the
 * update key built into the app, it is an owner build and newer than the running one; else null (the admin-panel
 * fallback). A player's copy never gets here and never asks that route.
 */
async function signedOwnerExe(localBuild: number) {
  if (!isOwnerBuild()) return null
  try {
    const manifest = verifiedUpdateManifest(await ownerExeManifest())
    return manifest?.edition === 'owner' && manifest.build > localBuild ? manifest : null
  } catch {
    return null
  }
}

export async function checkForUpdate() {
  await probe()
  return status
}

/** Settings → «Проверить обновление приложения». */
export async function checkForUpdateNow(): Promise<UpdateCheckResult> {
  const outcome = enabled ? await probe() : 'disabled'
  return { outcome, status, current: await rendererVersion(), checkedAt: new Date().toISOString() }
}

function settingsFile() {
  return join(app.getPath('userData'), 'update-settings.json')
}

export function updateSettings(): UpdateSettings {
  if (settings) return settings
  try {
    const saved = JSON.parse(readFileSync(settingsFile(), 'utf8')) as Partial<UpdateSettings> & { autoInstallOn?: number }
    const chosenSince = saved.autoInstallOn === AUTO_INSTALL_ON_FOR_ALL
    settings = { autoCheck: saved.autoCheck !== false, autoInstall: chosenSince ? saved.autoInstall !== false : true }
  } catch { settings = { ...DEFAULT_SETTINGS } }
  return settings
}

export function setUpdateSettings(patch: unknown): UpdateSettings {
  const input = patch && typeof patch === 'object' ? patch as Record<string, unknown> : {}
  const next = { ...updateSettings() }
  if (typeof input.autoCheck === 'boolean') next.autoCheck = input.autoCheck
  if (typeof input.autoInstall === 'boolean') next.autoInstall = input.autoInstall
  settings = next
  try {
    mkdirSync(dirname(settingsFile()), { recursive: true })
    writeFileSync(settingsFile(), JSON.stringify({ ...next, autoInstallOn: AUTO_INSTALL_ON_FOR_ALL }))
  } catch { /* kept for this session */ }
  schedule()
  set(status)
  return next
}

async function automaticCheck(startup: boolean) {
  if (startup && startupConsumed) return
  if (startup) startupConsumed = true
  const preferences = updateSettings()
  if (!preferences.autoCheck && !preferences.autoInstall) return
  // A launch inside a raid never installs (and restarts) when that raid ends: later checks download in the background.
  const startupSafe = startup && !(await raidBlocksInstall())
  const outcome = await probe()
  if (outcome !== 'available') return
  const auto = updateSettings().autoInstall
  if (startupSafe && auto) await installUpdate()
  else if (!startup || !auto) await backgroundUpdate()
}

/**
 * «Автообновление» while the app is open: downloads and checks the release without restarting. Parts that change only
 * the page wait for the window to be unused (tryLiveUpdate); other parts are switched on for the next start; the whole
 * exe stays next to this one for the next start's installation. Not in a raid, not twice, not a build marked bad.
 */
function backgroundUpdate() {
  background ??= backgroundOnce().finally(() => { background = null })
  return background
}

/** `byClick`: «Загрузить обновление» — the player's choice, so neither the game nor a raid holds it back. */
async function backgroundOnce(byClick = false) {
  const target = remote
  const exe = updatableExe()
  if (!exe || !target || target.ownerExe || swapStarted || status.state === 'downloading' || status.state === 'installing') return
  const base = { version: target.version, commit: target.commit }
  // Already downloaded (in the background or by an earlier click): the click only asks «Обновить сейчас?».
  if (byClick && (nextStartBuild === target.build || pendingLive?.target.build === target.build)) { set({ state: 'available', ...base, ready: true, askInstall: true }); return }
  if (!byClick && (backgroundFailedBuild === target.build || nextStartBuild === target.build || pendingLive?.target.build === target.build)) return
  const installed = Boolean(installedExe()) && !target.deltaOnly
  const parts = target.delta && partsAllowed(target.build, installed) ? target.delta : null
  // An installed copy never takes the players' portable exe: without parts now it waits for them (or for its installer).
  if (!parts && installed && !target.setup) return
  // A build whose page failed in the window or whose start failed: only «Обновить» by hand puts it in again.
  if (parts && stagedBuildBad(parts.build)) return
  if (!byClick && await raidBlocksInstall()) return
  // Without «Автообновление», not while the game runs: the download and the archive's rebuild would take the PC from it
  // (see the top); the top bar offers it by hand instead. With it, the raid gate above is the only one.
  if (!byClick && !updateSettings().autoInstall && await gameBlocksBackground()) { if (status.state === 'available' && !status.heldByGame) set({ ...status, heldByGame: true }); return }
  // The whole exe of a fresh release: not by every copy in the same minutes (wholeDownloadAt); a later check takes it.
  const kept = parts ? null : downloaded?.build === target.build && existsSync(downloaded.file) ? downloaded.file : keptDownload(target)
  if (!parts && !kept && !byClick && Date.now() < wholeDownloadAt(target.build)) return
  const quiet = { background: true }
  set({ state: 'downloading', ...base, progress: 0, ...quiet })
  try {
    if (parts) {
      const delta = parts
      try {
        await stageInBackground(target, delta)
      } catch (error) {
        if (target.deltaOnly) throw error
        // A portable player's copy: the whole exe on the next check, as for «Обновить» (installUpdate). An installed one:
        // the parts again later, never the portable exe.
        console.warn(`Raid OS: partial update failed in the background (${failure(error)})`)
        deltaFailedBuild = target.build
        deltaFailedAt = Date.now()
        tellUpdateProblem(source, target.build, 'deltafail', failureKind(error))
        if (remote?.build === target.build && !installed) remote = { ...remote, delta: undefined, deltaOnly: undefined }
        // By the click: the next click takes the whole release.
        set({ state: 'available', ...base, ...(byClick ? { heldByGame: true } : {}) })
        return
      }
      // A newer release replaces one that still waits for the window (its staged files go with the next activation).
      pendingLive = null
      stopLiveWatch()
      if (applyLive && classifyStagedUpdate(delta) === 'renderer') {
        pendingLive = { target, delta }
        set({ state: 'available', ...base, ready: true, ...(byClick ? { askInstall: true } : {}) })
        watchForLiveUpdate()
        return
      }
      // Switched on for the next start only with «Автообновление»; otherwise it waits for «Установить обновление».
      if (updateSettings().autoInstall) activate(delta)
    } else {
      const file = kept ?? await download(target, quiet)
      downloaded = { file, build: target.build, size: target.size, sha256: target.sha256 }
    }
    nextStartBuild = target.build
    set({ state: 'available', ...base, ready: true, ...(updateSettings().autoInstall ? { nextStart: true } : {}), ...(byClick ? { askInstall: true } : {}) })
  } catch (error) {
    console.warn(`Raid OS: background update failed (${failure(error)})`)
    // The click's download says what went wrong; one the player did not start is offered by hand and tried again later.
    if (byClick) { set({ state: 'error', ...base, error: failure(error) }); return }
    backgroundFailedBuild = target.build
    set({ state: 'available', ...base })
  }
}

/**
 * «Загрузить обновление» (the top bar, while the game runs, heldByGame): downloads and checks the release now and installs
 * nothing; the window then asks «Обновить сейчас?» (askInstall).
 */
export async function downloadUpdate() {
  if (background) await background.catch(() => {})
  background = backgroundOnce(true).finally(() => { background = null })
  await background
  return status
}

/**
 * When this copy may start the background download of a release's whole exe or installer (ms since 1970). A release
 * parts cannot bring (another Electron, 0.6.0.358: owner, 01.12.2026, «низкая скорость скачивания с сервера») was
 * taken by every open copy within one check (5 minutes) — 50+ downloads of ~300 MB sharing the server's channel. Each
 * copy now waits a random part of WHOLE_SPREAD_MS from the release's build time (the build number), so the downloads
 * spread over an hour after it; a copy that sees the release later goes at once, and none waits longer than that from
 * the moment it saw it (a PC clock far behind). Parts, a click and the startup installation never wait.
 */
const WHOLE_SPREAD_MS = 60 * 60_000
const wholeStarts = new Map<number, number>()

export function wholeDownloadAt(build: number, now = Date.now(), random = Math.random) {
  let at = wholeStarts.get(build)
  if (at === undefined) {
    const offset = Math.floor(random() * WHOLE_SPREAD_MS)
    at = Math.min(build + offset, now + offset)
    wholeStarts.set(build, at)
  }
  return at
}

async function stageInBackground(target: Remote, delta: DeltaInfo) {
  if (staged === target.build) return
  await stageDeltaUpdate(source, delta, downloadReporter({ version: target.version, commit: target.commit, background: true, parts: true, whole: target.size }))
  staged = target.build
}

/** The next start runs this staged build; the one whose page the window shows stays on disk. */
function activate(delta: DeltaInfo) {
  if (live && live.build !== delta.build) activateDeltaUpdate(delta, [live.build])
  else activateDeltaUpdate(delta)
}

function watchForLiveUpdate() {
  if (liveTimer) return
  idleSince = 0
  liveTimer = setInterval(() => void tryLiveUpdate(), LIVE_CHECK_EVERY_MS)
  liveTimer.unref?.()
}

function stopLiveWatch() {
  if (liveTimer) { clearInterval(liveTimer); liveTimer = null }
}

/**
 * The staged page goes into the window once it has not been in use for LIVE_IDLE_GRACE_MS, no raid is on (asked again
 * now) and «Автообновление» is still on. Success: the next start runs that build in full. Failure (main.ts went back to
 * the old page): the build is marked bad and offered only by hand.
 */
async function tryLiveUpdate(now = Date.now()) {
  const pending = pendingLive
  if (!pending || applying || swapStarted || !applyLive) return
  if (status.state === 'downloading' || status.state === 'installing') return
  if (!updateSettings().autoInstall) { idleSince = 0; return }
  let idle: boolean
  try { idle = windowIdle() } catch { idle = false }
  if (!idle) { idleSince = 0; return }
  if (!idleSince) idleSince = now
  if (now - idleSince < LIVE_IDLE_GRACE_MS) return
  applying = true
  try {
    if (await raidBlocksInstall()) { idleSince = 0; return }
    // Read again after the await: a newer release or «Обновить» may have replaced it.
    if (pendingLive !== pending || swapStarted) return
    const { target, delta } = pending
    const base = { version: target.version, commit: target.commit }
    pendingLive = null
    stopLiveWatch()
    const index = liveRendererIndex(delta)
    const ok = index ? await applyLive(index) : false
    if (ok === null) {
      try { activate(delta) } catch (error) { console.warn(`Raid OS: the staged build could not be set for the next start (${failure(error)})`); set({ state: 'available', ...base }); return }
      nextStartBuild = target.build
      set({ state: 'available', ...base, ready: true, nextStart: true })
      return
    }
    if (ok) {
      live = { build: target.build, version: target.version, commit: target.commit }
      try { activate(delta) } catch (error) { console.warn(`Raid OS: the live build could not be set for the next start (${failure(error)})`) }
      if (remote?.build === target.build) remote = null
      set({ state: 'idle' })
      return
    }
    // Never again by itself: neither loaded into the window nor started (electron/deltaBoot.ts).
    console.warn(`Raid OS: the page of build ${target.build} did not load, back to the running one`)
    markStagedBuildBad(target.build)
    backgroundFailedBuild = target.build
    set({ state: 'available', ...base })
  } finally {
    applying = false
  }
}

async function raidBlocksInstall() {
  try { return await inRaid() } catch { return true }
}

/** A game that cannot be told running (tasklist failed) does not hold the update back: the raid gate still does. */
async function gameBlocksBackground() {
  try { return await gameRunning() === true } catch { return false }
}

function schedule() {
  if (timer) { clearInterval(timer); timer = null }
  if (!enabled || !app.isPackaged || !(updateSettings().autoCheck || updateSettings().autoInstall)) return
  timer = setInterval(() => void automaticCheck(false), CHECK_EVERY_MS)
}

/**
 * `applyLive`: main.ts loads a verified staged page into the window and resolves whether it works (false: the old page
 * is back). `windowIdle`: the window is not in use. Without them a page-only release waits for the next start.
 */
export function startUpdateChecks(onStatus: (status: UpdateStatus) => void, options: { inRaid?: () => boolean | Promise<boolean>; gameRunning?: () => boolean | Promise<boolean>; applyLive?: (indexFile: string) => Promise<boolean | null>; windowIdle?: () => boolean } = {}) {
  notify = onStatus
  if (options.inRaid) inRaid = options.inRaid
  if (options.gameRunning) gameRunning = options.gameRunning
  if (options.applyLive) applyLive = options.applyLive
  if (options.windowIdle) windowIdle = options.windowIdle
  if (enabled) return
  enabled = true
  if (!app.isPackaged) return
  firstCheck = setTimeout(() => { firstCheck = null; void automaticCheck(true) }, CHECK_DELAY_MS)
  schedule()
}

function failure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return /EPERM|EACCES/.test(message) ? 'Нет доступа к папке с приложением: переместите exe, например, на рабочий стол' : message
}

/**
 * Downloads the new exe (unless «Автоустановка» already did), checks it and hands over to the helper that swaps the files;
 * the app then quits. An automatic installation waits while a raid is on; «Обновить» pressed by the player (`manual`)
 * installs at once — his choice, even if the logs say a raid is on (a game closed mid-raid leaves the logs «in raid»).
 */
export async function installUpdate(options: { manual?: boolean } = {}) {
  const raidBlocks = async () => !options.manual && await raidBlocksInstall()
  const exe = updatableExe()
  if (!exe || !remote || swapStarted || status.state === 'downloading' || status.state === 'installing') return status
  let target = remote
  // The fallback: the server has no signed manifest of the owner's exe for this release, so it is only in the admin
  // panel («Серверная версия»). The owner's click checks once more (it may have been published meanwhile) and installs
  // it here if so; otherwise it opens the admin panel. Nothing happens without that click.
  if (target.ownerExe) {
    if (!options.manual) return status
    await probe()
    // Read again after the await: another click may have started meanwhile.
    const now = updateStatus()
    if (!remote || remote.ownerExe || swapStarted || now.state === 'downloading' || now.state === 'installing') {
      if (remote?.ownerExe && source.startsWith('https://')) void shell.openExternal(new URL('/admin', source).toString()).catch(() => {})
      return status
    }
    target = remote
  }
  // A build whose page or start failed (electron/deltaBoot.ts bad) is never put in again automatically, only by a click.
  if (!options.manual && target.delta && stagedBuildBad(target.build)) return status
  const base = { version: target.version, commit: target.commit }
  // Reserve the operation before awaiting the live raid check (prevents concurrent IPC clicks).
  set({ state: 'downloading', ...base, progress: 0 })
  try {
    if (await raidBlocks()) { set({ state: 'available', ...base, ready: downloaded?.build === target.build, blockedByRaid: true }); return status }
    if (target.delta) {
      try {
        return await installDelta(exe, target, target.delta, raidBlocks)
      } catch (error) {
        if (target.deltaOnly) throw error
        swapStarted = false
        deltaFailedBuild = target.build
        deltaFailedAt = Date.now()
        tellUpdateProblem(source, target.build, 'deltafail', failureKind(error))
        // An installed copy: the parts again later («Обновить» once more, or the next check after a while) — never the
        // players' portable exe in place of the installed one, never the installer for a download that failed.
        if (installedExe()) {
          console.warn(`Raid OS: partial update failed (${failure(error)}), tried again later`)
          throw new Error('Обновление не скачалось частями. Попробуйте ещё раз чуть позже', { cause: error })
        }
        // A portable player's copy: a failed part (network, a release replaced meanwhile, a file that does not match) → the whole exe.
        console.warn(`Raid OS: partial update failed (${failure(error)}), downloading the whole exe`)
        if (remote?.build === target.build) remote = { ...remote, delta: undefined, deltaOnly: undefined }
      }
    }
    const file = downloaded?.build === target.build && existsSync(downloaded.file) ? downloaded.file : keptDownload(target) ?? await download(target)
    // The signed size and SHA-256 once more, right before the helper swaps the file in (it may have changed on disk).
    if (!fileMatches(file, target.size, target.sha256)) {
      await rm(file, { force: true }).catch(() => {})
      if (downloaded?.file === file) downloaded = null
      throw new Error('Файл обновления изменился после проверки, скачайте обновление ещё раз')
    }
    downloaded = { file, build: target.build, size: target.size, sha256: target.sha256 }
    if (await raidBlocks()) { set({ state: 'available', ...base, ready: true, blockedByRaid: true }); return status }
    set({ state: 'installing', ...base, progress: 100 })
    swapStarted = true
    if (target.setup) { noteInstallerRun(target.build); runSetupWhenClosed(file, exe) }
    else startSwapHelper(exe, file, true)
    app.quit()
  } catch (error) {
    swapStarted = false
    set({ state: 'error', ...base, error: failure(error) })
  }
  return status
}

/** Staged partial update (electron/deltaUpdate.ts): the build already downloaded for this release. */
let staged: number | null = null

/**
 * Downloads only the changed files of the release, builds the new archive, then restarts the exe, which starts that
 * build (electron/boot.ts). A raid that began meanwhile keeps it staged for «Обновить» later.
 */
async function installDelta(exe: string, target: Remote, delta: DeltaInfo, raidBlocks: () => Promise<boolean>) {
  const base = { version: target.version, commit: target.commit }
  if (firstCheck) { clearTimeout(firstCheck); firstCheck = null }
  if (staged !== target.build) {
    await stageDeltaUpdate(source, delta, downloadReporter({ ...base, parts: true, whole: target.size }))
    staged = target.build
  }
  if (await raidBlocks()) { set({ state: 'available', ...base, ready: true, blockedByRaid: true }); return status }
  pendingLive = null
  stopLiveWatch()
  activate(delta)
  set({ state: 'installing', ...base, progress: 100 })
  swapStarted = true
  // The portable exe once its launcher (which deletes the unpacked files) is gone; the installed one once this copy is.
  relaunchWhenClosed(exe, installedExe() ? process.pid : process.ppid)
  app.quit()
  return status
}

/**
 * Downloads the new exe next to this one and checks its size and SHA-256 (the signed values, see probe); returns the file.
 * The players' exe comes from the site; the owner's whole exe from a one-time link of the owner-only route, asked with
 * the owner's session (electron/serviceGateway.ts) on the same server.
 */
async function download(target: Remote, extra: Partial<UpdateStatus> = {}) {
  const exe = updatableExe()
  if (!exe) throw new Error('Обновление доступно только в собранном приложении')
  const partial = wholeFile(target, exe)
  if (target.setup) prepareSetupDownloadFolder()
  const base = { version: target.version, commit: target.commit, ...extra }
  if (firstCheck) { clearTimeout(firstCheck); firstCheck = null }
  set({ state: 'downloading', ...base, progress: 0 })
  // The owner's exe comes by a one-time link: no second request for it, so neither resumed nor retried.
  const resumable = !target.owner
  try {
    let url = `${source}${target.setup ? SETUP_FILE_PATH : '/download/windows'}`
    if (target.owner) {
      const link = await ownerExeLink()
      if (!link.url.startsWith(`${source}/`)) throw new Error('Сервер обновления сменился, проверьте обновление ещё раз')
      if (link.size !== target.size) throw new Error('На сервере уже другой выпуск, попробуйте ещё раз')
      url = link.url
    }
    const report = downloadReporter(base)
    for (let attempt = 1; ; attempt += 1) {
      try {
        await fetchWhole(url, partial, target, report, resumable)
        break
      } catch (error) {
        if (!resumable || !retriable(error) || attempt >= RESUME_ATTEMPTS) throw error
        console.warn(`Raid OS: the download broke off (${failure(error)}), resuming`)
        await new Promise((resolve) => setTimeout(resolve, RESUME_WAIT_MS[attempt - 1] ?? RESUME_WAIT_MS[RESUME_WAIT_MS.length - 1]))
      }
    }
    set({ state: 'downloading', ...base, progress: 100, phase: 'verifying' })
    if (!fileMatches(partial, target.size, target.sha256)) throw new DownloadError('Файл обновления повреждён, попробуйте ещё раз')
    await rm(resumeMarker(partial), { force: true }).catch(() => {})
    return partial
  } catch (error) {
    // A connection that broke off keeps what came (and what it belongs to) for the next attempt; a damaged or foreign
    // file, or the owner's one-time download, goes.
    if (!resumable || !retriable(error)) {
      await rm(partial, { force: true }).catch(() => {})
      await rm(resumeMarker(partial), { force: true }).catch(() => {})
    }
    if (downloaded?.file === partial) downloaded = null
    throw error
  }
}

/**
 * The whole exe or installer is ~300 MB; right after a release that cannot come in parts every copy takes it at once
 * and the server's channel is shared by all of them (owner, 01.12.2026: «низкая скорость скачивания с сервера» — 0.6.0.358,
 * another Electron: ~120 Mbit/s for 50+ copies, ~200 KB/s each). So a download is not cut after a fixed time but only
 * when nothing came for RESUME_STALL_MS, and a connection that broke off goes on from the byte it reached (Range, checked
 * by If-Range against the file the first part came from) — at once a few times, and on the next attempt from the same
 * file (its resume marker says which release it belongs to).
 */
const RESUME_STALL_MS = 60_000
const RESUME_ATTEMPTS = 5
const RESUME_WAIT_MS = [2_000, 5_000, 15_000, 30_000]

/** Not worth another try: damaged data, a refused request, or the folder that cannot be written. */
class DownloadError extends Error {}

function retriable(error: unknown) {
  if (error instanceof DownloadError) return false
  const code = (error as { code?: unknown } | null)?.code
  return !(typeof code === 'string' && /^(EPERM|EACCES|ENOSPC|EROFS|EISDIR)$/.test(code))
}

function resumeMarker(partial: string) {
  return `${partial}.part.json`
}

interface ResumeMarker { build: number; size: number; sha256: string; etag?: string }

/** The bytes of this very release already in `partial` (0, and whatever is there removed, for any other file). */
function resumeFrom(partial: string, target: Remote): { offset: number; etag?: string } {
  try {
    const marker = JSON.parse(readFileSync(resumeMarker(partial), 'utf8')) as Partial<ResumeMarker>
    const size = existsSync(partial) ? statSync(partial).size : 0
    if (marker.build === target.build && marker.size === target.size && marker.sha256 === target.sha256 && size > 0 && size < target.size) {
      return { offset: size, ...(typeof marker.etag === 'string' && marker.etag ? { etag: marker.etag } : {}) }
    }
  } catch { /* no marker: nothing to resume */ }
  rmSync(partial, { force: true })
  rmSync(resumeMarker(partial), { force: true })
  return { offset: 0 }
}

/** One request: the whole file, or the rest of it after what an earlier one left. */
async function fetchWhole(url: string, partial: string, target: Remote, report: (done: number, total: number) => void, resumable: boolean) {
  const from = resumable ? resumeFrom(partial, target) : { offset: 0 }
  const controller = new AbortController()
  let stall: NodeJS.Timeout | null = null
  const watch = () => {
    if (stall) clearTimeout(stall)
    stall = setTimeout(() => controller.abort(new Error('Сервер перестал отдавать файл')), RESUME_STALL_MS)
  }
  watch()
  try {
    const headers: Record<string, string> = from.offset ? { range: `bytes=${from.offset}-`, ...(from.etag ? { 'if-range': from.etag } : {}) } : {}
    const response = await fetch(url, { signal: controller.signal, headers })
    let offset = 0
    if (from.offset && response.status === 206) {
      // Exactly the rest of a file of this size; anything else starts the file again.
      const range = /^bytes (\d+)-\d+\/(\d+)$/.exec(response.headers.get('content-range') ?? '')
      if (!range || Number(range[1]) !== from.offset || Number(range[2]) !== target.size) {
        rmSync(partial, { force: true })
        rmSync(resumeMarker(partial), { force: true })
        throw new Error('Сервер отдал не ту часть файла')
      }
      offset = from.offset
    } else if (!response.ok || response.status === 206) {
      // 416: the kept part does not fit the file the server has now; the next try starts it again.
      if (response.status === 416) { rmSync(partial, { force: true }); rmSync(resumeMarker(partial), { force: true }) }
      throw response.status >= 500 || response.status === 408 || response.status === 429 || response.status === 416
        ? new Error(`Сервер не отдал файл: HTTP ${response.status}`)
        : new DownloadError(`Сервер не отдал файл: HTTP ${response.status}`)
    }
    if (!response.body) throw new Error('Сервер не отдал файл')
    if (resumable) {
      const etag = response.headers.get('etag')
      const marker: ResumeMarker = { build: target.build, size: target.size, sha256: target.sha256, ...(etag && !etag.startsWith('W/') ? { etag } : {}) }
      // Kept from an earlier part when this one has none: If-Range still checks the file a resumed part comes from.
      if (offset && from.etag && !marker.etag) marker.etag = from.etag
      writeFileSync(resumeMarker(partial), JSON.stringify(marker))
    }
    let received = offset
    report(received, target.size)
    // pipeline closes the writer even if the connection fails, allowing a clean retry on Windows.
    await pipeline(
      Readable.fromWeb(response.body as import('node:stream/web').ReadableStream<Uint8Array>),
      new Transform({ transform(chunk: Buffer, _encoding, callback) {
        received += chunk.length
        if (received > target.size) { callback(new DownloadError('Файл обновления повреждён, попробуйте ещё раз')); return }
        watch()
        report(received, target.size)
        callback(null, chunk)
      } }),
      createWriteStream(partial, { mode: 0o600, flags: offset ? 'a' : 'w' }),
      // The stall watch ends the body too, not only the request (a stream that just stops sending).
      { signal: controller.signal },
    )
    // The body ended without an error but short: the server has another, smaller file (a connection that breaks off fails
    // the pipeline instead) — no point in asking for its rest.
    if (received !== target.size) throw new DownloadError('Файл обновления повреждён, попробуйте ещё раз')
  } finally {
    if (stall) clearTimeout(stall)
  }
}

/** Where the whole release is downloaded: next to the portable exe (`<exe>.update`), or the installer (electron/appInstall.ts). */
function wholeFile(target: Remote, exe: string) {
  return target.setup ? setupDownloadFile() : `${exe}.update`
}

/**
 * The whole exe (or installer) a background download of an earlier session left, when it is exactly this release (the
 * signed size and SHA-256): the next start installs it without downloading it again.
 */
function keptDownload(target: Remote) {
  const exe = updatableExe()
  if (!exe) return null
  const file = wholeFile(target, exe)
  return existsSync(file) && fileMatches(file, target.size, target.sha256) ? file : null
}

/**
 * A portable player's copy: the installer of the site's release, when it is published and signed (null otherwise) — the
 * window at the start offers it (src/components/InstallerOffer.tsx).
 */
export async function installerOffer(): Promise<{ version: string; size: number } | null> {
  if (!app.isPackaged || !process.env.PORTABLE_EXECUTABLE_FILE || isOwnerBuild()) return null
  const base = await updateSource()
  const setup = base ? await fetchSetupManifest(base) : null
  return setup ? { version: setup.version, size: setup.size } : null
}

/**
 * «Установить» in that window: the installer is downloaded and checked against its signed manifest, opened with its
 * window (the player picks the folder) and this copy quits. The player's click, so not held back by a raid, like
 * «Обновить».
 */
export async function installFromPortable(): Promise<UpdateStatus> {
  if (!process.env.PORTABLE_EXECUTABLE_FILE || isOwnerBuild() || swapStarted || status.state === 'downloading' || status.state === 'installing') return status
  const base = await updateSource()
  const setup = base ? await fetchSetupManifest(base) : null
  if (!setup) return { state: 'error', error: 'Установщик пока недоступен, попробуйте позже' }
  source = base
  const target: Remote = { version: setup.version, build: setup.build, commit: setup.commit, size: setup.size, sha256: setup.sha256, setup: true }
  // Its progress is shown by that window, not by the top bar's update window (background); a failure is told to it only.
  const before = status
  const quiet = { background: true }
  try {
    const file = keptDownload(target) ?? await download(target, quiet)
    if (!fileMatches(file, target.size, target.sha256)) throw new Error('Файл установщика изменился после проверки, попробуйте ещё раз')
    set({ state: 'installing', version: target.version, commit: target.commit, progress: 100, ...quiet })
    swapStarted = true
    await openSetupForPortable(file)
    app.quit()
    return status
  } catch (error) {
    swapStarted = false
    set(before)
    return { state: 'error', version: target.version, commit: target.commit, error: failure(error) }
  }
}

/** True when `file` has exactly `size` bytes and this SHA-256 (synchronous: also used from the quit handler). */
export function fileMatches(file: string, size: number, sha256: string) {
  let fd: number | null = null
  try {
    // A part kept for resuming (fetchWhole) is never read whole just to learn it is not done.
    if (statSync(file).size !== size) return false
    fd = openSync(file, 'r')
    const hash = createHash('sha256')
    const buffer = Buffer.allocUnsafe(1024 * 1024)
    let total = 0
    for (;;) {
      const read = readSync(fd, buffer, 0, buffer.length, null)
      if (!read) break
      total += read
      if (total > size) return false
      hash.update(buffer.subarray(0, read))
    }
    return total === size && hash.digest('hex') === sha256
  } catch {
    return false
  } finally {
    if (fd !== null) try { closeSync(fd) } catch { /* already closed */ }
  }
}

/**
 * The portable exe stays locked until this copy and its launcher have quit, so a hidden cmd waits for that, moves the
 * new file over the old one and starts it (unless the update is put in on close). Paths travel in environment
 * variables: cmd reads them correctly even with non-Latin folder names, which a batch file's own text would garble.
 * Synchronous, so it also works from the quit handler.
 */
function startSwapHelper(exe: string, partial: string, relaunch: boolean) {
  // No window at all (electron/hiddenScript.ts).
  const script = runHiddenScript(`tarkov-operator-update-${process.pid}.cmd`, [
    pauseOneSecond(),
    pauseOneSecond(),
    'set n=0',
    ':move',
    'move /y "%TO_NEW%" "%TO_EXE%" >nul 2>&1 && goto run',
    'set /a n+=1',
    'if %n% geq 60 goto run',
    pauseOneSecond(),
    'goto move',
    ':run',
    'if "%TO_RUN%"=="1" start "" "%TO_EXE%"',
  ], { TO_NEW: partial, TO_EXE: exe, TO_RUN: relaunch ? '1' : '0' })
  if (!existsSync(script)) throw new Error('Не удалось подготовить обновление')
}
