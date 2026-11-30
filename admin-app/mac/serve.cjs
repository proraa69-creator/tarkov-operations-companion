/**
 * The admin page as https://localhost/… (admin-app/mac/main.cjs): the server lets that origin in already (the Android
 * app's), so the panel reaches https://raidos.app with no change on the server. Only requests to `localhost` are
 * answered from `root` (dist-admin); every other https request goes out unchanged.
 */
const { net, protocol } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const PAGE_HOST = 'localhost'

/** The file a page address stands for inside `root`, or null for a path that would leave it. */
function pageFile(root, url) {
  let file = decodeURIComponent(url.pathname)
  if (file === '/' || !path.extname(file)) file = '/index.html'
  const full = path.normalize(path.join(root, file))
  return full.startsWith(root + path.sep) ? full : null
}

function serve(root) {
  protocol.handle('https', (request) => {
    const url = new URL(request.url)
    if (url.hostname !== PAGE_HOST) return net.fetch(request, { bypassCustomProtocolHandlers: true })
    const file = pageFile(root, url)
    if (!file || !fs.existsSync(file)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
}

const isOwnPage = (target) => { try { return new URL(target).hostname === PAGE_HOST } catch { return false } }

module.exports = { PAGE_HOST, PAGE_URL: `https://${PAGE_HOST}/index.html`, pageFile, serve, isOwnPage }
