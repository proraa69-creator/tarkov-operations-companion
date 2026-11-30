// Renders render.html (or PAGE=gear.html) to PNGs with a transparent background: node shoot.mjs <outDir> <name>=<query> ...
// The work folder is served at http://127.0.0.1:8765 (python -m http.server 8765 --bind 127.0.0.1): it holds render.html,
// gear.html, the model and textures extract.py read from the game, and three.module.js, three.core.js (node_modules/three/build),
// OBJLoader.js (examples/jsm/loaders), RoomEnvironment.js (examples/jsm/environments). Drawn with the GPU.
// The pictures in the app (28.11.2026: the axe turned about its handle by 35°, the game's maps as three.js reads them, the steel
// screw and the thick steel carabiner):
//   python maps.py <work folder>     (the axe's normal, roughness and metalness maps for `pbr`)
//   P="flip&key=1.9&env=1.2&auto&ez=0.2&fov=30&ey=-0.16&beta=30&yaw=6&roll=-7&eyeYaw=16&eyePitch=28&w=1000&h=1200&kx=-0.3&ky=1.0&kz=2.6&shadow=0.45&fit=1.12&twist=35&pbr"
//   node shoot.mjs out "fin_axe=$P&only=axe" "fin_shadow=$P&only=shadow" "fin_buried=$P&only=buried"
//     → python scripts/textures/ice_axe_front.py out/fin_axe.png out/fin_shadow.png 505 212 402.7 413.9 <out.webp> out/fin_buried.png
//   (set P in its own command before: `P=… node …` does not give $P to the same line)
//   (the blow where the head meets the ice, read off the picture; the entry from the shot's printed `entry`)
// On the owner's PC the browsers' folder is a junction to E: that Node cannot start them through: set
// PLAYWRIGHT_BROWSERS_PATH=E:/FromC/AppData/Local/ms-playwright.
//   PAGE=gear.html node shoot.mjs out "g_screw=part=screw&shadow=0.45&cy=-0.07" "g_shadow=part=shadow&shadow=0.45&cy=-0.07" "g_biner=part=biner&cy=-0.07"
//     → python scripts/textures/ice_screw.py out/g_screw.png out/g_shadow.png out/g_biner.png 313.11 84.54 275.59 226.51
import { chromium } from '../../../node_modules/playwright/index.mjs'
const [outDir, ...jobs] = process.argv.slice(2)
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1200, height: 1200 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()) })
for (const job of jobs) {
  const [name, query] = job.split('=', 2).length === 2 ? [job.slice(0, job.indexOf('=')), job.slice(job.indexOf('=') + 1)] : [job, '']
  await page.goto(`http://127.0.0.1:8765/${process.env.PAGE ?? 'render.html'}?${query}`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.done === true, null, { timeout: 60000 })
  const info = await page.evaluate(() => window.info)
  const canvas = await page.$('canvas')
  await canvas.screenshot({ path: `${outDir}/${name}.png`, omitBackground: true })
  console.log(name, JSON.stringify(info))
}
await browser.close()
