// «Админ панель» for Windows (admin-app/win): builds the panel and packs one portable exe into release-win-admin.
//
//   npm run win:admin
//
// The panel talks to https://raidos.app with the owner's own session, as the iPhone and Mac apps do. The exe is the
// owner's own tool: it is never part of a Raid OS release (release/production refuses admin-app/).
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
// npm is a .cmd on Windows and needs the shell; node itself does not (its path has a space: «C:\Program Files»).
const run = (command, args, env = {}) => {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: command === 'npm' && process.platform === 'win32', env: { ...process.env, ...env } })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

console.log('\n== Сборка панели')
run('npm', ['run', 'build:admin'], { VITE_TARKOV_API_URL: 'https://raidos.app' })

console.log('\n== Сборка exe')
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
const electron = JSON.parse(readFileSync(join(root, 'node_modules', 'electron', 'package.json'), 'utf8')).version
rmSync(join(root, 'release-win-admin'), { recursive: true, force: true })
const cli = join(root, 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js')
run(process.execPath, [cli, '--win', 'portable', '--x64', '--config', 'admin-app/win/electron-builder.yml',
  `-c.electronVersion=${electron}`, `-c.extraMetadata.version=${version}`, '-c.extraMetadata.main=win/main.cjs'])

const exe = readdirSync(join(root, 'release-win-admin')).find((name) => name.endsWith('.exe'))
console.log(exe ? `\nГотово: release-win-admin/${exe}` : '\nexe не найден в release-win-admin')
