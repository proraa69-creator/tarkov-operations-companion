// @vitest-environment node
import { createHash, sign } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ dir: '', raid: false, quit: vi.fn(), spawn: vi.fn(() => ({ unref: vi.fn() })) }))
const keys = await vi.hoisted(async () => {
  const { generateKeyPairSync } = await import('node:crypto')
  const pair = generateKeyPairSync('ed25519')
  return { privateKey: pair.privateKey, publicPem: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString() }
})
vi.mock('electron', () => ({ app: { isPackaged: true, on: vi.fn(), quit: env.quit, getPath: () => env.dir } }))
vi.mock('node:child_process', () => ({ spawn: env.spawn }))
vi.mock('node:os', () => ({ tmpdir: () => env.dir }))
vi.mock('./updateSigningKey.js', () => ({ UPDATE_SIGNING_PUBLIC_KEY: keys.publicPem }))
vi.mock('./buildEdition.js', () => ({ isOwnerBuild: () => false, buildDefaultServerUrl: () => 'https://raidos.app' }))
vi.mock('./localServer.js', () => ({ runningBuild: async () => ({ version: '0.5.4', build: 100, edition: 'client' }) }))
vi.mock('./serviceGateway.js', () => ({ loadServerUrl: async () => '', apiBaseUrl: () => '', ownerExeManifest: async () => null, ownerExeLink: async () => { throw new Error('no owner exe') } }))

const realOs = await vi.importActual<typeof import('node:os')>('node:os')
const bytes = Buffer.from('MZ verified update')
let remoteBuild: number
let raidOnDownload: boolean
/** How many of the next requests for the exe break off after its first bytes (or, `stalls`, stop sending them). */
let breaks: number
let stalls: boolean
/** The Range and If-Range of each request for the exe: a broken download goes on from the byte it reached. */
let ranges: Array<{ range: string | null; ifRange: string | null }>
const ETAG = '"6b0dba68-12"'
/** Real time, for the file system the fake timers do not drive. */
const realSetTimeout = globalThis.setTimeout
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (url.includes('/download/version.json')) {
    const { canonicalUpdatePayload } = await import('./updateManifest')
    const fields = { edition: 'client' as const, version: '0.5.4', build: remoteBuild, commit: 'new', size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
    return new Response(JSON.stringify({ ...fields, signature: sign(null, Buffer.from(canonicalUpdatePayload(fields)), keys.privateKey).toString('base64') }))
  }
  if (raidOnDownload) env.raid = true
  const headers = new Headers(init?.headers)
  ranges.push({ range: headers.get('range'), ifRange: headers.get('if-range') })
  const from = Number(/^bytes=(\d+)-$/.exec(headers.get('range') ?? '')?.[1] ?? 0)
  const rest = bytes.subarray(from)
  const answer = from
    ? { status: 206, headers: { etag: ETAG, 'content-range': `bytes ${from}-${bytes.length - 1}/${bytes.length}` } }
    : { status: 200, headers: { etag: ETAG } }
  if (breaks > 0) {
    breaks -= 1
    return new Response(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(rest.subarray(0, 4))) },
      // The first bytes reach the file before the connection breaks (or, stalling, nothing more ever comes).
      async pull(controller) {
        if (stalls) return new Promise<void>(() => {})
        const part = `${process.env.PORTABLE_EXECUTABLE_FILE}.update`
        while (!existsSync(part) || statSync(part).size < from + Math.min(4, rest.length)) await new Promise((resolve) => realSetTimeout(resolve, 5))
        controller.error(new Error('Connection interrupted'))
      },
    }), answer)
  }
  return new Response(new Uint8Array(rest), answer)
})

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  env.dir = mkdtempSync(join(realOs.tmpdir(), 'raidos-update-policy-'))
  process.env.PORTABLE_EXECUTABLE_FILE = join(env.dir, 'Raid OS.exe')
  env.raid = false
  env.quit.mockClear()
  env.spawn.mockClear()
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
  remoteBuild = 200
  raidOnDownload = false
  breaks = 0
  stalls = false
  ranges = []
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  for (const file of readdirSync(env.dir)) unlinkSync(join(env.dir, file))
  rmdirSync(env.dir)
  delete process.env.PORTABLE_EXECUTABLE_FILE
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
/** Offered only: launched during a raid, so nothing is downloaded in the background; the raid then ends. */
async function offered() {
  env.raid = true
  const updater = await launch(true, false)
  env.raid = false
  return updater
}
async function launch(autoCheck = true, autoInstall = true) {
  vi.resetModules()
  const updater = await import('./appUpdate')
  updater.setUpdateSettings({ autoCheck, autoInstall })
  updater.startUpdateChecks(() => {}, { inRaid: async () => env.raid })
  await vi.advanceTimersByTimeAsync(3000)
  return updater
}
/** Lets fake time pass in small steps until `work` settles (a retry's wait is set only once the break is noticed). */
async function settle<T>(work: Promise<T>, stepMs = 500, maxMs = 5 * 60_000) {
  let done = false
  void work.finally(() => { done = true }).catch(() => {})
  for (let passed = 0; !done && passed < maxMs; passed += stepMs) {
    await vi.advanceTimersByTimeAsync(stepMs)
    // A moment of real time for the file system too: on a slow runner the fake minute ran out before a healthy download had
    // written its bytes, and RESUME_STALL_MS took it for a stalled one (release gate of 0.6.0.360).
    await new Promise((resolve) => realSetTimeout(resolve, 2))
  }
  return work
}
const downloads = () => fetchMock.mock.calls.filter(([url]) => url.endsWith('/download/windows')).length

describe('desktop update policy', () => {
  it('downloads, verifies and restarts once at startup, including with notifications off', async () => {
    const updater = await launch(false, true)
    await vi.waitFor(() => expect(updater.updateStatus().state).toBe('installing'))
    expect(downloads()).toBe(1)
    expect(env.quit).toHaveBeenCalledOnce()
    expect(env.spawn).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ windowsHide: true }))
  })
  // Owner, 29.10.2026: «приложение должно автоматически начать скачиваться… устанавливается по нажатию… «Установить обновление»».
  it('without «Автообновление» the update is downloaded in the background and installed only by the click', async () => {
    const updater = await launch(true, false)
    await vi.waitFor(() => expect(updater.updateStatus()).toMatchObject({ state: 'available', ready: true, notify: true }))
    expect(updater.updateStatus().nextStart).toBeUndefined()
    expect(downloads()).toBe(1)
    expect(env.spawn).not.toHaveBeenCalled()
    expect(env.quit).not.toHaveBeenCalled()
    await updater.installUpdate({ manual: true })
    expect(downloads()).toBe(1)
    expect(env.spawn).toHaveBeenCalledOnce()
    expect(env.quit).toHaveBeenCalledOnce()
  })
  // Owner, 17.10.2026: «обновление приложения в фоновом режиме… не закрывая приложение» — never in a raid, never on close.
  it('an update published later is downloaded and checked in the background, never restarting the open app', async () => {
    remoteBuild = 100
    const updater = await launch()
    expect(updater.updateStatus().state).toBe('idle')
    remoteBuild = 300
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    await vi.waitFor(() => expect(updater.updateStatus()).toMatchObject({ state: 'available', ready: true, nextStart: true }))
    expect(downloads()).toBe(1)
    expect(env.spawn).not.toHaveBeenCalled()
    expect(env.quit).not.toHaveBeenCalled()
    // Later checks neither download it again nor restart.
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    console.log('DBG', JSON.stringify(fetchMock.mock.calls.map(([u]) => u)), JSON.stringify(ranges))
    expect(downloads()).toBe(1)
    expect(env.quit).not.toHaveBeenCalled()
  })
  it('without «Автообновление» an update published later is downloaded too, but not set for the next start', async () => {
    remoteBuild = 100
    const updater = await launch(true, false)
    remoteBuild = 300
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    await vi.waitFor(() => expect(updater.updateStatus()).toMatchObject({ state: 'available', ready: true }))
    expect(updater.updateStatus().nextStart).toBeUndefined()
    expect(downloads()).toBe(1)
    expect(env.quit).not.toHaveBeenCalled()
  })
  it('the next start installs the update downloaded in the background without downloading it again', async () => {
    remoteBuild = 100
    const first = await launch()
    remoteBuild = 300
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    await vi.waitFor(() => expect(first.updateStatus().nextStart).toBe(true))
    vi.clearAllTimers()
    const next = await launch()
    await vi.waitFor(() => expect(next.updateStatus().state).toBe('installing'))
    expect(downloads()).toBe(1)
    expect(env.spawn).toHaveBeenCalledOnce()
  })
  // A player, 03.11.2026: «с запущенной прогой… статтеры в игре, они идут минуты 2 потом пропадают».
  it('nothing is downloaded in the background while the game runs, even out of a raid; after it closes, it is', async () => {
    remoteBuild = 100
    vi.resetModules()
    const updater = await import('./appUpdate')
    updater.setUpdateSettings({ autoCheck: true, autoInstall: false })
    let game = true
    updater.startUpdateChecks(() => {}, { inRaid: async () => false, gameRunning: async () => game })
    await vi.advanceTimersByTimeAsync(3000)
    remoteBuild = 300
    await vi.advanceTimersByTimeAsync(15 * 60_000)
    expect(updater.updateStatus().state).toBe('available')
    expect(downloads()).toBe(0)
    game = false
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    await vi.waitFor(() => expect(updater.updateStatus()).toMatchObject({ state: 'available', ready: true }))
    expect(downloads()).toBe(1)
    expect(env.quit).not.toHaveBeenCalled()
  })
  // Owner, 11.11.2026: «У кого стоит автообновление, файлы должны скачаться и сами установиться без каких-либо нажатий…
  // скачивай при открытой игре».
  it('with «Автообновление» the download goes on while the game runs out of a raid; in a raid it waits', async () => {
    remoteBuild = 100
    vi.resetModules()
    const updater = await import('./appUpdate')
    updater.setUpdateSettings({ autoCheck: true, autoInstall: true })
    let raid = true
    updater.startUpdateChecks(() => {}, { inRaid: async () => raid, gameRunning: async () => true })
    await vi.advanceTimersByTimeAsync(3000)
    remoteBuild = 300
    await vi.advanceTimersByTimeAsync(15 * 60_000)
    expect(downloads()).toBe(0)
    raid = false
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    await vi.waitFor(() => expect(updater.updateStatus()).toMatchObject({ state: 'available', ready: true, nextStart: true }))
    expect(updater.updateStatus().heldByGame).toBeUndefined()
    expect(downloads()).toBe(1)
    expect(env.spawn).not.toHaveBeenCalled()
    expect(env.quit).not.toHaveBeenCalled()
  })
  it('while the game runs the bar offers the download; «Загрузить обновление» downloads only, then asks', async () => {
    vi.resetModules()
    const updater = await import('./appUpdate')
    updater.setUpdateSettings({ autoCheck: true, autoInstall: false })
    updater.startUpdateChecks(() => {}, { inRaid: async () => false, gameRunning: async () => true })
    await vi.advanceTimersByTimeAsync(3000)
    await vi.waitFor(() => expect(updater.updateStatus()).toMatchObject({ state: 'available', heldByGame: true }))
    expect(downloads()).toBe(0)
    await updater.downloadUpdate()
    expect(downloads()).toBe(1)
    expect(updater.updateStatus()).toMatchObject({ state: 'available', ready: true, askInstall: true })
    expect(env.spawn).not.toHaveBeenCalled()
    expect(env.quit).not.toHaveBeenCalled()
    // «Нет», then «Установить обновление» later: no second download.
    await updater.installUpdate({ manual: true })
    expect(downloads()).toBe(1)
    expect(env.quit).toHaveBeenCalledOnce()
  })
  it('«Установить обновление» pressed while the game runs downloads at once', async () => {
    vi.resetModules()
    const updater = await import('./appUpdate')
    updater.setUpdateSettings({ autoCheck: true, autoInstall: false })
    updater.startUpdateChecks(() => {}, { inRaid: async () => false, gameRunning: async () => true })
    await vi.advanceTimersByTimeAsync(3000)
    expect(downloads()).toBe(0)
    await updater.installUpdate({ manual: true })
    expect(downloads()).toBe(1)
    expect(env.quit).toHaveBeenCalledOnce()
  })
  it('a startup during a raid never installs; nothing is downloaded while the raid lasts, then only in the background', async () => {
    env.raid = true
    const updater = await launch()
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(updater.updateStatus().state).toBe('available')
    expect(downloads()).toBe(0)
    env.raid = false
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    await vi.waitFor(() => expect(updater.updateStatus()).toMatchObject({ state: 'available', ready: true, nextStart: true }))
    expect(downloads()).toBe(1)
    expect(env.spawn).not.toHaveBeenCalled()
    expect(env.quit).not.toHaveBeenCalled()
  })
  it('a raid starting during download blocks the swap and requires a manual retry', async () => {
    raidOnDownload = true
    const updater = await launch()
    await vi.waitFor(() => expect(updater.updateStatus()).toMatchObject({ state: 'available', ready: true, blockedByRaid: true }))
    expect(env.spawn).not.toHaveBeenCalled()
    expect(env.quit).not.toHaveBeenCalled()
    env.raid = false
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    // The retained file is kept for the next start in the background, never swapped in while the app is open.
    expect(env.spawn).not.toHaveBeenCalled()
    expect(env.quit).not.toHaveBeenCalled()
    raidOnDownload = false
    await updater.installUpdate()
    expect(env.spawn).toHaveBeenCalledOnce()
    expect(downloads()).toBe(1)
  })
  it('an installation the player did not press waits in a raid', async () => {
    const updater = await offered()
    env.raid = true
    await updater.installUpdate()
    expect(updater.updateStatus().blockedByRaid).toBe(true)
    expect(downloads()).toBe(0)
    expect(env.quit).not.toHaveBeenCalled()
  })
  it('«Обновить» pressed by the player installs even when the logs say a raid is on', async () => {
    const updater = await offered()
    env.raid = true
    await updater.installUpdate({ manual: true })
    expect(updater.updateStatus().blockedByRaid).toBeUndefined()
    expect(downloads()).toBe(1)
    expect(env.spawn).toHaveBeenCalledOnce()
    expect(env.quit).toHaveBeenCalled()
  })
  // Owner, 01.12.2026: «низкая скорость скачивания с сервера» — a download that broke off is not started again from zero.
  it('a download that broke off goes on from the byte it reached, from the same file', async () => {
    const updater = await offered()
    breaks = 1
    await settle(updater.installUpdate())
    expect(updater.updateStatus().state).toBe('installing')
    expect(ranges).toEqual([{ range: null, ifRange: null }, { range: 'bytes=4-', ifRange: ETAG }])
    expect(existsSync(`${process.env.PORTABLE_EXECUTABLE_FILE}.update.part.json`)).toBe(false)
    expect(env.quit).toHaveBeenCalledOnce()
  })
  it('a server that stops sending is asked again after a minute without data, for the rest only', async () => {
    const updater = await offered()
    breaks = 1
    stalls = true
    const installing = updater.installUpdate()
    await vi.advanceTimersByTimeAsync(55_000)
    expect(ranges).toHaveLength(1)
    await settle(installing)
    expect(ranges.map(({ range }) => range)).toEqual([null, 'bytes=4-'])
    expect(updater.updateStatus().state).toBe('installing')
  })
  it('still broken after every try: no restart, and the next attempt takes only the rest', async () => {
    const updater = await offered()
    breaks = 5
    await settle(updater.installUpdate())
    expect(updater.updateStatus().state).toBe('error')
    expect(ranges).toHaveLength(5)
    expect(existsSync(`${process.env.PORTABLE_EXECUTABLE_FILE}.update`)).toBe(true)
    expect(env.quit).not.toHaveBeenCalled()
    await updater.installUpdate()
    expect(ranges.at(-1)?.range).toMatch(/^bytes=[1-9]\d*-$/)
    expect(ranges.at(-1)?.ifRange).toBe(ETAG)
    expect(updater.updateStatus().state).toBe('installing')
    expect(env.quit).toHaveBeenCalledOnce()
  })
  it('a part of another release is never resumed: the file comes whole', async () => {
    const updater = await offered()
    writeFileSync(`${process.env.PORTABLE_EXECUTABLE_FILE}.update`, 'MZ v')
    writeFileSync(`${process.env.PORTABLE_EXECUTABLE_FILE}.update.part.json`, JSON.stringify({ build: 199, size: bytes.length, sha256: 'a'.repeat(64) }))
    await updater.installUpdate()
    expect(ranges).toEqual([{ range: null, ifRange: null }])
    expect(updater.updateStatus().state).toBe('installing')
  })
  // Owner, 01.12.2026: 0.6.0.358 (another Electron) was taken whole by every open copy within five minutes.
  it('the whole exe of a fresh release is downloaded in the background at a random moment of the hour after it', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    remoteBuild = Date.now()
    const updater = await launch(true, false)
    expect(updater.updateStatus()).toMatchObject({ state: 'available' })
    expect(downloads()).toBe(0)
    await vi.advanceTimersByTimeAsync(25 * 60_000)
    expect(downloads()).toBe(0)
    // The check half an hour after the build takes it (just past it: the fake clock must not outrun the real download).
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 1_000)
    await vi.waitFor(() => expect(updater.updateStatus()).toMatchObject({ state: 'available', ready: true }))
    expect(downloads()).toBe(1)
  })
  it('the spread: a fresh release waits up to an hour, a later one or a PC clock far behind never longer than from now', async () => {
    const { wholeDownloadAt } = await import('./appUpdate')
    const now = 1_796_061_494_908
    expect(wholeDownloadAt(now, now, () => 0.25)).toBe(now + 15 * 60_000)
    // The same release keeps its moment.
    expect(wholeDownloadAt(now, now + 1, () => 0.9)).toBe(now + 15 * 60_000)
    expect(wholeDownloadAt(now - 2 * 60 * 60_000, now, () => 0.99)).toBeLessThan(now)
    expect(wholeDownloadAt(now + 5 * 60 * 60_000, now, () => 0.5)).toBe(now + 30 * 60_000)
  })
})
