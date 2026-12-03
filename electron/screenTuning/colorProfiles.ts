import { createRequire } from 'node:module'
import { existsSync, mkdirSync, openSync, closeSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { weakerTables, type ScreenTables } from '../../src/screen/screenCurve.js'
import { BANK_COUNT } from '../../src/screen/sceneAdapt.js'
import { buildProfile } from './mhc2.js'
import { systemDirectory } from '../windowsSystem.js'

/**
 * HDR for «Настройка экрана» (owner, 03.12.2026): while Windows HDR or automatic colour management is
 * on, a monitor's gamma ramp is refused (report 223). Windows' own colour profiles still work there: BANK_COUNT profiles
 * are made once in Windows' colour folder (it needs the administrator once, «Настроить HDR»), the player's account may then
 * rewrite them, and the preset is shown by making one of them the monitor's default — a switch Windows does at once, no
 * file written. Step 0 is the game as it is, the last step the preset in full. When the game is not shown the monitor's own
 * profile comes back.
 */

const require = createRequire(import.meta.url)

type Fn = (...args: unknown[]) => unknown
interface Koffi {
  load: (name: string) => { func: (signature: string) => Fn }
  struct: (name: string, fields: Record<string, string>) => unknown
  decode: (value: unknown, type: string, length?: number) => unknown
}

export interface ColorDisplay {
  /** «\\.\DISPLAY2», as the gamma ramp names it. */
  source: string
  adapter: { low: number; high: number }
  sourceId: number
  /** HDR on in Windows. */
  hdr: boolean
  /** Automatic colour management (or HDR) on: a gamma ramp is refused, a profile works. */
  advancedColor: boolean
  /** The SDR content brightness of Windows' HDR settings, nits. */
  sdrWhiteNits: number
}

const SCOPE_CURRENT_USER = 1
const TYPE_ICC = 0
const SUBTYPE_STANDARD = 7
const SUBTYPE_EXTENDED = 8
const PREFIX = 'RaidOS_Bank_'

interface Api {
  bufferSizes: Fn
  query: Fn
  deviceInfo: Fn
  add: Fn | null
  setDefault: Fn | null
  remove: Fn | null
  getDefault: Fn | null
  localFree: Fn
  koffi: Koffi
}

let api: Api | null | undefined

function load(): Api | null {
  if (api !== undefined) return api
  try {
    if (process.platform !== 'win32') throw new Error('not windows')
    const koffi = require('koffi') as Koffi
    const user32 = koffi.load('user32.dll')
    const kernel32 = koffi.load('kernel32.dll')
    koffi.struct('RAIDOS_COLOR_LUID', { low: 'uint32', high: 'int32' })
    const optional = (load: () => Fn) => { try { return load() } catch { return null } }
    const mscms = (() => { try { return koffi.load('mscms.dll') } catch { return null } })()
    api = {
      koffi,
      bufferSizes: user32.func('long __stdcall GetDisplayConfigBufferSizes(uint32 flags, _Out_ uint32_t* paths, _Out_ uint32_t* modes)'),
      query: user32.func('long __stdcall QueryDisplayConfig(uint32 flags, _Inout_ uint32_t* paths, _Out_ uint8_t* pathArray, _Inout_ uint32_t* modes, _Out_ uint8_t* modeArray, void* topology)'),
      deviceInfo: user32.func('long __stdcall DisplayConfigGetDeviceInfo(_Inout_ uint8_t* request)'),
      localFree: kernel32.func('void* __stdcall LocalFree(void* mem)'),
      add: mscms && optional(() => mscms.func('long __stdcall ColorProfileAddDisplayAssociation(int scope, const char16_t* name, RAIDOS_COLOR_LUID adapter, uint32 sourceId, int setAsDefault, int advancedColor)')),
      setDefault: mscms && optional(() => mscms.func('long __stdcall ColorProfileSetDisplayDefaultAssociation(int scope, const char16_t* name, int type, int subType, RAIDOS_COLOR_LUID adapter, uint32 sourceId)')),
      remove: mscms && optional(() => mscms.func('long __stdcall ColorProfileRemoveDisplayAssociation(int scope, const char16_t* name, RAIDOS_COLOR_LUID adapter, uint32 sourceId, int advancedColor)')),
      getDefault: mscms && optional(() => mscms.func('long __stdcall ColorProfileGetDisplayDefault(int scope, RAIDOS_COLOR_LUID adapter, uint32 sourceId, int type, int subType, _Out_ void** name)')),
    }
  } catch {
    api = null
  }
  return api
}

/** Windows can switch colour profiles of a monitor here (Windows 10 2004 or newer). */
export const profilesAvailable = () => Boolean(load()?.add && load()?.setDefault && load()?.remove)

function request(kind: number, size: number, adapter: { low: number; high: number }, id: number): Buffer | null {
  const found = load()
  if (!found) return null
  const buffer = Buffer.alloc(size)
  buffer.writeUInt32LE(kind, 0)
  buffer.writeUInt32LE(size, 4)
  buffer.writeUInt32LE(adapter.low >>> 0, 8)
  buffer.writeInt32LE(adapter.high, 12)
  buffer.writeUInt32LE(id >>> 0, 16)
  return found.deviceInfo(buffer) === 0 ? buffer : null
}

/** The active monitors with what their colour mode is now (QueryDisplayConfig). */
export function colorDisplays(): ColorDisplay[] {
  const found = load()
  if (!found) return []
  const ACTIVE = 2
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const paths = new Uint32Array(1), modes = new Uint32Array(1)
    if (found.bufferSizes(ACTIVE, paths, modes) !== 0) return []
    const pathArray = Buffer.alloc(paths[0]! * 72), modeArray = Buffer.alloc(modes[0]! * 64)
    const status = found.query(ACTIVE, paths, pathArray, modes, modeArray, null)
    if (status === 122) continue
    if (status !== 0) return []
    const list: ColorDisplay[] = []
    for (let index = 0; index < paths[0]!; index += 1) {
      const at = index * 72
      const sourceAdapter = { low: pathArray.readUInt32LE(at), high: pathArray.readInt32LE(at + 4) }
      const sourceId = pathArray.readUInt32LE(at + 8)
      const targetAdapter = { low: pathArray.readUInt32LE(at + 20), high: pathArray.readInt32LE(at + 24) }
      const targetId = pathArray.readUInt32LE(at + 28)
      const name = request(1, 84, sourceAdapter, sourceId)
      if (!name) continue
      const source = name.toString('utf16le', 20, 84).split('\0')[0]!
      const color2 = request(15, 36, targetAdapter, targetId)
      const color = color2 ?? request(9, 32, targetAdapter, targetId)
      const advancedColor = color ? (color.readUInt32LE(20) & 2) !== 0 : false
      // Windows 11 24H2 tells HDR from automatic colour management; before it, advanced colour on a monitor is HDR
      const hdr = color2 ? color2.readUInt32LE(32) === 2 : advancedColor
      const white = request(11, 24, targetAdapter, targetId)
      const raw = white ? white.readUInt32LE(20) : 0
      list.push({ source, adapter: targetAdapter, sourceId, hdr, advancedColor, sdrWhiteNits: raw >= 1000 && raw <= 12500 ? raw * 80 / 1000 : 200 })
    }
    return list
  }
  return []
}

export const colorFolder = () => join(systemDirectory(), 'spool', 'drivers', 'color')

/** The profile's name for this monitor and step: «RaidOS_Bank_DISPLAY2_07.icm». */
export function bankName(source: string, index: number) {
  const tag = source.replace(/[^A-Za-z0-9]/g, '') || 'DISP'
  return `${PREFIX}${tag}_${String(index).padStart(2, '0')}.icm`
}

/** The profiles are made and this account may rewrite them. */
export function bankReady(source: string, folder = colorFolder()) {
  for (let index = 0; index < BANK_COUNT; index += 1) if (!existsSync(join(folder, bankName(source, index)))) return false
  try {
    for (const index of [0, BANK_COUNT - 1]) closeSync(openSync(join(folder, bankName(source, index)), 'r+'))
    return true
  } catch {
    return false
  }
}

/** The steps of a preset: the game as it is … the preset in full. */
export function presetBank(tables: ScreenTables): (index: number) => ScreenTables {
  return (index) => weakerTables(tables, index / (BANK_COUNT - 1))
}

/** Writes the bank's files into `folder` (the colour folder once set up, a temporary one for the first setup). */
export function writeBank(folder: string, display: Pick<ColorDisplay, 'source' | 'hdr' | 'sdrWhiteNits'>, step: (index: number) => ScreenTables, vibrance?: number, from = 0, to = BANK_COUNT) {
  mkdirSync(folder, { recursive: true })
  for (let index = from; index < to; index += 1) {
    const profile = buildProfile(step(index), { hdr: display.hdr, sdrWhiteNits: display.sdrWhiteNits, vibrance: index ? vibrance : undefined, description: `Raid OS ${display.hdr ? 'HDR' : 'ACM'} #${String(index).padStart(2, '0')}` })
    writeFileSync(join(folder, bankName(display.source, index)), profile)
  }
}

/** Our profiles in the colour folder (any monitor), for removing them. */
export function bankFiles(folder = colorFolder()) {
  try { return readdirSync(folder).filter((name) => name.startsWith(PREFIX) && name.endsWith('.icm')) } catch { return [] }
}

const subType = (display: ColorDisplay) => display.hdr ? SUBTYPE_EXTENDED : SUBTYPE_STANDARD

/** The monitor's default profile now (its own, before ours), or null. */
export function currentDefault(display: ColorDisplay): string | null {
  const found = load()
  if (!found?.getDefault) return null
  const out = [null] as unknown[]
  try {
    if ((found.getDefault(SCOPE_CURRENT_USER, display.adapter, display.sourceId, TYPE_ICC, subType(display), out) as number) < 0 || !out[0]) return null
    const name = String(found.koffi.decode(out[0], 'char16_t', -1))
    found.localFree(out[0])
    return name || null
  } catch {
    return null
  }
}

/** Makes step `index` the monitor's profile; false when Windows refused. */
export function showStep(display: ColorDisplay, index: number): boolean {
  const found = load()
  if (!found?.add || !found.setDefault) return false
  const name = bankName(display.source, index)
  found.add(SCOPE_CURRENT_USER, name, display.adapter, display.sourceId, 0, display.hdr ? 1 : 0)
  if ((found.setDefault(SCOPE_CURRENT_USER, name, TYPE_ICC, subType(display), display.adapter, display.sourceId) as number) >= 0) return true
  // Windows may drop associations when the display mode changes: associate again as the default
  return (found.add(SCOPE_CURRENT_USER, name, display.adapter, display.sourceId, 1, display.hdr ? 1 : 0) as number) >= 0
}

/**
 * The monitor as it was: its own profile back as the default, or — when it had none of its own — ours taken off, which
 * gives Windows' own HDR / colour management back.
 */
export function restoreDisplayProfile(display: ColorDisplay, previous: string | null) {
  const found = load()
  if (!found?.remove) return
  try {
    if (previous && !previous.startsWith(PREFIX) && found.setDefault) found.setDefault(SCOPE_CURRENT_USER, previous, TYPE_ICC, subType(display), display.adapter, display.sourceId)
    for (let index = 0; index < BANK_COUNT; index += 1) found.remove(SCOPE_CURRENT_USER, bankName(display.source, index), display.adapter, display.sourceId, display.hdr ? 1 : 0)
  } catch { /* Windows keeps what it has */ }
}

/**
 * The PowerShell for the one-time setup, run as administrator (optimizer.ts elevatedRunner): the bank made by the app in a
 * temporary folder is copied into Windows' colour folder and the player's account may rewrite it later. `remove`: our
 * profiles go from the colour folder instead.
 */
export function setupScript(from: string, files: string[], userSid: string, remove = false) {
  const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`
  const folder = quoted(colorFolder())
  if (remove) return `foreach ($name in @(${files.map(quoted).join(',')})) { Remove-Item -LiteralPath (Join-Path ${folder} $name) -Force -ErrorAction SilentlyContinue }\n$result.done = $true`
  return [
    `$sid = New-Object System.Security.Principal.SecurityIdentifier(${quoted(userSid)})`,
    `foreach ($name in @(${files.map(quoted).join(',')})) {`,
    `  $target = Join-Path ${folder} $name`,
    `  Copy-Item -LiteralPath (Join-Path ${quoted(from)} $name) -Destination $target -Force`,
    `  $acl = Get-Acl -LiteralPath $target`,
    `  $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sid, 'Modify', 'Allow')))`,
    `  Set-Acl -LiteralPath $target -AclObject $acl`,
    '}',
    '$result.done = $true',
  ].join('\n')
}
