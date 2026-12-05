// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const paths = vi.hoisted(() => ({ userData: '' }))
vi.mock('electron', () => ({ app: { isPackaged: false, on: vi.fn(), quit: vi.fn(), getPath: () => paths.userData } }))

const root = mkdtempSync(join(tmpdir(), 'raidos-update-default-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))
let n = 0
beforeEach(() => { vi.resetModules(); paths.userData = mkdtempSync(join(root, `c${n++}-`)) })
const file = () => join(paths.userData, 'update-settings.json')
const load = async () => (await import('./appUpdate')).updateSettings()

describe('«Автообновление» on by default for everyone (owner, 05.12.2026)', () => {
  it('a new copy starts with it on', async () => {
    expect(await load()).toEqual({ autoCheck: true, autoInstall: true })
  })

  it('a choice saved before that day is switched on once', async () => {
    writeFileSync(file(), JSON.stringify({ autoCheck: true, autoInstall: false }))
    expect((await load()).autoInstall).toBe(true)
  })

  it('a player who turns it off afterwards keeps it off', async () => {
    const { setUpdateSettings } = await import('./appUpdate')
    setUpdateSettings({ autoInstall: false })
    expect(JSON.parse(readFileSync(file(), 'utf8'))).toMatchObject({ autoInstall: false, autoInstallOn: 1 })
    vi.resetModules()
    expect((await load()).autoInstall).toBe(false)
  })
})
