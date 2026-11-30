/**
 * A notification banner's bridge (banners.cjs ↔ banner.html): a click, its end, the shell's «leave now», and the glass:
 * the picture of the screen under the banners and where the banner stands on it.
 */
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('banner', {
  click: () => ipcRenderer.send('banner:click'),
  gone: () => ipcRenderer.send('banner:gone'),
  onLeave: (listener) => { ipcRenderer.on('banner:leave', () => listener()) },
  onBackdrop: (listener) => { ipcRenderer.on('banner:backdrop', (_event, backdrop) => listener(backdrop)) },
  onPlace: (listener) => { ipcRenderer.on('banner:place', (_event, offset) => listener(offset)) },
})
