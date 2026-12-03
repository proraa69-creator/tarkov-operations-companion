import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, ipcMain, nativeImage, safeStorage } from 'electron'
import type { ScreenTables } from '../../src/screen/screenCurve.js'
import { haldLut, LUT_IMAGE, ObsError, ObsLink } from './obs.js'

/**
 * «Стрим (OBS)» on the main side (electron/screenTuning/obs.ts): the settings (obs.json; the WebSocket password kept with
 * Windows' own encryption for this account, never as text), the table written as the preset on the screen changes, at most
 * four times a second, and OBS told about it over one connection kept while it answers.
 */

export interface ObsSettings { enabled: boolean; port: number; source: string; hasPassword: boolean }

interface Stored { enabled: boolean; port: number; source: string; password: string }

const file = () => join(app.getPath('userData'), 'obs.json')
const lutFolder = () => join(app.getPath('userData'), 'obs-luts')

let stored: Stored = { enabled: false, port: 4455, source: '', password: '' }
let link: ObsLink | null = null
let status = ''
/** The table OBS has now (its key), and the one waiting to be sent. */
let sentKey = ''
let pending: { key: string; tables: ScreenTables | null; vibrance?: number } | null = null
let sending = false
let lastSentAt = 0
let slot = false
const MIN_GAP_MS = 250

function read(): Stored {
  try {
    if (!existsSync(file())) return stored
    const raw = JSON.parse(readFileSync(file(), 'utf8')) as Record<string, unknown>
    const port = Math.round(Number(raw.port))
    return {
      enabled: raw.enabled === true,
      port: port >= 1 && port <= 65535 ? port : 4455,
      source: typeof raw.source === 'string' ? raw.source.slice(0, 256) : '',
      password: typeof raw.password === 'string' ? raw.password : '',
    }
  } catch {
    return stored
  }
}

function save() {
  try {
    const temporary = `${file()}.tmp`
    writeFileSync(temporary, JSON.stringify(stored))
    renameSync(temporary, file())
  } catch { /* kept in memory */ }
}

function password() {
  if (!stored.password) return ''
  try { return safeStorage.decryptString(Buffer.from(stored.password, 'base64')) } catch { return '' }
}

const view = (): ObsSettings & { status: string; active: boolean } => ({ enabled: stored.enabled, port: stored.port, source: stored.source, hasPassword: Boolean(stored.password), status, active: Boolean(sentKey) })

async function connection() {
  if (link) return link
  link = await ObsLink.open(stored.port, password())
  return link
}

function drop() {
  link?.close()
  link = null
}

function writeLut(tables: ScreenTables, vibrance?: number) {
  mkdirSync(lutFolder(), { recursive: true })
  // two files in turn: OBS reloads the picture only when its path changes
  slot = !slot
  const path = join(lutFolder(), slot ? 'raidos_b.png' : 'raidos_a.png')
  const image = nativeImage.createFromBitmap(Buffer.from(haldLut(tables, vibrance)), { width: LUT_IMAGE, height: LUT_IMAGE })
  writeFileSync(`${path}.tmp`, image.toPNG())
  renameSync(`${path}.tmp`, path)
  return path
}

async function pump() {
  if (sending) return
  sending = true
  try {
    while (pending) {
      const wait = MIN_GAP_MS - (Date.now() - lastSentAt)
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
      const job = pending
      pending = null
      if (!job || job.key === sentKey || !stored.source) continue
      lastSentAt = Date.now()
      try {
        const obs = await connection()
        if (job.tables) await obs.applyLut(stored.source, writeLut(job.tables, job.vibrance))
        else await obs.disable(stored.source)
        sentKey = job.key
        status = job.tables ? 'Пресет идёт в OBS' : 'Фильтр в OBS выключен'
      } catch (error) {
        drop()
        status = error instanceof ObsError ? error.message : 'Нет связи с OBS.'
        // tried again with the next change of the picture
      }
    }
  } finally {
    sending = false
  }
}

/** The picture on the game's screen now (null: the game as it is): sent to OBS when it is on. */
export function obsShow(key: string | null, tables: ScreenTables | null, vibrance?: number) {
  if (!stored.enabled || !stored.source) return
  const wanted = tables && key ? key : ''
  if (wanted === sentKey && !pending) return
  pending = { key: wanted, tables, vibrance }
  void pump()
}

export function startObs() {
  stored = read()
  ipcMain.handle('screen:obs-state', () => view())
  ipcMain.handle('screen:obs-update', async (_event, patch: unknown) => {
    const raw = patch && typeof patch === 'object' ? patch as Record<string, unknown> : {}
    const wasOn = stored.enabled, wasSource = stored.source
    if ('port' in raw) { const port = Math.round(Number(raw.port)); if (port >= 1 && port <= 65535) stored.port = port }
    if ('source' in raw) stored.source = String(raw.source ?? '').slice(0, 256)
    if ('password' in raw) {
      const text = String(raw.password ?? '')
      stored.password = text && safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text).toString('base64') : ''
    }
    if ('enabled' in raw) stored.enabled = raw.enabled === true
    save()
    if ('port' in raw || 'password' in raw) drop()
    // switched off, or moved to another source: the filter on the old one goes off
    if ((wasOn && !stored.enabled) || (wasSource && wasSource !== stored.source)) {
      try { await (await connection()).disable(wasSource); status = 'Фильтр в OBS выключен' } catch (error) { drop(); status = error instanceof ObsError ? error.message : 'Нет связи с OBS.' }
    }
    sentKey = ''
    return view()
  })
  ipcMain.handle('screen:obs-sources', async () => {
    try {
      const list = await (await connection()).sources()
      status = list.length ? 'OBS на связи' : 'В OBS нет источников'
      return { sources: list, settings: view() }
    } catch (error) {
      drop()
      status = error instanceof ObsError ? error.message : 'Нет связи с OBS.'
      return { sources: [], settings: view() }
    }
  })
}

export function stopObs() {
  if (stored.enabled && stored.source && sentKey && link) void link.disable(stored.source).catch(() => {}).finally(drop)
  else drop()
}
