import { describe, expect, it } from 'vitest'
import { GRENADES, MED, MED_ANALOGUES, MED_KITS, medKitById, medResourceIndex, resourceText } from './raidKits'

// Owner, 30.11.2026: «Взять медицину», «Взять патроны», «Взять гранаты» in «Требования рейда».
describe('raid kits', () => {
  it('the three kits as the owner listed them', () => {
    const [recommended, light, everything] = MED_KITS
    expect(recommended!.pieces.map((piece) => piece.itemId)).toEqual([MED.calok, MED.afak, MED.aluSplint, MED.surv12])
    expect(light!.pieces.map((piece) => [piece.itemId, piece.count ?? 1])).toEqual([[MED.esmarch, 2], [MED.carKit, 1], [MED.splint, 1], [MED.cms, 1]])
    expect(everything!.name).toBe('На все случаи жизни')
    expect(everything!.pieces.map((piece) => piece.itemId)).toEqual([MED.grizzly, MED.surv12])
    for (const kit of MED_KITS) expect(kit.pieces.filter((piece) => piece.specialSlot).map((piece) => piece.role)).toEqual(['surgery'])
    expect(medKitById('nothing')).toBe(recommended)
    for (const kit of MED_KITS) for (const piece of kit.pieces) expect(MED_ANALOGUES[piece.role]).toContain(piece.itemId)
  })

  it('reads a medical item resource from the items file and says it', () => {
    const index = medResourceIndex({ items: {
      a: { id: MED.afak, properties: { hitpoints: 400 } },
      b: { id: MED.surv12, properties: { uses: 9 } },
      c: { id: 'ammo', properties: { caliber: 'x' } },
    } })
    expect(resourceText(index.get(MED.afak))).toBe('400 ед.')
    expect(resourceText(index.get(MED.surv12))).toBe('9 исп.')
    expect(resourceText(index.get(MED.surv12), true)).toBe('9 uses')
    expect(index.has('ammo')).toBe(false)
  })

  it('four grenades, one each: smoke, F-1, RGD-5, Zarya', () => {
    expect(GRENADES).toEqual(['5a2a57cfc4a2826c6e06d44a', '5710c24ad2720bc3458b45a3', '5448be9a4bdc2dfd2f8b456a', '5a0c27731526d80618476ac4'])
  })
})
