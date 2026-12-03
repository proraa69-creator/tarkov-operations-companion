const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('tarkovDesktop', {
  isDesktop: true,
  /** 'owner' | 'client' (electron/buildEdition.ts), fixed at build time. */
  edition: ipcRenderer.sendSync('app:edition') === 'owner' ? 'owner' : 'client',
  /** The server laptop (--server-mode in the owner build). */
  serverMode: ipcRenderer.sendSync('app:server-mode') === true,
  /** true: game data only through the server with a subscription (players' exe, docs/subscription-protection.md). */
  dataGateway: ipcRenderer.sendSync('app:data-gateway') === true,
  /** Paid game data cache, encrypted in the main process (electron/gameDataCache.ts); strings only. */
  dataCache: {
    get: (key) => ipcRenderer.invoke('data-cache:get', String(key)),
    set: (key, value, maxAgeMs) => ipcRenderer.invoke('data-cache:set', String(key), String(value), Number(maxAgeMs)),
  },
  serviceRequest: (method, path, body) => ipcRenderer.invoke('service:request', method, path, body),
  account: {
    status: () => ipcRenderer.invoke('account:status'),
    login: (email, password) => ipcRenderer.invoke('account:login', String(email), String(password)),
    loginConfirm: (challengeId, code) => ipcRenderer.invoke('account:login-confirm', String(challengeId ?? ''), String(code ?? '')),
    qrStart: () => ipcRenderer.invoke('account:qr-start'),
    qrPoll: () => ipcRenderer.invoke('account:qr-poll'),
    logout: () => ipcRenderer.invoke('account:logout'),
    phoneSignIn: (kind, challengeId, code, password) => ipcRenderer.invoke('account:phone-sign-in', kind === 'reset' ? 'reset' : 'login', String(challengeId ?? ''), String(code ?? ''), password === undefined ? undefined : String(password)),
    emailSignIn: (kind, challengeId, code, password) => ipcRenderer.invoke('account:email-sign-in', kind === 'reset' ? 'reset' : 'login', String(challengeId ?? ''), String(code ?? ''), password === undefined ? undefined : String(password)),
    register: (email, password, referralCode, country) => ipcRenderer.invoke('account:register', String(email ?? ''), String(password ?? ''), referralCode === undefined ? undefined : String(referralCode), country === undefined ? undefined : String(country)),
    registerConfirm: (challengeId, code) => ipcRenderer.invoke('account:register-confirm', String(challengeId ?? ''), String(code ?? '')),
    openWebsite: (page) => ipcRenderer.invoke('account:open-website', page === 'register' || page === 'admin' ? page : 'cabinet'),
    localServerStatus: () => ipcRenderer.invoke('local-server:status'),
    setLocalServerEnabled: (enabled) => ipcRenderer.invoke('local-server:set-enabled', Boolean(enabled)),
    tunnelStatus: () => ipcRenderer.invoke('tunnel:status'),
    setTunnel: (enabled) => ipcRenderer.invoke('tunnel:set', Boolean(enabled)),
    setNamedTunnel: (hostname, token) => ipcRenderer.invoke('tunnel:set-named', String(hostname ?? ''), String(token ?? '')),
    watchdogStatus: () => ipcRenderer.invoke('server-watchdog:status'),
    watchdogCheck: () => ipcRenderer.invoke('server-watchdog:check'),
    restartService: (service) => ipcRenderer.invoke('server-watchdog:restart', String(service)),
    onWatchdog: (onStatus, onAlert) => {
      const status = (_event, snapshot) => onStatus(snapshot)
      const alert = (_event, payload) => onAlert(payload)
      ipcRenderer.on('server-watchdog:status', status)
      ipcRenderer.on('server-watchdog:alert', alert)
      return () => { ipcRenderer.removeListener('server-watchdog:status', status); ipcRenderer.removeListener('server-watchdog:alert', alert) }
    },
    mobileLogin: () => ipcRenderer.invoke('account:mobile-login'),
    websiteUrl: () => ipcRenderer.invoke('account:website-url'),
    setServerUrl: (url) => ipcRenderer.invoke('account:set-server-url', String(url ?? '')),
  },
  owner: {
    payments: () => ipcRenderer.invoke('owner:payments'),
    setPayments: (settings) => ipcRenderer.invoke('owner:set-payments', settings),
    streamers: () => ipcRenderer.invoke('owner:streamers'),
    sms: () => ipcRenderer.invoke('owner:sms'),
    setSms: (settings) => ipcRenderer.invoke('owner:set-sms', settings),
    smsStatus: () => ipcRenderer.invoke('owner:sms-status'),
    sendTestSms: (phone) => ipcRenderer.invoke('owner:sms-test', String(phone ?? '')),
    email: () => ipcRenderer.invoke('owner:email'),
    setEmail: (settings) => ipcRenderer.invoke('owner:set-email', settings),
    emailStatus: () => ipcRenderer.invoke('owner:email-status'),
    sendTestEmail: (to) => ipcRenderer.invoke('owner:email-test', String(to ?? '')),
    inviteStreamer: (code) => ipcRenderer.invoke('owner:invite-streamer', String(code ?? '')),
    ownerEmails: () => ipcRenderer.invoke('owner:emails'),
    setOwnerEmails: (emails) => ipcRenderer.invoke('owner:set-emails', String(emails ?? '')),
    errorReports: () => ipcRenderer.invoke('owner:error-reports'),
    setErrorReports: (settings) => ipcRenderer.invoke('owner:set-error-reports', settings),
    testErrorReports: () => ipcRenderer.invoke('owner:error-reports-test'),
    serverUpdate: () => ipcRenderer.invoke('owner:server-update'),
    setServerUpdate: (settings) => ipcRenderer.invoke('owner:set-server-update', settings),
    checkServerUpdate: () => ipcRenderer.invoke('owner:server-update-check'),
    installServerUpdate: () => ipcRenderer.invoke('owner:server-update-install'),
    rollbackServerUpdate: () => ipcRenderer.invoke('owner:server-update-rollback'),
  },
  update: {
    status: () => ipcRenderer.invoke('update:status'),
    install: () => ipcRenderer.invoke('update:install'),
    download: () => ipcRenderer.invoke('update:download'),
    installerOffer: () => ipcRenderer.invoke('update:installer-offer'),
    installSetup: () => ipcRenderer.invoke('update:install-setup'),
    check: () => ipcRenderer.invoke('update:check'),
    settings: () => ipcRenderer.invoke('update:settings'),
    setSettings: (patch) => ipcRenderer.invoke('update:set-settings', patch),
    onStatus: (callback) => {
      const listener = (_event, status) => callback(status)
      ipcRenderer.on('update:status', listener)
      return () => ipcRenderer.removeListener('update:status', listener)
    },
  },
  autoFindAndScanLogs: (current) => ipcRenderer.invoke('logs:auto-find-and-scan', current),
  scanLogs: () => ipcRenderer.invoke('logs:select-and-scan'),
  logSearchReport: () => ipcRenderer.invoke('logs:search-report'),
  startWatchingLogs: (folder) => ipcRenderer.invoke('logs:start-watching', folder),
  setLogQuestIds: (mode, ids) => ipcRenderer.invoke('logs:set-quest-ids', String(mode), Array.isArray(ids) ? ids.map(String) : []),
  clearApplicationData: () => ipcRenderer.invoke('app:clear-data'),
  /** How the main process follows the Logs folder (electron/logWatcher.ts LogWatchState). */
  onLogWatchState: (callback) => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('logs:watch-state', listener)
    return () => ipcRenderer.removeListener('logs:watch-state', listener)
  },
  getLogWatchState: () => ipcRenderer.invoke('logs:watch-state'),
  onLogsUpdated: (callback) => {
    const listener = (_event, result) => callback(result)
    ipcRenderer.on('logs:updated', listener)
    return () => ipcRenderer.removeListener('logs:updated', listener)
  },
  getRaidState: () => ipcRenderer.invoke('game:get-raid-state'),
  onRaidStateChanged: (callback) => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('game:raid-state', listener)
    return () => ipcRenderer.removeListener('game:raid-state', listener)
  },
  saveProfileBackup: (json) => ipcRenderer.invoke('profile:save-backup', json),
  openProfileBackup: () => ipcRenderer.invoke('profile:open-backup'),
  getVersion: () => ipcRenderer.invoke('app:version'),
  /** Report 261: the window to the tray, «Автозапуск», the cross's question (electron/windowClose.ts). */
  windowPrefs: () => ipcRenderer.invoke('app:window-prefs'),
  setWindowPrefs: (patch) => ipcRenderer.invoke('app:set-window-prefs', patch),
  onCloseAsk: (callback) => subscribe('app:close-ask', () => callback()),
  closeAsked: () => ipcRenderer.send('app:close-asked'),
  answerClose: (action, remember) => ipcRenderer.invoke('app:close-answer', { action, remember: remember === true }),
  setTrayLabels: (labels) => ipcRenderer.send('app:tray-labels', { open: String(labels?.open ?? ''), quit: String(labels?.quit ?? '') }),
  notify: (title, body, icon, silent) => ipcRenderer.invoke('app:notify', String(title ?? ''), String(body ?? ''), icon, silent === true),
  confirm: (message, locale) => ipcRenderer.sendSync('app:confirm', String(message ?? ''), locale === 'en' ? 'en' : 'ru') === true,
  refreshPlayerProfile: (mode, accountId) => ipcRenderer.invoke('profile:refresh', mode, accountId),
  captureQuestFrame: (watch, detail) => ipcRenderer.invoke('quests:capture-frame', Boolean(watch), Boolean(detail)),
  systemBrief: () => ipcRenderer.invoke('system:brief'),
  captureQuestScreenshot: (after) => ipcRenderer.invoke('quests:read-screenshot', after),
  captureIdentityFrame: () => ipcRenderer.invoke('quests:capture-identity'),
  scanScreenText: (options) => ipcRenderer.invoke('collector:scan-screen', options === undefined ? undefined : { restart: Boolean(options && options.restart), names: Array.isArray(options && options.names) ? options.names.map(String) : undefined }),
  /** Alt + the wheel from the game steps the map's floors (electron/mapFloorWheel.ts): the map page turns it on and gets the steps. */
  mapFloorWheel: {
    enable: (on) => ipcRenderer.send('map:floor-wheel', on === true),
    onStep: (callback) => subscribe('map:floor-step', (payload) => callback(payload === -1 ? -1 : 1)),
  },
  /** «Настройка экрана» and «Оптимизировать компьютер» (electron/screenTuning). */
  screen: {
    state: () => ipcRenderer.invoke('screen:state'),
    update: (patch) => ipcRenderer.invoke('screen:update', patch),
    savePreset: (preset) => ipcRenderer.invoke('screen:save-preset', preset),
    deletePreset: (id) => ipcRenderer.invoke('screen:delete-preset', String(id ?? '')),
    renamePreset: (id, name) => ipcRenderer.invoke('screen:rename-preset', String(id ?? ''), String(name ?? '')),
    restorePresets: () => ipcRenderer.invoke('screen:restore-presets'),
    reorderPresets: (ids) => ipcRenderer.invoke('screen:reorder-presets', Array.isArray(ids) ? ids.map(String) : []),
    revertPreset: (id) => ipcRenderer.invoke('screen:revert-preset', String(id ?? '')),
    edit: (profile) => ipcRenderer.invoke('screen:edit', profile ?? null),
    frame: (kind) => ipcRenderer.invoke('screen:frame', kind === 'game' || kind === 'screenshot' ? kind : 'last'),
    optimizeStatus: () => ipcRenderer.invoke('screen:optimize-status'),
    optimize: (selection) => ipcRenderer.invoke('screen:optimize-apply', Array.isArray(selection) ? selection.map(String) : undefined),
    revertOptimize: () => ipcRenderer.invoke('screen:optimize-revert'),
    openOptimizeTool: (target) => ipcRenderer.invoke('screen:optimize-open', String(target ?? '')),
    hdrSetup: () => ipcRenderer.invoke('screen:hdr-setup'),
    hdrRemove: () => ipcRenderer.invoke('screen:hdr-remove'),
    obsState: () => ipcRenderer.invoke('screen:obs-state'),
    obsUpdate: (patch) => ipcRenderer.invoke('screen:obs-update', patch),
    obsSources: () => ipcRenderer.invoke('screen:obs-sources'),
  },
  experimental: {
    getSettings: () => ipcRenderer.invoke('experimental:get-settings'),
    updateSettings: (patch) => ipcRenderer.invoke('experimental:update-settings', patch),
    getStatus: () => ipcRenderer.invoke('experimental:status'),
    pickScreenshotsFolder: () => ipcRenderer.invoke('experimental:pick-screenshots'),
    testItemLookup: () => ipcRenderer.invoke('experimental:test-item'),
    checkScreenshots: () => ipcRenderer.invoke('experimental:check-screenshots'),
    openLookupLog: () => ipcRenderer.invoke('experimental:open-lookup-log'),
    onCheckProgress: (callback) => subscribe('experimental:check-progress', callback),
    relaunchAsAdmin: () => ipcRenderer.invoke('experimental:relaunch-admin'),
    setRemoteMinimap: (enabled) => ipcRenderer.invoke('experimental:set-remote-minimap', enabled === true),
    answer: (id, payload) => ipcRenderer.invoke('experimental:answer', id, payload),
    onQuery: (callback) => subscribe('experimental:query', callback),
    onPosition: (callback) => subscribe('experimental:position', callback),
    onItem: (callback) => subscribe('experimental:item', callback),
    onCollectorScan: (callback) => subscribe('experimental:collector-scan', () => callback()),
    /** The game's exit list read after O (electron/extractsReader.ts): without it the map never got a reading. */
    onRaidExtracts: (callback) => subscribe('game:raid-extracts', callback),
  },
})

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}
