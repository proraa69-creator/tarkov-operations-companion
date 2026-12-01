import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { Item } from '../domain/types'
import { ContainerLoot } from './ContainerLoot'
import { containerKeyOf } from '../data/lootContainerKinds'

const STASH = '5d07b91b86f7745a077a9432'
const KEY = '5d08d21286f774736e7c94c3'
const item = (id: string, name: string): [string, Item] => [id, { id, name, shortName: name, category: 'Бартер', description: '', prices: [] }]

describe('a container\'s card (owner, 02.12.2026: what may lie in it and what opens it)', () => {
  it('Shturman\'s stash needs his key; what may lie in it comes from the offline game\'s statistics, likeliest first', async () => {
    expect(containerKeyOf(STASH)).toBe(KEY)
    const loot = (await import('../data/containerLoot.json')).default as unknown as { maps: Record<string, Record<string, Array<[string, number]>>> }
    const list = loot.maps.woods[STASH]!
    expect(list.length).toBeGreaterThan(5)
    expect(list.map(([, permille]) => permille)).toEqual([...list.map(([, permille]) => permille)].sort((a, b) => b - a))
    const items = new Map<string, Item>([item(KEY, 'Ключ от схрона Штурмана'), ...list.slice(0, 8).map(([id], index) => item(id, `Предмет ${index + 1}`))])
    render(<ContainerLoot mapId="woods" containerId={STASH} items={items} owned={new Set([KEY])} />)
    expect(screen.getByText(/Нужен ключ/)).toBeTruthy()
    expect(await screen.findByText('Предмет 1')).toBeTruthy()
    expect(screen.getByText(/Показать все/)).toBeTruthy()
  })
  it('a plain container: no key line', () => {
    expect(containerKeyOf('578f8778245977358849a9b5')).toBeUndefined()
  })
})
