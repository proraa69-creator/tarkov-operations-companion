/**
 * Notification banners in the style of macOS (owner, 01.12.2026: «уведомления справа сверху, в стиле макбука и звуки
 * как на маке»; «уведомления должны быть прозрачные стеклянные»): each is a small window of its own in the top right
 * corner of the main screen. It slides in from the right with a sound (banner.html), stays 6 s (longer while the mouse
 * is on it) and slides out; a new one comes on top and pushes the earlier ones down, four at most.
 *
 * Glass: Windows 10 cannot blur what lies under a window, so just before a banner comes the screen under the banners'
 * corner is taken once (in memory only) and each banner shows its own part of it blurred, under a light tint. The
 * banners themselves are left out of every screen capture (setContentProtection): out of that picture, and out of
 * the owner's screenshots and streams too — a payer's e-mail never shows there.
 *
 * A banner never takes the focus (a game or a text being typed keeps it) and never shows in the taskbar.
 */
const { BrowserWindow, desktopCapturer, ipcMain, screen } = require('electron')
const path = require('node:path')

// The window is larger than the card by its shadow (banner.html: 14 px around, the card 74 px high): 10 px between cards.
const WIDTH = 400
const HEIGHT = 110
const GAP = -26
const EDGE = 4
const MAX = 4
// The screen picture reaches this far around the banners: the blur near a card's edge has something to blur.
const MARGIN = 60

/** Newest first. */
const shown = []
/** The screen under the banners' corner: { url, rect } in screen coordinates, or null when it could not be taken. */
let backdrop = null

function slot(index) {
  const area = screen.getPrimaryDisplay().workArea
  return { x: area.x + area.width - WIDTH - EDGE, y: area.y + EDGE + index * (HEIGHT + GAP), width: WIDTH, height: HEIGHT }
}

/** Where every banner may stand, with MARGIN around, inside the screen. */
function corner(display) {
  const first = slot(0)
  const last = slot(MAX)
  const { x, y, width, height } = display.bounds
  const left = Math.max(x, first.x - MARGIN)
  const top = Math.max(y, first.y - MARGIN)
  const right = Math.min(x + width, first.x + WIDTH + MARGIN)
  const bottom = Math.min(y + height, last.y + HEIGHT + MARGIN)
  return { x: left, y: top, width: right - left, height: bottom - top }
}

async function takeBackdrop() {
  const display = screen.getPrimaryDisplay()
  const rect = corner(display)
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) },
    })
    const source = sources.find((item) => item.display_id === String(display.id)) ?? sources[0]
    const picture = source?.thumbnail
    if (!picture || picture.isEmpty()) return null
    const scale = picture.getSize().width / display.size.width
    const part = picture.crop({
      x: Math.round((rect.x - display.bounds.x) * scale),
      y: Math.round((rect.y - display.bounds.y) * scale),
      width: Math.round(rect.width * scale),
      height: Math.round(rect.height * scale),
    })
    return { url: `data:image/jpeg;base64,${part.toJPEG(86).toString('base64')}`, rect }
  } catch {
    return null
  }
}

/** The banner's part of the picture: where the corner's picture lies from the window's top left. */
function place(banner, bounds = banner.window.getBounds()) {
  if (!backdrop || banner.window.isDestroyed()) return
  banner.window.webContents.send('banner:place', { x: backdrop.rect.x - bounds.x, y: backdrop.rect.y - bounds.y })
}

function sendBackdrop(banner) {
  if (banner.window.isDestroyed()) return
  banner.window.webContents.send('banner:backdrop', backdrop && { url: backdrop.url, width: backdrop.rect.width, height: backdrop.rect.height })
  place(banner)
}

/** The earlier banners glide to their new places (setBounds animates on macOS only); the glass goes with them. */
function arrange() {
  shown.forEach((banner, index) => {
    if (banner.window.isDestroyed()) return
    const from = banner.window.getBounds()
    const to = slot(index)
    clearInterval(banner.glide)
    if (from.y === to.y && from.x === to.x) return
    const started = Date.now()
    banner.glide = setInterval(() => {
      if (banner.window.isDestroyed()) return clearInterval(banner.glide)
      const t = Math.min(1, (Date.now() - started) / 220)
      const ease = 1 - (1 - t) ** 3
      const bounds = { ...to, y: Math.round(from.y + (to.y - from.y) * ease) }
      banner.window.setBounds(bounds)
      place(banner, bounds)
      if (t === 1) clearInterval(banner.glide)
    }, 12)
  })
}

function remove(window) {
  const index = shown.findIndex((banner) => banner.window === window)
  if (index < 0) return
  clearInterval(shown[index].glide)
  shown.splice(index, 1)
  if (!window.isDestroyed()) window.destroy()
  arrange()
}

const owner = (event) => shown.find((banner) => !banner.window.isDestroyed() && banner.window.webContents === event.sender)

ipcMain.on('banner:click', (event) => {
  const banner = owner(event)
  if (!banner) return
  banner.onClick?.()
  banner.window.webContents.send('banner:leave')
})
ipcMain.on('banner:gone', (event) => { const banner = owner(event); if (banner) remove(banner.window) })

// One after another: each takes the screen as it is just before it comes.
let queue = Promise.resolve()

/**
 * @param {{ title: string, body: string, kind: string, sound: boolean, onClick?: () => void }} notice
 */
function show(notice) {
  queue = queue.then(() => open(notice)).catch(() => {})
}

async function open(notice) {
  backdrop = await takeBackdrop()
  const window = new BrowserWindow({
    ...slot(0),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'banner-preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
    },
  })
  window.setContentProtection(true)
  window.setAlwaysOnTop(true, 'screen-saver')
  window.setVisibleOnAllWorkspaces(true)
  const banner = { window, onClick: notice.onClick, glide: null }
  shown.unshift(banner)
  // The fifth and older leave on their own.
  shown.slice(MAX).forEach((old) => { if (!old.window.isDestroyed()) old.window.webContents.send('banner:leave') })
  // The ones already shown take the new picture too: what lay under them may have changed.
  shown.slice(1).forEach(sendBackdrop)
  arrange()
  window.webContents.once('did-finish-load', () => {
    sendBackdrop(banner)
    if (!window.isDestroyed()) window.showInactive()
  })
  window.on('closed', () => remove(window))
  await window.loadFile(path.join(__dirname, 'banner.html'), {
    query: { title: notice.title, body: notice.body, kind: notice.kind, sound: notice.sound ? '1' : '0' },
  })
}

module.exports = { show }
