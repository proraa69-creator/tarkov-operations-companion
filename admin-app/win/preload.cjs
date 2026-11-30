/**
 * The admin page's bridge to the Windows shell (admin-app/win/main.cjs): its notifications become the shell's own
 * banners (banners.cjs), and a click on a report's banner opens that report (src/admin/useAdminNotifications.ts).
 */
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('raidosAdminDesktop', {
  notify(notice) {
    ipcRenderer.send('admin:notify', {
      title: String(notice?.title ?? ''),
      body: String(notice?.body ?? ''),
      kind: String(notice?.kind ?? 'info'),
      reportId: Number(notice?.reportId) || undefined,
    })
  },
  onOpenReport(listener) {
    const handler = (_event, reportId) => listener(Number(reportId))
    ipcRenderer.on('admin:open-report', handler)
    return () => ipcRenderer.removeListener('admin:open-report', handler)
  },
})
