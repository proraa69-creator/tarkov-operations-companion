/**
 * «Админ панель» for macOS (owner, 30.11.2026: «сделать приложение для Mac OS, админ панель. Вот как у нас для iPhone админ
 * панель, только адаптирую ее под Mac. Все функции, статистика, проверка отчетов, чаты»).
 *
 * The same standalone admin app as the iPhone one (src/admin/main.tsx → AdminStandaloneApp, built by `npm run build:admin`
 * into dist-admin), in an Electron window. The page is served as https://localhost/: the server already lets that origin
 * in (the Android app's, server/src/app.ts DEFAULT_WEB_ORIGINS), so the panel talks to https://raidos.app with the owner's
 * own session and nothing on the server changes. Every other https request goes out as it is.
 *
 * macOS habits: closing the window keeps the app in the Dock (a click brings it back), one copy runs at a time, links to
 * other sites open in the browser, the standard menus give copy / paste and Cmd+R.
 */
const { app, BrowserWindow, Menu, shell } = require('electron')
const path = require('node:path')
const { PAGE_URL, isOwnPage, serve } = require('./serve.cjs')

const ROOT = path.join(__dirname, '..', 'dist-admin')
let win = null

function createWindow() {
  win = new BrowserWindow({
    width: 1120,
    height: 860,
    minWidth: 420,
    minHeight: 600,
    title: 'Админ панель',
    backgroundColor: '#060807',
    titleBarStyle: 'hiddenInset',
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  })
  win.once('ready-to-show', () => win.show())
  // Links to other sites (a player's page, raidos.app, a payment) open in the browser, never inside the panel.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url) && !isOwnPage(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (isOwnPage(url)) return
    event.preventDefault()
    if (/^https?:/i.test(url)) void shell.openExternal(url)
  })
  win.on('closed', () => { win = null })
  void win.loadURL(PAGE_URL)
}

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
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
    { role: 'windowMenu' },
  ]))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.setName('Админ панель')
  // The app's name goes into the User-Agent, and a header takes Latin-1 only: with «Админ панель» there the page's first
  // request failed in serve.cjs and the window stayed black (owner's Mac, 30.11.2026). The header gets a Latin name.
  app.userAgentFallback = app.userAgentFallback
    .split(`${app.getName()}/${app.getVersion()}`).join(`RaidOSAdmin/${app.getVersion()}`)
    .replace(/[^\x20-\x7e]/g, '')
  app.on('second-instance', () => {
    if (!win) return createWindow()
    if (win.isMinimized()) win.restore()
    win.focus()
  })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
  app.on('activate', () => { if (!win) createWindow() })
  app.whenReady().then(() => {
    serve(ROOT)
    menu()
    createWindow()
  })
}
