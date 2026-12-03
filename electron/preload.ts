import { contextBridge, ipcRenderer } from 'electron'
import type { LogParseResult } from '../src/import/logParser.js'
import type { EftLogSearchReport } from './logDiscovery.js'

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
    get: (key: string) => ipcRenderer.invoke('data-cache:get', String(key)) as Promise<string | null>,
    set: (key: string, value: string, maxAgeMs: number) => ipcRenderer.invoke('data-cache:set', String(key), String(value), Number(maxAgeMs)) as Promise<boolean>,
  },
  serviceRequest: (method: string, path: string, body?: unknown) => ipcRenderer.invoke('service:request', method, path, body),
  account: {
    status: () => ipcRenderer.invoke('account:status'),
    login: (email: string, password: string) => ipcRenderer.invoke('account:login', String(email), String(password)),
    loginConfirm: (challengeId: string, code: string) => ipcRenderer.invoke('account:login-confirm', String(challengeId ?? ''), String(code ?? '')),
    qrStart: () => ipcRenderer.invoke('account:qr-start'),
    qrPoll: () => ipcRenderer.invoke('account:qr-poll'),
    logout: () => ipcRenderer.invoke('account:logout'),
    phoneSignIn: (kind: 'login' | 'reset', challengeId: string, code: string, password?: string) => ipcRenderer.invoke('account:phone-sign-in', kind === 'reset' ? 'reset' : 'login', String(challengeId ?? ''), String(code ?? ''), password === undefined ? undefined : String(password)),
    emailSignIn: (kind: 'login' | 'reset', challengeId: string, code: string, password?: string) => ipcRenderer.invoke('account:email-sign-in', kind === 'reset' ? 'reset' : 'login', String(challengeId ?? ''), String(code ?? ''), password === undefined ? undefined : String(password)),
    register: (email: string, password: string, referralCode?: string, country?: string) => ipcRenderer.invoke('account:register', String(email ?? ''), String(password ?? ''), referralCode === undefined ? undefined : String(referralCode), country === undefined ? undefined : String(country)),
    registerConfirm: (challengeId: string, code: string) => ipcRenderer.invoke('account:register-confirm', String(challengeId ?? ''), String(code ?? '')),
    openWebsite: (page: 'register' | 'cabinet' | 'admin') => ipcRenderer.invoke('account:open-website', page === 'register' || page === 'admin' ? page : 'cabinet'),
    localServerStatus: () => ipcRenderer.invoke('local-server:status'),
    setLocalServerEnabled: (enabled: boolean) => ipcRenderer.invoke('local-server:set-enabled', Boolean(enabled)),
    tunnelStatus: () => ipcRenderer.invoke('tunnel:status'),
    setTunnel: (enabled: boolean) => ipcRenderer.invoke('tunnel:set', Boolean(enabled)),
    setNamedTunnel: (hostname: string, token: string) => ipcRenderer.invoke('tunnel:set-named', String(hostname ?? ''), String(token ?? '')),
    watchdogStatus: () => ipcRenderer.invoke('server-watchdog:status'),
    watchdogCheck: () => ipcRenderer.invoke('server-watchdog:check'),
    restartService: (service: 'api' | 'site' | 'public') => ipcRenderer.invoke('server-watchdog:restart', String(service)),
    onWatchdog: (onStatus: (snapshot: unknown) => void, onAlert: (alert: unknown) => void) => {
      const status = (_event: unknown, snapshot: unknown) => onStatus(snapshot)
      const alert = (_event: unknown, payload: unknown) => onAlert(payload)
      ipcRenderer.on('server-watchdog:status', status)
      ipcRenderer.on('server-watchdog:alert', alert)
      return () => { ipcRenderer.removeListener('server-watchdog:status', status); ipcRenderer.removeListener('server-watchdog:alert', alert) }
    },
    mobileLogin: () => ipcRenderer.invoke('account:mobile-login'),
    websiteUrl: () => ipcRenderer.invoke('account:website-url'),
    setServerUrl: (url: string) => ipcRenderer.invoke('account:set-server-url', String(url ?? '')),
  },
  owner: {
    payments: () => ipcRenderer.invoke('owner:payments'),
    setPayments: (settings: unknown) => ipcRenderer.invoke('owner:set-payments', settings),
    streamers: () => ipcRenderer.invoke('owner:streamers'),
    sms: () => ipcRenderer.invoke('owner:sms'),
    setSms: (settings: unknown) => ipcRenderer.invoke('owner:set-sms', settings),
    smsStatus: () => ipcRenderer.invoke('owner:sms-status'),
    sendTestSms: (phone: string) => ipcRenderer.invoke('owner:sms-test', String(phone ?? '')),
    email: () => ipcRenderer.invoke('owner:email'),
    setEmail: (settings: unknown) => ipcRenderer.invoke('owner:set-email', settings),
    emailStatus: () => ipcRenderer.invoke('owner:email-status'),
    sendTestEmail: (to: string) => ipcRenderer.invoke('owner:email-test', String(to ?? '')),
    inviteStreamer: (code: string) => ipcRenderer.invoke('owner:invite-streamer', String(code ?? '')),
    ownerEmails: () => ipcRenderer.invoke('owner:emails'),
    setOwnerEmails: (emails: string) => ipcRenderer.invoke('owner:set-emails', String(emails ?? '')),
    errorReports: () => ipcRenderer.invoke('owner:error-reports'),
    setErrorReports: (settings: unknown) => ipcRenderer.invoke('owner:set-error-reports', settings),
    testErrorReports: () => ipcRenderer.invoke('owner:error-reports-test'),
    serverUpdate: () => ipcRenderer.invoke('owner:server-update'),
    setServerUpdate: (settings: unknown) => ipcRenderer.invoke('owner:set-server-update', settings),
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
    setSettings: (patch: unknown) => ipcRenderer.invoke('update:set-settings', patch),
    onStatus: (callback: (status: unknown) => void) => {
      const listener = (_event: unknown, status: unknown) => callback(status)
      ipcRenderer.on('update:status', listener)
      return () => ipcRenderer.removeListener('update:status', listener)
    },
  },
  autoFindAndScanLogs: (current?: string) => ipcRenderer.invoke('logs:auto-find-and-scan', current) as Promise<(LogParseResult & { folder: string }) | null>,
  scanLogs: () => ipcRenderer.invoke('logs:select-and-scan') as Promise<(LogParseResult & { folder: string }) | null>,
  logSearchReport: () => ipcRenderer.invoke('logs:search-report') as Promise<EftLogSearchReport>,
  startWatchingLogs: (folder: string) => ipcRenderer.invoke('logs:start-watching', folder) as Promise<boolean>,
  /** The catalog's trader quest ids of a mode: only these reveal a profile reset in the logs (electron/logWatcher.ts). */
  setLogQuestIds: (mode: string, ids: string[]) => ipcRenderer.invoke('logs:set-quest-ids', String(mode), Array.isArray(ids) ? ids.map(String) : []) as Promise<boolean>,
  clearApplicationData: () => ipcRenderer.invoke('app:clear-data') as Promise<boolean>,
  /** How the main process follows the Logs folder (electron/logWatcher.ts LogWatchState). */
  onLogWatchState: (callback: (state: { folder: string; mode: 'watch' | 'poll' | 'none'; changedAt?: number }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: { folder: string; mode: 'watch' | 'poll' | 'none'; changedAt?: number }) => callback(state)
    ipcRenderer.on('logs:watch-state', listener)
    return () => ipcRenderer.removeListener('logs:watch-state', listener)
  },
  getLogWatchState: () => ipcRenderer.invoke('logs:watch-state') as Promise<{ folder: string; mode: 'watch' | 'poll' | 'none'; changedAt?: number }>,
  onLogsUpdated: (callback: (result: LogParseResult) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, result: LogParseResult) => callback(result)
    ipcRenderer.on('logs:updated', listener)
    return () => ipcRenderer.removeListener('logs:updated', listener)
  },
  saveProfileBackup: (json: string) => ipcRenderer.invoke('profile:save-backup', json) as Promise<boolean>,
  openProfileBackup: () => ipcRenderer.invoke('profile:open-backup') as Promise<string | null>,
  getVersion: () => ipcRenderer.invoke('app:version') as Promise<string>,
  /** Report 261: the window to the tray, «Автозапуск», the cross's question (electron/windowClose.ts). */
  windowPrefs: () => ipcRenderer.invoke('app:window-prefs') as Promise<{ close: 'ask' | 'tray' | 'quit'; autostart: boolean; motion: boolean; autostartAvailable: boolean }>,
  setWindowPrefs: (patch: { close?: 'ask' | 'tray' | 'quit'; autostart?: boolean; motion?: boolean }) => ipcRenderer.invoke('app:set-window-prefs', patch) as Promise<{ close: 'ask' | 'tray' | 'quit'; autostart: boolean; motion: boolean; autostartAvailable: boolean }>,
  onCloseAsk: (callback: () => void) => subscribe('app:close-ask', () => callback()),
  closeAsked: () => ipcRenderer.send('app:close-asked'),
  answerClose: (action: 'tray' | 'quit', remember: boolean) => ipcRenderer.invoke('app:close-answer', { action, remember: remember === true }) as Promise<boolean>,
  setTrayLabels: (labels: { open: string; quit: string }) => ipcRenderer.send('app:tray-labels', { open: String(labels?.open ?? ''), quit: String(labels?.quit ?? '') }),
  notify: (title: string, body: string, icon?: string, silent?: boolean) => ipcRenderer.invoke('app:notify', String(title ?? ''), String(body ?? ''), icon, silent === true) as Promise<boolean>,
  confirm: (message: string, locale: string) => ipcRenderer.sendSync('app:confirm', String(message ?? ''), locale === 'en' ? 'en' : 'ru') === true,
  refreshPlayerProfile: (mode: string, accountId: number) => ipcRenderer.invoke('profile:refresh', mode, accountId),
  systemBrief: () => ipcRenderer.invoke('system:brief') as Promise<string>,
  captureQuestFrame: (watch?: boolean, detail?: boolean) => ipcRenderer.invoke('quests:capture-frame', Boolean(watch), Boolean(detail)) as Promise<{ text: string; sourceName: string; gameWindow: boolean; storedFrames?: number; observedAt?: number; story?: { title: string; status: string; body: string }; profiles?: Array<{ mode: 'pvp' | 'pve' | 'seasonal'; nickname?: string; level?: number }>; trader?: { nickname?: string; level?: number; loyalty?: Record<string, number> }; raid?: boolean; busy?: boolean; freshGame?: boolean; gameSince?: number; flea?: { reading?: unknown } }>,
  captureQuestScreenshot: (after: number) => ipcRenderer.invoke('quests:read-screenshot', after) as Promise<{ text: string; sourceName: string; gameWindow: boolean; observedAt: number; story?: { title: string; status: string; body: string } } | null>,
  captureIdentityFrame: () => ipcRenderer.invoke('quests:capture-identity') as Promise<{ text: string; sourceName: string; gameWindow: boolean; observedAt?: number; profiles?: Array<{ mode: 'pvp' | 'pve' | 'seasonal'; nickname?: string; level?: number }>; trader?: { nickname?: string; level?: number; loyalty?: Record<string, number> }; raid?: boolean; busy?: boolean; freshGame?: boolean; gameSince?: number }>,
  /** Alt + the wheel from the game steps the map's floors (electron/mapFloorWheel.ts): the map page turns it on and gets the steps. */
  mapFloorWheel: {
    enable: (on: boolean) => ipcRenderer.send('map:floor-wheel', on === true),
    onStep: (callback: (step: 1 | -1) => void) => subscribe('map:floor-step', (payload) => callback(payload === -1 ? -1 : 1)),
  },
  /** «Настройка экрана» and «Оптимизировать компьютер» (electron/screenTuning). */
  screen: {
    state: () => ipcRenderer.invoke('screen:state'),
    update: (patch: unknown) => ipcRenderer.invoke('screen:update', patch),
    savePreset: (preset: unknown) => ipcRenderer.invoke('screen:save-preset', preset),
    deletePreset: (id: string) => ipcRenderer.invoke('screen:delete-preset', String(id ?? '')),
    renamePreset: (id: string, name: string) => ipcRenderer.invoke('screen:rename-preset', String(id ?? ''), String(name ?? '')),
    restorePresets: () => ipcRenderer.invoke('screen:restore-presets'),
    reorderPresets: (ids: string[]) => ipcRenderer.invoke('screen:reorder-presets', Array.isArray(ids) ? ids.map(String) : []),
    revertPreset: (id: string) => ipcRenderer.invoke('screen:revert-preset', String(id ?? '')),
    edit: (profile: unknown) => ipcRenderer.invoke('screen:edit', profile ?? null),
    frame: (kind: 'game' | 'last' | 'screenshot') => ipcRenderer.invoke('screen:frame', kind === 'game' || kind === 'screenshot' ? kind : 'last'),
    optimizeStatus: () => ipcRenderer.invoke('screen:optimize-status'),
    optimize: (selection?: string[]) => ipcRenderer.invoke('screen:optimize-apply', Array.isArray(selection) ? selection.map(String) : undefined),
    revertOptimize: () => ipcRenderer.invoke('screen:optimize-revert'),
    openOptimizeTool: (target: string) => ipcRenderer.invoke('screen:optimize-open', String(target ?? '')),
    hdrSetup: () => ipcRenderer.invoke('screen:hdr-setup'),
    hdrRemove: () => ipcRenderer.invoke('screen:hdr-remove'),
    obsState: () => ipcRenderer.invoke('screen:obs-state'),
    obsUpdate: (patch: unknown) => ipcRenderer.invoke('screen:obs-update', patch),
    obsSources: () => ipcRenderer.invoke('screen:obs-sources'),
  },
  experimental: {
    getSettings: () => ipcRenderer.invoke('experimental:get-settings'),
    updateSettings: (patch: unknown) => ipcRenderer.invoke('experimental:update-settings', patch),
    getStatus: () => ipcRenderer.invoke('experimental:status'),
    pickScreenshotsFolder: () => ipcRenderer.invoke('experimental:pick-screenshots'),
    testItemLookup: () => ipcRenderer.invoke('experimental:test-item'),
    checkScreenshots: () => ipcRenderer.invoke('experimental:check-screenshots'),
    openLookupLog: () => ipcRenderer.invoke('experimental:open-lookup-log'),
    onCheckProgress: (callback: (payload: unknown) => void) => subscribe('experimental:check-progress', callback),
    relaunchAsAdmin: () => ipcRenderer.invoke('experimental:relaunch-admin'),
    setRemoteMinimap: (enabled: boolean) => ipcRenderer.invoke('experimental:set-remote-minimap', enabled === true),
    answer: (id: number, payload: unknown) => ipcRenderer.invoke('experimental:answer', id, payload),
    onQuery: (callback: (payload: unknown) => void) => subscribe('experimental:query', callback),
    onPosition: (callback: (payload: unknown) => void) => subscribe('experimental:position', callback),
    /** The item lookup's «reading…», card or «not recognised», for «Карты» (no window over the game). */
    onItem: (callback: (payload: unknown) => void) => subscribe('experimental:item', callback),
    onCollectorScan: (callback: () => void) => subscribe('experimental:collector-scan', () => callback()),
    /** The game's exit list read after a double O (electron/extractsReader.ts, report №105). */
    onRaidExtracts: (callback: (payload: unknown) => void) => subscribe('game:raid-extracts', callback),
  },
})

function subscribe(channel: string, callback: (payload: unknown) => void) {
  const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}
