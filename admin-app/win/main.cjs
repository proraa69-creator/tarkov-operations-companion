/**
 * «Админ панель» for Windows (owner, 01.12.2026: «сделай мне такое же админ приложение как и на Mac сделай что бы
 * появлялись уведомления справа сверху, в стиле макбука и звуки как на маке»).
 *
 * The same standalone admin page as the Mac app (dist-admin, served as https://localhost/ by ../mac/serve.cjs, so the
 * server lets it in unchanged). Notifications are not Windows toasts: the page hands them to this shell (preload.cjs),
 * and banners.cjs shows each as a macOS-style banner in the top right corner of the screen, with its own sound.
 *
 * Windows habits: closing the window keeps the app in the tray (the notifications keep coming), one copy runs at a
 * time, links to other sites open in the browser, Ctrl+R reloads.
 */
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { PAGE_URL, isOwnPage, serve } = require('../mac/serve.cjs')
const banners = require('./banners.cjs')

const ROOT = path.join(__dirname, '..', 'dist-admin')
const ICON = path.join(__dirname, '..', 'mac', 'icon.png')
const BACKGROUND = '#060807'

let win = null
let tray = null
// Quitting for real (the tray's «Выход»): the window closes instead of hiding.
let quitting = false

// ---- settings: the sound switch, kept between starts --------------------------------------------------------------
const settingsFile = () => path.join(app.getPath('userData'), 'admin-settings.json')
function readSettings() {
  try { return { sound: true, trayHintShown: false, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) } } catch { return { sound: true, trayHintShown: false } }
}
let settings = null
function saveSettings(patch) {
  settings = { ...settings, ...patch }
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings)) } catch { /* read-only profile: the switch lasts this run */ }
}

// ---- the window ----------------------------------------------------------------------------------------------------
function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  win = new BrowserWindow({
    width: Math.min(1512, Math.round(width * 0.86)),
    height: Math.min(982, Math.round(height * 0.92)),
    center: true,
    minWidth: 420,
    minHeight: 600,
    title: 'Админ панель',
    icon: ICON,
    backgroundColor: BACKGROUND,
    // No title bar: the panel's own top bar is the window's (src/admin/adminStandalone.css, data-admin-win); Windows draws
    // only its three buttons over the top right corner.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: BACKGROUND, symbolColor: '#aeb8b2', height: 34 },
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      // Timers at full pace while the window is in the tray: payments, reports and chats keep being noticed.
      backgroundThrottling: false,
    },
  })
  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url) && !isOwnPage(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (isOwnPage(url)) return
    event.preventDefault()
    if (/^https?:/i.test(url)) void shell.openExternal(url)
  })
  win.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    win.hide()
    if (!settings.trayHintShown) {
      saveSettings({ trayHintShown: true })
      banners.show({ title: 'Админ панель работает', body: 'Окно закрыто, уведомления будут приходить. Открыть — значок в трее рядом с часами.', kind: 'info', sound: false, onClick: showWindow })
    }
  })
  win.on('closed', () => { win = null })
  // «?win»: the page knows it is the Windows app (room for the window buttons, src/admin/main.tsx).
  void win.loadURL(`${PAGE_URL}?win`)
}

function showWindow() {
  if (!win) return createWindow()
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function openReport(reportId) {
  showWindow()
  if (reportId && win) win.webContents.send('admin:open-report', reportId)
}

// ---- the page's notifications --------------------------------------------------------------------------------------
const KINDS = new Set(['payment', 'attempt', 'chat', 'report', 'account', 'info'])
ipcMain.on('admin:notify', (event, notice) => {
  if (!win || event.sender !== win.webContents || !notice || typeof notice !== 'object') return
  const title = String(notice.title ?? '').slice(0, 200)
  const body = String(notice.body ?? '').slice(0, 600)
  const kind = KINDS.has(notice.kind) ? notice.kind : 'info'
  const reportId = Number.isSafeInteger(notice.reportId) && notice.reportId > 0 ? notice.reportId : undefined
  if (!title) return
  banners.show({ title, body, kind, sound: settings.sound, onClick: () => openReport(reportId) })
})

function testNotification() {
  banners.show({ title: 'Raid OS · Новая оплата', body: '+300 ₽ · 1 месяц · проверка уведомления', kind: 'payment', sound: settings.sound, onClick: showWindow })
}

// ---- tray and menu -------------------------------------------------------------------------------------------------
function trayMenu() {
  return Menu.buildFromTemplate([
    { label: 'Открыть админ панель', click: showWindow },
    { type: 'separator' },
    { label: 'Проверить уведомление', click: testNotification },
    { label: 'Звук уведомлений', type: 'checkbox', checked: settings.sound, click: (item) => { saveSettings({ sound: item.checked }); tray.setContextMenu(trayMenu()) } },
    { type: 'separator' },
    { label: 'Выход', click: () => { quitting = true; app.quit() } },
  ])
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16, quality: 'best' }))
  tray.setToolTip('Админ панель Raid OS')
  tray.setContextMenu(trayMenu())
  tray.on('click', showWindow)
}

/** Hidden: only for its keys (Ctrl+R, Ctrl+C / V, zoom). */
function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'editMenu' },
    {
      label: 'Вид',
      submenu: [
        { role: 'reload', label: 'Обновить' },
        { role: 'forceReload', label: 'Обновить полностью' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Обычный размер' },
        { role: 'zoomIn', label: 'Крупнее' },
        { role: 'zoomOut', label: 'Мельче' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Во весь экран' },
      ],
    },
  ]))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.setName('Админ панель')
  app.setAppUserModelId('com.raidos.adminpanel.win')
  // The header takes Latin-1 only (the Mac app's black window, 30.11.2026): a Latin name in the User-Agent.
  app.userAgentFallback = app.userAgentFallback
    .replace(/\(KHTML, like Gecko\) .*? Chrome\//, `(KHTML, like Gecko) RaidOSAdmin/${app.getVersion()} Chrome/`)
    .replace(/[^\x20-\x7e]/g, '')
  app.on('second-instance', showWindow)
  app.on('before-quit', () => { quitting = true })
  // The tray keeps the app: closing the window never quits it.
  app.on('window-all-closed', () => {})
  app.whenReady().then(() => {
    settings = readSettings()
    serve(ROOT)
    menu()
    createTray()
    createWindow()
  })
}
