import { createRequire } from 'node:module'

import { bindGameWindowApi, createGameSightings, createGameWindowCheck, GAME_CLASS, GAME_TITLE, type GameWindowInfo, type KoffiLibrary } from './gameWindow.js'
import { processElevated } from '../windowsSystem.js'

const require = createRequire(import.meta.url)

type Koffi = {
  load: (name: string) => { func: (signature: string) => (...args: unknown[]) => unknown }
  as: (value: unknown, type: string) => unknown
  decode: (value: unknown, type: string) => unknown
  struct: (name: string, fields: Record<string, string>) => unknown
  address: (pointer: unknown) => bigint
}

let api: {
  notificationState: (out: Int32Array) => number
  foreground: () => unknown
  windowText: (hwnd: unknown, buffer: Uint16Array, size: number) => number
  keyState: (key: number) => number
  shellExecute: ((hwnd: unknown, verb: string, file: string, params: string, dir: string | null, show: number) => number | bigint) | null
  /** Lets the single-instance message through (allowSecondStartMessages). */
  secondStart: ((dataFolder: string) => boolean) | null
  gdi: Gdi | null
  windows: Windows | null
  /** Which window is the game's (gameWindow.ts). */
  gameWindow: ((hwnd: unknown) => GameWindowInfo | null) | null
  /** Putting a window in front from the background (bringWindowForward). */
  front: Front | null
  address: (pointer: unknown) => bigint
} | null | undefined

interface Windows {
  find: (className: string | null, title: string | null) => unknown
  minimized: (hwnd: unknown) => boolean
  visible: (hwnd: unknown) => boolean
  clientRect: (hwnd: unknown, rect: Record<string, number>) => boolean
  clientToScreen: (hwnd: unknown, point: Record<string, number>) => boolean
  fromPoint: (point: { x: number; y: number }) => unknown
  ancestor: (hwnd: unknown, flags: number) => unknown
  address: (pointer: unknown) => bigint
}

interface Front {
  windowThread: (hwnd: unknown, pid: null) => number
  currentThread: () => number
  attach: (attach: number, to: number, on: boolean) => boolean
  setForeground: (hwnd: unknown) => boolean
  toTop: (hwnd: unknown) => boolean
  isWindow: (hwnd: unknown) => boolean
  fromHandle: (handle: Buffer) => unknown
  windowRect: (hwnd: unknown, rect: Record<string, number>) => boolean
  minimized: (hwnd: unknown) => boolean
  show: (hwnd: unknown, command: number) => boolean
  setCursor: (x: number, y: number) => boolean
}

interface Gdi {
  getDC: (hwnd: unknown) => unknown
  releaseDC: (hwnd: unknown, dc: unknown) => number
  createCompatibleDC: (dc: unknown) => unknown
  createCompatibleBitmap: (dc: unknown, width: number, height: number) => unknown
  selectObject: (dc: unknown, object: unknown) => unknown
  bitBlt: (dc: unknown, x: number, y: number, width: number, height: number, source: unknown, sx: number, sy: number, rop: number) => boolean
  stretchBlt: ((dc: unknown, x: number, y: number, width: number, height: number, source: unknown, sx: number, sy: number, sw: number, sh: number, rop: number) => boolean) | null
  stretchMode: ((dc: unknown, mode: number) => number) | null
  getDIBits: (dc: unknown, bitmap: unknown, start: number, lines: number, bits: Uint8Array, info: Record<string, number>, usage: number) => number
  deleteObject: (object: unknown) => boolean
  deleteDC: (dc: unknown) => boolean
}
/** Why the Windows functions could not be loaded (shown on the Mini Map page); empty when they work. */
let loadError = ''

function win32() {
  if (api !== undefined) return api
  try {
    if (process.platform !== 'win32') throw new Error('not windows')
    const koffi = require('koffi') as Koffi
    const user32 = koffi.load('user32.dll')
    const shell32 = koffi.load('shell32.dll')
    const optional = <T>(load: () => T) => { try { return load() } catch { return null } }
    api = {
      notificationState: shell32.func('long __stdcall SHQueryUserNotificationState(_Out_ int32_t* pquns)') as (out: Int32Array) => number,
      foreground: user32.func('void* __stdcall GetForegroundWindow()') as () => unknown,
      keyState: user32.func('short __stdcall GetAsyncKeyState(int vKey)') as (key: number) => number,
      windowText: user32.func('int __stdcall GetWindowTextW(void* hWnd, _Out_ uint16_t* lpString, int nMaxCount)') as (hwnd: unknown, buffer: Uint16Array, size: number) => number,
      shellExecute: optional(() => shell32.func('intptr_t __stdcall ShellExecuteW(void* hwnd, const char16_t* lpOperation, const char16_t* lpFile, const char16_t* lpParameters, const char16_t* lpDirectory, int nShowCmd)') as (hwnd: unknown, verb: string, file: string, params: string, dir: string | null, show: number) => number | bigint),
      secondStart: optional(() => {
        const find = user32.func('void* __stdcall FindWindowExW(void* hWndParent, void* hWndChildAfter, const char16_t* lpszClass, const char16_t* lpszWindow)')
        const filter = user32.func('bool __stdcall ChangeWindowMessageFilterEx(void* hwnd, uint32 message, uint32 action, void* pChangeFilterStruct)')
        const HWND_MESSAGE = koffi.as(-3, 'void*')
        return (dataFolder: string) => {
          const window = find(HWND_MESSAGE, null, 'Chrome_MessageWindow', dataFolder)
          return Boolean(window) && filter(window, WM_COPYDATA, MSGFLT_ALLOW, null) === true
        }
      }),
      gdi: optional(() => {
        const gdi32 = koffi.load('gdi32.dll')
        // BITMAPINFOHEADER plus room for the colour masks GetDIBits may write after it.
        koffi.struct('BITMAPINFO_EX', {
          biSize: 'uint32', biWidth: 'int32', biHeight: 'int32', biPlanes: 'uint16', biBitCount: 'uint16', biCompression: 'uint32',
          biSizeImage: 'uint32', biXPelsPerMeter: 'int32', biYPelsPerMeter: 'int32', biClrUsed: 'uint32', biClrImportant: 'uint32',
          mask0: 'uint32', mask1: 'uint32', mask2: 'uint32', mask3: 'uint32',
        })
        return {
          getDC: user32.func('void* __stdcall GetDC(void* hWnd)'),
          releaseDC: user32.func('int __stdcall ReleaseDC(void* hWnd, void* hDC)'),
          createCompatibleDC: gdi32.func('void* __stdcall CreateCompatibleDC(void* hdc)'),
          createCompatibleBitmap: gdi32.func('void* __stdcall CreateCompatibleBitmap(void* hdc, int cx, int cy)'),
          selectObject: gdi32.func('void* __stdcall SelectObject(void* hdc, void* h)'),
          bitBlt: gdi32.func('bool __stdcall BitBlt(void* hdc, int x, int y, int cx, int cy, void* hdcSrc, int x1, int y1, uint32 rop)'),
          stretchBlt: optional(() => gdi32.func('bool __stdcall StretchBlt(void* hdcDest, int xDest, int yDest, int wDest, int hDest, void* hdcSrc, int xSrc, int ySrc, int wSrc, int hSrc, uint32 rop)')),
          stretchMode: optional(() => gdi32.func('int __stdcall SetStretchBltMode(void* hdc, int mode)')),
          getDIBits: gdi32.func('int __stdcall GetDIBits(void* hdc, void* hbm, uint32 start, uint32 cLines, _Out_ uint8_t* lpvBits, _Inout_ BITMAPINFO_EX* lpbmi, uint32 usage)'),
          deleteObject: gdi32.func('bool __stdcall DeleteObject(void* ho)'),
          deleteDC: gdi32.func('bool __stdcall DeleteDC(void* hdc)'),
        } as unknown as Gdi
      }),
      windows: optional(() => {
        koffi.struct('RAIDOS_RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' })
        koffi.struct('RAIDOS_POINT', { x: 'int32', y: 'int32' })
        return {
          find: user32.func('void* __stdcall FindWindowW(const char16_t* lpClassName, const char16_t* lpWindowName)'),
          minimized: user32.func('bool __stdcall IsIconic(void* hWnd)'),
          visible: user32.func('bool __stdcall IsWindowVisible(void* hWnd)'),
          clientRect: user32.func('bool __stdcall GetClientRect(void* hWnd, _Out_ RAIDOS_RECT* lpRect)'),
          clientToScreen: user32.func('bool __stdcall ClientToScreen(void* hWnd, _Inout_ RAIDOS_POINT* lpPoint)'),
          fromPoint: user32.func('void* __stdcall WindowFromPoint(RAIDOS_POINT Point)'),
          ancestor: user32.func('void* __stdcall GetAncestor(void* hwnd, uint32 gaFlags)'),
          address: (pointer: unknown) => koffi.address(pointer),
        } as unknown as Windows
      }),
      front: optional(() => {
        const kernel32 = koffi.load('kernel32.dll')
        koffi.struct('RAIDOS_FRONT_RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' })
        return {
          windowRect: user32.func('bool __stdcall GetWindowRect(void* hWnd, _Out_ RAIDOS_FRONT_RECT* lpRect)'),
          minimized: user32.func('bool __stdcall IsIconic(void* hWnd)'),
          show: user32.func('bool __stdcall ShowWindow(void* hWnd, int nCmdShow)'),
          setCursor: user32.func('bool __stdcall SetCursorPos(int X, int Y)'),
          windowThread: user32.func('uint32 __stdcall GetWindowThreadProcessId(void* hWnd, void* lpdwProcessId)'),
          currentThread: kernel32.func('uint32 __stdcall GetCurrentThreadId()'),
          attach: user32.func('bool __stdcall AttachThreadInput(uint32 idAttach, uint32 idAttachTo, bool fAttach)'),
          setForeground: user32.func('bool __stdcall SetForegroundWindow(void* hWnd)'),
          toTop: user32.func('bool __stdcall BringWindowToTop(void* hWnd)'),
          isWindow: user32.func('bool __stdcall IsWindow(void* hWnd)'),
          fromHandle: (handle: Buffer) => koffi.decode(handle, 'void*'),
        } as unknown as Front
      }),
      gameWindow: optional(() => createGameWindowCheck(bindGameWindowApi(user32 as KoffiLibrary, optional(() => koffi.load('kernel32.dll') as KoffiLibrary), (pointer) => koffi.address(pointer)))),
      address: (pointer: unknown) => koffi.address(pointer),
    }
  } catch (error) {
    api = null
    loadError = process.platform === 'win32' ? (error instanceof Error ? error.message : String(error)) || 'unknown error' : ''
  }
  return api
}

/** Empty when the Windows functions (game window, key state, key presses) are available. */
export function nativeError() {
  win32()
  return loadError
}

/** When each game window was first seen in front (a window not seen before is a game start). */
const gameSince = createGameSightings()

/**
 * The window in front when it is the game's (gameWindow.ts: by its process EscapeFromTarkov.exe, else by its exact title
 * and Unity window class): its identity and when this game window was first seen in front — a window not seen before is
 * a new game start (the game was started, or started again). Null for any other window, and without the Windows functions.
 */
export function foregroundGame(): (GameWindowInfo & { since: number }) | null {
  const calls = win32()
  if (!calls?.gameWindow) return null
  try {
    const info = calls.gameWindow(calls.foreground())
    return info?.game ? { ...info, since: gameSince(info.id, Date.now()) } : null
  } catch {
    return null
  }
}

/** Whether the game's window is in front: hotkeys, the minimap, the quest scanner, item lookups, the Collector key. */
export function isTarkovForeground() {
  return foregroundGame() !== null
}

/** The window in front as a number (its handle); '' when none or unknown. Tells when the window in front changes. */
export function foregroundWindowKey() {
  const calls = win32()
  if (!calls) return ''
  try {
    const hwnd = calls.foreground()
    return hwnd ? String(calls.address(hwnd)) : ''
  } catch {
    return ''
  }
}

/** The window in front (an opaque handle for bringWindowForward), null when none or without the Windows functions. */
export function foregroundWindow(): unknown {
  try { return win32()?.foreground() || null } catch { return null }
}

/** Whether `window` (a BrowserWindow's getNativeWindowHandle()) is the window in front. */
export function isWindowInFront(handle: Buffer) {
  const calls = win32()
  if (!calls?.front) return false
  try {
    const front = calls.foreground()
    return Boolean(front) && calls.address(front) === calls.address(calls.front.fromHandle(handle))
  } catch {
    return false
  }
}

/**
 * Puts a window in front although this app is not (report 271, «Фокус на приложение»): Windows lets only the program in front
 * hand the foreground on, so the app joins the input of the window in front for that moment (AttachThreadInput), the way
 * a click on its window would. `target`: a BrowserWindow's getNativeWindowHandle() or a handle from foregroundWindow().
 * False when it did not happen (the window is gone, or Windows refused).
 */
export function bringWindowForward(target: Buffer | unknown): boolean {
  const calls = win32()
  const front = calls?.front
  if (!calls || !front) return false
  try {
    const hwnd = Buffer.isBuffer(target) ? front.fromHandle(target) : target
    if (!hwnd || !front.isWindow(hwnd)) return false
    // a minimised window (the game the player minimised himself) is restored first
    if (front.minimized(hwnd)) front.show(hwnd, SW_RESTORE)
    const before = calls.foreground()
    const theirs = before ? front.windowThread(before, null) : 0
    const ours = front.currentThread()
    const joined = Boolean(theirs) && theirs !== ours && front.attach(theirs, ours, true)
    try {
      front.setForeground(hwnd)
      front.toTop(hwnd)
    } finally {
      if (joined) front.attach(theirs, ours, false)
    }
    const now = calls.foreground()
    return Boolean(now) && calls.address(now) === calls.address(hwnd)
  } catch {
    return false
  }
}

const SW_RESTORE = 9

/** The game's window while the game runs, minimised or not (an opaque handle for bringWindowForward); null without it. */
export function gameWindowHandle(): unknown {
  const calls = win32()
  const windows = calls?.windows
  if (!calls?.gameWindow || !windows) return null
  try {
    const isGame = (hwnd: unknown) => Boolean(hwnd && calls.gameWindow?.(hwnd)?.game)
    const front = calls.foreground()
    if (isGame(front)) return front
    const found = windows.find(null, GAME_TITLE) || windows.find(GAME_CLASS, null)
    return found && isGame(found) ? found : null
  } catch {
    return null
  }
}

/**
 * The mouse to the middle of a window (owner, 01.12.2026: «два монитора… на левом игра, на правом приложение… курсор мыши должен
 * быть посередине приложения сразу автоматически… при переходе в игру… тоже»), in the screen's own pixels as Windows gives them.
 */
export function centerCursorOn(target: Buffer | unknown): boolean {
  const front = win32()?.front
  if (!front) return false
  try {
    const hwnd = Buffer.isBuffer(target) ? front.fromHandle(target) : target
    if (!hwnd || !front.isWindow(hwnd)) return false
    const rect = { left: 0, top: 0, right: 0, bottom: 0 }
    if (!front.windowRect(hwnd, rect) || rect.right <= rect.left || rect.bottom <= rect.top) return false
    return front.setCursor(Math.round((rect.left + rect.right) / 2), Math.round((rect.top + rect.bottom) / 2))
  } catch {
    return false
  }
}

const GA_ROOT = 2

/** Whether the game's window can be found and copied (visibleGameRect + captureScreenRegion). */
export function gameCaptureAvailable() {
  const calls = win32()
  return Boolean(calls?.windows && calls.gdi)
}

/**
 * The game's picture on screen (physical pixels) while the player can see it: the game in front, or its window open
 * and uncovered on another monitor (the app on one screen, the stash on the other). Null when it is minimised, covered
 * by another window (its picture would then be of that window — this app's own item list among them) or not running,
 * and when the Windows functions are unavailable.
 */
export function visibleGameRect(): { x: number; y: number; width: number; height: number } | null {
  const calls = win32()
  const windows = calls?.windows
  if (!calls || !windows) return null
  try {
    const isGame = (hwnd: unknown) => Boolean(hwnd && calls.gameWindow?.(hwnd)?.game)
    const front = calls.foreground()
    const inFront = isGame(front)
    // The game's window is «EscapeFromTarkov» of the Unity window class; whichever is found, its process decides (not Arena).
    const found = inFront ? front : windows.find(null, GAME_TITLE) || windows.find(GAME_CLASS, null)
    const hwnd = found && (inFront || isGame(found)) ? found : null
    if (!hwnd || windows.minimized(hwnd) || !windows.visible(hwnd)) return null
    const rect = { left: 0, top: 0, right: 0, bottom: 0 }
    const origin = { x: 0, y: 0 }
    if (!windows.clientRect(hwnd, rect) || !windows.clientToScreen(hwnd, origin)) return null
    const width = rect.right - rect.left, height = rect.bottom - rect.top
    if (width < 320 || height < 240) return null
    if (!inFront) {
      const game = windows.address(hwnd)
      for (const fx of [0.1, 0.5, 0.9]) {
        for (const fy of [0.1, 0.5, 0.9]) {
          const hit = windows.fromPoint({ x: Math.round(origin.x + width * fx), y: Math.round(origin.y + height * fy) })
          const root = hit ? windows.ancestor(hit, GA_ROOT) : null
          if (!root || windows.address(root) !== game) return null
        }
      }
    }
    return { x: origin.x, y: origin.y, width, height }
  } catch {
    return null
  }
}

export function isVirtualKeyDown(key: number) { return Boolean((win32()?.keyState(key) ?? 0) & 0x8000) }
/** Down now (0x8000) or pressed since the previous query (0x0001). */
export function wasVirtualKeyPressed(key: number) { return Boolean((win32()?.keyState(key) ?? 0) & 0x8001) }
export function nativeKeysAvailable() { return Boolean(win32()) }

/**
 * Whether this app runs with administrator rights; null when unknown. The BSG launcher starts the game
 * elevated, and Windows then hides the game's key state from, and drops key presses sent by, apps that are not.
 * By this process's token (IsUserAnAdmin), asked once in electron/windowsSystem.ts — boot.ts asks the same.
 */
export function isElevated(): boolean | null {
  return processElevated()
}

const WM_COPYDATA = 0x4a
const MSGFLT_ALLOW = 1

/**
 * Windows lets a process without administrator rights send nothing to a window of one that has them, and the app always
 * runs with them: a second start could neither tell it to come forward nor be told that it runs. This opens one message
 * on one window, the hidden window of Electron's single-instance lock, named after the data folder. Its handler only
 * brings the main window forward and reads nothing of what was sent (electron/main.ts). False when it could not be done:
 * a second start then still does not run beside this copy, it just cannot bring the window forward.
 */
export function allowSecondStartMessages(dataFolder: string) {
  try {
    return win32()?.secondStart?.(dataFolder) ?? false
  } catch {
    return false
  }
}

/** Starts `file` with administrator rights (the Windows consent prompt). False when refused or unavailable. */
export function runElevated(file: string, params: string, dir: string) {
  const shellExecute = win32()?.shellExecute
  if (!shellExecute) return false
  try {
    return Number(shellExecute(null, 'runas', file, params, dir || null, 1)) > 32
  } catch {
    return false
  }
}

/**
 * How Windows sees the foreground full-screen app (SHQueryUserNotificationState):
 * - `exclusive`: a Direct3D exclusive full-screen game. It hides from screen copies (they come out black), so the item
 *   lookup does not read it.
 * - `fullscreen`: a borderless / optimized full-screen app: the screen around the cursor can be read.
 * - `normal`: nothing full-screen in front.
 */
export type DisplayMode = 'exclusive' | 'fullscreen' | 'normal' | 'unknown'

export function foregroundDisplayMode(): DisplayMode {
  const calls = win32()
  if (!calls) return 'unknown'
  try {
    const out = new Int32Array(1)
    if (calls.notificationState(out) !== 0) return 'unknown'
    const state = out[0]
    if (state === 3) return 'exclusive'
    if (state === 2 || state === 4) return 'fullscreen'
    return 'normal'
  } catch {
    return 'unknown'
  }
}

const SRCCOPY = 0x00cc0020

/**
 * A copy of a screen area (physical pixels) as top-down BGRA — a few milliseconds, against hundreds for a
 * full-screen desktopCapturer grab. Reads the composed desktop only; nothing touches the game process.
 * Null when unavailable (not Windows) or when Windows refused.
 */
/**
 * A small copy of part of the screen (`outWidth`×`outHeight`, BGRA), for measuring its brightness a few times a second
 * («Подстройка под сцену», src/screen/sceneAdapt.ts): Windows shrinks it while copying, so only the small picture is read
 * back. Every n-th pixel (COLORONCOLOR), as the measuring grid itself samples. Null when it cannot be copied.
 */
export function captureScreenSample(x: number, y: number, width: number, height: number, outWidth: number, outHeight: number): { width: number; height: number; data: Uint8Array } | null {
  const gdi = win32()?.gdi
  if (!gdi?.stretchBlt || width <= 0 || height <= 0 || outWidth <= 0 || outHeight <= 0) return null
  const screenDC = gdi.getDC(null)
  if (!screenDC) return null
  const memoryDC = gdi.createCompatibleDC(screenDC)
  const bitmap = memoryDC ? gdi.createCompatibleBitmap(screenDC, outWidth, outHeight) : null
  const previous = memoryDC && bitmap ? gdi.selectObject(memoryDC, bitmap) : null
  try {
    if (!memoryDC || !bitmap) return null
    gdi.stretchMode?.(memoryDC, 3) // COLORONCOLOR
    if (!gdi.stretchBlt(memoryDC, 0, 0, outWidth, outHeight, screenDC, x, y, width, height, SRCCOPY)) return null
    gdi.selectObject(memoryDC, previous)
    const data = new Uint8Array(outWidth * outHeight * 4)
    const info = { biSize: 40, biWidth: outWidth, biHeight: -outHeight, biPlanes: 1, biBitCount: 32, biCompression: 0, biSizeImage: 0, biXPelsPerMeter: 0, biYPelsPerMeter: 0, biClrUsed: 0, biClrImportant: 0, mask0: 0, mask1: 0, mask2: 0, mask3: 0 }
    return gdi.getDIBits(memoryDC, bitmap, 0, outHeight, data, info, 0) === outHeight ? { width: outWidth, height: outHeight, data } : null
  } catch {
    return null
  } finally {
    if (bitmap) gdi.deleteObject(bitmap)
    if (memoryDC) gdi.deleteDC(memoryDC)
    gdi.releaseDC(null, screenDC)
  }
}

export function captureScreenRegion(x: number, y: number, width: number, height: number): { width: number; height: number; data: Uint8Array } | null {
  const gdi = win32()?.gdi
  if (!gdi || width <= 0 || height <= 0) return null
  const screenDC = gdi.getDC(null)
  if (!screenDC) return null
  const memoryDC = gdi.createCompatibleDC(screenDC)
  const bitmap = memoryDC ? gdi.createCompatibleBitmap(screenDC, width, height) : null
  const previous = memoryDC && bitmap ? gdi.selectObject(memoryDC, bitmap) : null
  try {
    // Plain SRCCOPY: CAPTUREBLT (layered windows too) hides and shows the cursor around every copy — the cursor flickered
    // with each scan — and only adds layered windows (other programs' overlays) to the picture.
    if (!memoryDC || !bitmap || !gdi.bitBlt(memoryDC, 0, 0, width, height, screenDC, x, y, SRCCOPY)) return null
    // GetDIBits wants the bitmap unselected.
    gdi.selectObject(memoryDC, previous)
    const data = new Uint8Array(width * height * 4)
    const info = { biSize: 40, biWidth: width, biHeight: -height, biPlanes: 1, biBitCount: 32, biCompression: 0, biSizeImage: 0, biXPelsPerMeter: 0, biYPelsPerMeter: 0, biClrUsed: 0, biClrImportant: 0, mask0: 0, mask1: 0, mask2: 0, mask3: 0 }
    const lines = gdi.getDIBits(memoryDC, bitmap, 0, height, data, info, 0)
    return lines === height ? { width, height, data } : null
  } catch {
    return null
  } finally {
    if (bitmap) gdi.deleteObject(bitmap)
    if (memoryDC) gdi.deleteDC(memoryDC)
    gdi.releaseDC(null, screenDC)
  }
}
