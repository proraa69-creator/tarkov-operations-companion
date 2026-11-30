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
const { app, BrowserWindow, Menu, Notification, screen, shell } = require('electron')
const path = require('node:path')
const { PAGE_URL, isOwnPage, serve } = require('./serve.cjs')

const ROOT = path.join(__dirname, '..', 'dist-admin')
let win = null
// Quitting for real (Cmd+Q, the Dock's «Завершить», an update): the window closes instead of hiding.
let quitting = false

function createWindow() {
  // The screen the panel opens on, as large as it is (owner, 30.11.2026: «под экран Mac'а 15-дюймового»): the work area
  // without the menu bar and the Dock, up to 1512 × 982.
  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  win = new BrowserWindow({
    width: Math.min(1512, width),
    height: Math.min(982, height),
    center: true,
    minWidth: 420,
    minHeight: 600,
    title: 'Админ панель',
    backgroundColor: '#060807',
    titleBarStyle: 'hiddenInset',
    show: false,
    // Timers at full pace while the window is hidden: the notifications of payments, reports and chats keep coming.
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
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
  // Closing the window hides it (owner, 30.11.2026: «прошла оплата… справа сверху появляется уведомление»): the page goes
  // on asking the server and the notifications keep coming. A click on the Dock icon or a notification brings it back.
  win.on('close', (event) => {
    if (quitting || process.platform !== 'darwin') return
    event.preventDefault()
    win.hide()
  })
  win.on('closed', () => { win = null })
  // «?mac»: the page knows it is the Mac app (room for the window buttons, src/admin/main.tsx).
  void win.loadURL(`${PAGE_URL}?mac`)
}

function showWindow() {
  if (!win) return createWindow()
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

/** «Проверить уведомление»: shows one at once, so the owner sees that macOS lets the panel's notifications through. */
function testNotification() {
  if (!Notification.isSupported()) return
  const shown = new Notification({ title: 'Raid OS · Админ панель', body: 'Уведомления работают: оплаты, отчёты и сообщения появятся здесь.' })
  shown.on('click', showWindow)
  shown.show()
}

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      role: 'appMenu',
      submenu: [
        { role: 'about', label: 'О программе' },
        { type: 'separator' },
        { label: 'Проверить уведомление', click: testNotification },
        { type: 'separator' },
        { role: 'hide', label: 'Скрыть' },
        { role: 'hideOthers', label: 'Скрыть остальные' },
        { role: 'unhide', label: 'Показать все' },
        { type: 'separator' },
        { role: 'quit', label: 'Завершить' },
      ],
    },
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
    .replace(/\(KHTML, like Gecko\) .*? Chrome\//, `(KHTML, like Gecko) RaidOSAdmin/${app.getVersion()} Chrome/`)
    .replace(/[^\x20-\x7e]/g, '')
  app.on('second-instance', showWindow)
  app.on('before-quit', () => { quitting = true })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
  app.on('activate', showWindow)
  app.whenReady().then(() => {
    serve(ROOT)
    menu()
    createWindow()
  })
}
