import type React from 'react'
import { lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import { bossFiguresFor } from '../data/bossFigures'
import { GALLERY_BOSS_KEYS } from '../data/bossInfo'
import { bossModelUrl } from '../data/bossModels'
import { useLocale } from '../i18n/LocaleProvider'
import { useOverviewDefaults } from '../overview/overviewDefaultsStore'
import { useAppState } from '../state/AppState'
import { useBossTree } from '../newYear/bossBackdrop'

// The New Year tree with its gifts (src/newYear), from 1 December to 14 January: its own chunk, loaded only while it stands there.
const NewYearTree = lazy(() => import('../newYear/NewYearTree').then((module) => ({ default: module.NewYearTree })))

/** The bosses «Боссы» has a card of (a 3D model, in one of its sections): the page opens on his card (GalleryPage, state.boss). */
const hasCard = (key: string) => (GALLERY_BOSS_KEYS.main.includes(key) || GALLERY_BOSS_KEYS.ancient.includes(key)) && !!bossModelUrl(key)

/**
 * The bosses of the selected map standing on the right of the raid card (static stills, decorative).
 * Each still is sized by its height in body heights, so every boss is the same size per body (a raised rifle
 * or antlers just stick up further) — never squeezed to fit its slot's width.
 * The bosses follow the selected game mode (PvP / PvE / Season), e.g. Black Division patrols only in Season.
 * Decoration, nothing lights up, moves or pops up under the pointer (no `title`: AppTooltips would show it); a boss with a
 * card in «Боссы» opens it on a click — his health,
 * gear and 3D model (owner, 27.11.2026: «нажимались, но не подсвечивались, не двигались, ничего… нажал, и открылась первая
 * карточка босса, где здоровье, вооружение… и его 3D-модель»; until then a click opened «Тактика боя», which that card leads
 * to). The owner's own list of a map («Админ панель» → «Блоки» → «Боссы в блоке «План рейда»») replaces the built-in one.
 */
export function BossFigures({ mapId }: { mapId: string }) {
  const { locale } = useLocale()
  const { raidMode } = useAppState()
  const navigate = useNavigate()
  const own = useOverviewDefaults()?.bosses
  const figures = bossFiguresFor(mapId, raidMode, own)
  const tree = useBossTree()
  if (!figures.length) return null
  const figureOf = (figure: (typeof figures)[number], zIndex: number) => (
        <figure key={figure.key} className="boss-figure" style={{ zIndex, '--fig-h': figure.height } as React.CSSProperties}>
          {hasCard(figure.key)
            ? <button type="button" className="boss-figure-link" onClick={() => navigate('/gallery', { state: { boss: figure.key } })}>
                <img src={figure.url} alt={locale === 'en' ? figure.name.en : figure.name.ru} draggable={false} />
              </button>
            : <img src={figure.url} alt={locale === 'en' ? figure.name.en : figure.name.ru} draggable={false} />}
        </figure>
  )
  if (tree) {
    // The tree in the middle, the bosses split left and right about evenly (owner, 26.11.2026: «Всегда дели их налево и направо
    // плюс-минус поровну… ноги у них были в одной плоскости… между ними ставь елку… не были зажаты к стене… не закрывали друг
    // друга»): the soles on one floor line, the one nearest the tree in front, a gap from the card's right edge.
    const left = figures.slice(0, Math.ceil(figures.length / 2))
    const right = figures.slice(left.length)
    return (
      <div className={`boss-figures has-tree${figures.length >= 5 ? ' is-crowded' : ''}`} style={{ '--n': figures.length } as React.CSSProperties} key={`${mapId}-${raidMode}-tree`}>
        <div className="boss-side is-left">{left.map((figure, index) => figureOf(figure, 2 + index))}</div>
        <div className="boss-tree-slot"><Suspense fallback={null}><NewYearTree /></Suspense></div>
        <div className="boss-side is-right">{right.map((figure, index) => figureOf(figure, 1 + right.length - index))}</div>
      </div>
    )
  }
  return (
    <div className={`boss-figures${figures.length >= 5 ? ' is-crowded' : ''}`} style={{ '--n': figures.length } as React.CSSProperties} key={`${mapId}-${raidMode}`}>
      {figures.map((figure, index) => figureOf(figure, figures.length - Math.abs(index - (figures.length - 1) / 2) * 2))}
    </div>
  )
}
