import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('a preset starts no hidden PowerShell (a player, 04.12.2026)', () => {
  it('the screen loop spawns nothing an antivirus takes for a trojan', () => {
    // «Антивирус … начал ругаться на троян, а так же при включении пресетов … приложение RaidOS крашит»: the hidden
    // `powershell -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand` guard of 03.12.2026 was started as a preset went on
    const source = readFileSync(resolve(process.cwd(), 'electron/screenTuning/index.ts'), 'utf8')
    expect(source).not.toMatch(/ensureGuard|guard\.js|WindowStyle', 'Hidden/)
  })
})
