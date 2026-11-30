import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * The tree between the bosses (owner, 26.11.2026: «Всегда дели их налево и направо плюс-минус поровну… ноги у них были в
 * одной плоскости… между ними ставь елку»): the bosses split about evenly, the tree in the middle; without the tree the
 * row stays as it was (the rifle by the tree went, owner 26.11.2026: «Автомат убери вообще»).
 */
const mocks = vi.hoisted(() => ({ tree: false, count: 5 }))

vi.mock('../state/AppState', () => ({ useAppState: () => ({ raidMode: 'pvp' }) }))
vi.mock('../overview/overviewDefaultsStore', () => ({ useOverviewDefaults: () => null }))
vi.mock('../data/bossFigures', () => ({
  bossFiguresFor: () => Array.from({ length: mocks.count }, (_, index) => ({ key: `boss-${index}`, url: `/boss-${index}.webp`, name: { ru: `Босс ${index}`, en: `Boss ${index}` }, height: 1 })),
}))
vi.mock('./bossBackdrop', async (original) => ({ ...(await original<typeof import('./bossBackdrop')>()), useBossTree: () => mocks.tree }))
vi.mock('./NewYearTree', () => ({ NewYearTree: () => <div data-testid="tree">tree</div> }))

const { BossFigures } = await import('../components/BossFigures')
const { LocaleProvider } = await import('../i18n/LocaleProvider')

const show = () => render(<LocaleProvider><MemoryRouter><BossFigures mapId="customs" /></MemoryRouter></LocaleProvider>)
const names = (selector: string) => [...document.querySelectorAll(`${selector} img`)].map((image) => image.getAttribute('alt'))

describe('new year: the bosses around the tree', () => {
  afterEach(() => { cleanup(); mocks.tree = false; mocks.count = 5 })

  it('five bosses: three on the left, two on the right, the tree between them', async () => {
    mocks.tree = true
    show()
    expect(await screen.findByTestId('tree')).toBeInTheDocument()
    expect(names('.boss-side.is-left')).toEqual(['Босс 0', 'Босс 1', 'Босс 2'])
    expect(names('.boss-side.is-right')).toEqual(['Босс 3', 'Босс 4'])
    const parts = [...document.querySelector('.boss-figures.has-tree')!.children].map((part) => part.className)
    expect(parts).toEqual(['boss-side is-left', 'boss-tree-slot', 'boss-side is-right'])
  })

  it('the one nearest the tree stands in front on each side; one boss stands left of it alone', async () => {
    mocks.tree = true
    show()
    expect(await screen.findByTestId('tree')).toBeInTheDocument()
    const z = (selector: string) => [...document.querySelectorAll<HTMLElement>(`${selector} .boss-figure`)].map((figure) => Number(figure.style.zIndex))
    expect(z('.boss-side.is-left')).toEqual([2, 3, 4])
    expect(z('.boss-side.is-right')).toEqual([3, 2])
    cleanup()
    mocks.count = 1
    show()
    expect(names('.boss-side.is-left')).toEqual(['Босс 0'])
    expect(names('.boss-side.is-right')).toEqual([])
  })

  it('without the tree the bosses stand in one row as before', () => {
    show()
    expect(document.querySelector('.boss-tree-slot')).toBeNull()
    expect(names('.boss-figures')).toHaveLength(5)
  })
})
