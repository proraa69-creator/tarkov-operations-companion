import { createHash, randomUUID } from 'node:crypto'
import type { ScreenTables } from '../../src/screen/screenCurve.js'

/**
 * «Стрим (OBS)» (owner, 03.12.2026): the monitor's gamma changes what the player sees, not what OBS
 * captures, so the stream showed the dark game. With this on, the same preset reaches the stream: OBS gets a 3D colour table
 * (a 512×512 picture, OBS' own «Apply LUT» filter) on the chosen source, through OBS' own WebSocket server (version 5,
 * 127.0.0.1 only). The table is rewritten as the preset or the scene changes; turned off, the filter is switched off.
 */

export const FILTER_NAME = 'Raid OS · LUT'
const FILTER_KIND = 'clut_filter'
const CUBE = 64
export const LUT_IMAGE = 512

/**
 * The table as OBS reads a 512×512 LUT: 8×8 tiles of 64×64, blue picks the tile, green the row, red the column. BGRA, as
 * Electron's nativeImage takes a bitmap. `vibrance` (50: none) is saturation, as the preset's NVIDIA vibrance would give it.
 */
export function haldLut(tables: ScreenTables, vibrance?: number): Uint8Array {
  const pixels = new Uint8Array(LUT_IMAGE * LUT_IMAGE * 4)
  const sat = 1 + (Math.min(100, Math.max(0, vibrance ?? 50)) - 50) / 50
  const at = (table: Float64Array, index: number) => {
    const position = index / (CUBE - 1) * 255
    const low = Math.floor(position), high = Math.min(255, low + 1)
    return table[low]! + (table[high]! - table[low]!) * (position - low)
  }
  const red = Array.from({ length: CUBE }, (_, index) => at(tables.r, index))
  const green = Array.from({ length: CUBE }, (_, index) => at(tables.g, index))
  const blue = Array.from({ length: CUBE }, (_, index) => at(tables.b, index))
  const byte = (value: number) => Math.min(255, Math.max(0, Math.round(value * 255)))
  for (let b = 0; b < CUBE; b += 1) {
    const tileX = (b & 7) * CUBE, tileY = (b >> 3) * CUBE
    for (let g = 0; g < CUBE; g += 1) {
      for (let r = 0; r < CUBE; r += 1) {
        let rr = red[r]!, gg = green[g]!, bb = blue[b]!
        if (Math.abs(sat - 1) > 0.005) {
          const luma = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb
          rr = luma + (rr - luma) * sat; gg = luma + (gg - luma) * sat; bb = luma + (bb - luma) * sat
        }
        const offset = ((tileY + g) * LUT_IMAGE + tileX + r) * 4
        pixels[offset] = byte(bb); pixels[offset + 1] = byte(gg); pixels[offset + 2] = byte(rr); pixels[offset + 3] = 255
      }
    }
  }
  return pixels
}

/** OBS WebSocket 5's answer to its challenge: base64(sha256(base64(sha256(password + salt)) + challenge)). */
export function obsAuthentication(password: string, salt: string, challenge: string) {
  const hash = (value: string) => createHash('sha256').update(value, 'utf8').digest('base64')
  return hash(hash(password + salt) + challenge)
}

type Message = { op: number; d: Record<string, unknown> }

/** Says what went wrong in the player's words. */
export class ObsError extends Error {}

/** One connection to OBS (a new one for each job: OBS may be closed and opened between them). */
export class ObsLink {
  private socket: WebSocket | null = null
  private waiting = new Map<string, { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void }>()
  private queue: Message[] = []
  private wake: (() => void) | null = null

  static async open(port: number, password: string, timeoutMs = 4000): Promise<ObsLink> {
    const link = new ObsLink()
    await link.connect(port, password, timeoutMs)
    return link
  }

  private async connect(port: number, password: string, timeoutMs: number) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/`)
    this.socket = socket
    const failed = new Promise<never>((_, reject) => {
      socket.addEventListener('error', () => reject(new ObsError('Нет связи с OBS: проверьте, что OBS открыт и сервер WebSocket включён.')))
      socket.addEventListener('close', (event) => reject(new ObsError(event.code === 4009 ? 'OBS не принял пароль WebSocket.' : 'OBS закрыл соединение.')))
    })
    socket.addEventListener('message', (event) => {
      let message: Message
      try { message = JSON.parse(String(event.data)) as Message } catch { return }
      if (message.op === 7) {
        const id = String(message.d.requestId ?? '')
        const pending = this.waiting.get(id)
        if (!pending) return
        this.waiting.delete(id)
        const status = message.d.requestStatus as { result?: boolean; comment?: string } | undefined
        if (status?.result) pending.resolve((message.d.responseData as Record<string, unknown>) ?? {})
        else pending.reject(new ObsError(status?.comment || 'OBS отклонил запрос.'))
        return
      }
      this.queue.push(message)
      this.wake?.()
    })
    const timer = new Promise<never>((_, reject) => setTimeout(() => reject(new ObsError('OBS не ответил вовремя.')), timeoutMs))
    const handshake = (async () => {
      const hello = await this.next(0)
      const identify: Record<string, unknown> = { rpcVersion: 1, eventSubscriptions: 0 }
      const auth = hello.d.authentication as { salt?: string; challenge?: string } | undefined
      if (auth) {
        if (!password) throw new ObsError('В OBS включён пароль WebSocket: введите его.')
        identify.authentication = obsAuthentication(password, auth.salt ?? '', auth.challenge ?? '')
      }
      socket.send(JSON.stringify({ op: 1, d: identify }))
      await this.next(2)
    })()
    try {
      await Promise.race([handshake, failed, timer])
    } catch (error) {
      this.close()
      throw error
    }
  }

  private async next(op: number): Promise<Message> {
    for (;;) {
      const index = this.queue.findIndex((message) => message.op === op)
      if (index >= 0) return this.queue.splice(index, 1)[0]!
      await new Promise<void>((resolve) => { this.wake = resolve })
    }
  }

  request(type: string, data: Record<string, unknown> = {}, timeoutMs = 4000): Promise<Record<string, unknown>> {
    const socket = this.socket
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new ObsError('Нет связи с OBS.'))
    const requestId = randomUUID()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiting.delete(requestId); reject(new ObsError('OBS не ответил вовремя.')) }, timeoutMs)
      this.waiting.set(requestId, { resolve: (value) => { clearTimeout(timer); resolve(value) }, reject: (error) => { clearTimeout(timer); reject(error) } })
      socket.send(JSON.stringify({ op: 6, d: { requestType: type, requestId, requestData: data } }))
    })
  }

  /** The inputs and scenes a filter can go on. */
  async sources(): Promise<string[]> {
    const inputs = await this.request('GetInputList')
    const scenes = await this.request('GetSceneList')
    const names = [
      ...((inputs.inputs as Array<{ inputName?: string }>) ?? []).map((input) => input.inputName ?? ''),
      ...((scenes.scenes as Array<{ sceneName?: string }>) ?? []).map((scene) => scene.sceneName ?? ''),
    ].filter(Boolean)
    return [...new Set(names)].sort((a, b) => a.localeCompare(b))
  }

  /** Our «Apply LUT» filter on the source with this picture, made the first time, switched on. */
  async applyLut(source: string, imagePath: string) {
    const filterSettings = { image_path: imagePath, clut_amount: 1 }
    const list = await this.request('GetSourceFilterList', { sourceName: source })
    const ours = ((list.filters as Array<{ filterName?: string; filterKind?: string; filterEnabled?: boolean }>) ?? []).find((filter) => filter.filterName === FILTER_NAME)
    if (!ours) {
      await this.request('CreateSourceFilter', { sourceName: source, filterName: FILTER_NAME, filterKind: FILTER_KIND, filterSettings })
      return
    }
    if (ours.filterKind !== FILTER_KIND) throw new ObsError('В OBS уже есть фильтр с нашим именем другого типа: переименуйте или удалите его.')
    await this.request('SetSourceFilterSettings', { sourceName: source, filterName: FILTER_NAME, filterSettings, overlay: true })
    if (!ours.filterEnabled) await this.request('SetSourceFilterEnabled', { sourceName: source, filterName: FILTER_NAME, filterEnabled: true })
  }

  /** Our filter switched off (kept in OBS: the next start only switches it on). */
  async disable(source: string) {
    const list = await this.request('GetSourceFilterList', { sourceName: source })
    const ours = ((list.filters as Array<{ filterName?: string; filterEnabled?: boolean }>) ?? []).find((filter) => filter.filterName === FILTER_NAME)
    if (ours?.filterEnabled) await this.request('SetSourceFilterEnabled', { sourceName: source, filterName: FILTER_NAME, filterEnabled: false })
  }

  close() {
    for (const pending of this.waiting.values()) pending.reject(new ObsError('Соединение с OBS закрыто.'))
    this.waiting.clear()
    try { this.socket?.close() } catch { /* already closed */ }
    this.socket = null
  }
}
