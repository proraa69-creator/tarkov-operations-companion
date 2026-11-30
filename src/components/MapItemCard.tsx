import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useOptionalTarkovData } from '../data/DataProvider'
import { useItemTier } from '../screen/useItemTier'
import { useOptionalAppState } from '../state/AppState'
import { uiText } from '../i18n/renderText'
import { closeRecognisedItem, useRecognisedItem } from '../items/recognisedItem'
import type { Item, RaidMode } from '../domain/types'
import type { ItemOverlayInfo } from '../overlay/types'
import { clampSpot, storedSpot, useCarry, type Spot } from './movableSpot'
import { copyNameProps } from './copyName'
import '../styles/mapItemCard.css'

const rub = (value: number) => `${Math.round(value).toLocaleString('ru-RU')} ₽`

/**
 * The recognised item on «Карты» (owner, 15.10.2026: «Информация о предмете будет появляться слева наверху на карте»):
 * picture and name, the flea and best trader price, and only whether the Collector («Каппа») or a friend needs it —
 * no quest list (owner, 20.10.2026: «сколько нужно на квест убираем, оставляем только если нужно на капу… либо капа,
 * либо ник друга»). At the left edge of the map's HUD on a line of its own, never over the map controls (their menus
 * open over it). Goes by itself 10 seconds after the answer (owner, 03.11.2026), or earlier at the next item or
 * «Закрыть». The same on the phone, from the PC of the account (items/recognisedItem.ts).
 */
/** Where the card was carried (report 258), in window pixels from the top left; none — its own place on the page. */
export const itemCardSpot = storedSpot('raidos-item-card-spot-v1')

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight })

export function MapItemCard() {
  const item = useRecognisedItem()
  const spot = itemCardSpot.use()
  const [carried, setCarried] = useState<Spot | null>(null)
  const cardRef = useRef<HTMLElement | null>(null)
  const place = carried ?? spot
  const fit = useCallback((target: Spot) => {
    const card = cardRef.current
    return card ? clampSpot(target, card.offsetWidth, card.offsetHeight, viewport()) : target
  }, [])
  const carry = useCarry({
    origin: () => { const box = cardRef.current?.getBoundingClientRect(); return box ? { x: box.left, y: box.top } : null },
    onMove: setCarried,
    onDrop: (target) => { itemCardSpot.set(fit(target)); setCarried(null) },
  })
  // Carried, the card stays whole in the window, also after the window gets smaller.
  const [, setResized] = useState(0)
  useEffect(() => {
    if (!place) return
    const resized = () => setResized((value) => value + 1)
    window.addEventListener('resize', resized)
    return () => window.removeEventListener('resize', resized)
  }, [place])
  useLayoutEffect(() => {
    const card = cardRef.current
    if (!place || !card?.parentElement) return
    const shown = fit(place)
    card.parentElement.style.left = `${shown.x}px`
    card.parentElement.style.top = `${shown.y}px`
  })
  if (!item) return null
  const { payload } = item
  const card = (
      <section
        ref={cardRef}
        className={`map-item-card is-${payload.state}${carried ? ' is-carried' : ''}`}
        aria-label={uiText('Информация о предмете')}
        aria-live="polite"
        onPointerDown={carry}
      >
        <button type="button" className="map-item-card-close" data-no-drag onClick={closeRecognisedItem} aria-label={uiText('Закрыть')} title={uiText('Закрыть')}><X size={14} /></button>
        {payload.state === 'loading' && <div className="map-item-card-status"><span className="map-item-card-spinner" aria-hidden="true" />{uiText('Распознаю предмет…')}</div>}
        {payload.state === 'not-found' && (
          <div className="map-item-card-status is-miss">
            <strong>{uiText('Предмет не распознан')}</strong>
            <small>{uiText('Наведите курсор на предмет в игре, дождитесь подсказки с названием и нажмите клавишу ещё раз.')}</small>
          </div>
        )}
        {payload.state === 'found' && <FoundItem item={payload} mode={item.mode} />}
      </section>
  )
  // Carried (report 258): over everything, where it was left, on every tab.
  if (place) return createPortal(<div className="map-item-card-free" style={{ left: place.x, top: place.y }}>{card}</div>, document.body)
  return <div className="map-item-card-row">{card}</div>
}

/** The letter «Тир-листы» give the item, ranked as that list ranks it (report 260: screen/useItemTier.ts). */
function TierLetter({ items, mode, itemId }: { items: readonly Item[]; mode: RaidMode; itemId: string }) {
  const tier = useItemTier(items, mode, itemId)
  return tier ? <span className={`map-item-card-tier tier-${tier.toLowerCase()}`} title={`${uiText('Тир-лист')}: ${tier}`}>{tier}</span> : null
}

function FoundItem({ item, mode }: { item: ItemOverlayInfo; mode?: RaidMode }) {
  // its letter in «Тир-листы», in their colour (owner, 08.11.2026: «буковка S с красным фоном… все с соответствием с тир-листом»)
  // (none outside the app's providers, as in a test of the card alone)
  const items = useOptionalTarkovData()?.data.items
  const raidMode = useOptionalAppState()?.raidMode
  const tierMode = mode ?? raidMode
  const trader = item.bestTrader
  const names = item.mateNames ?? []
  return <>
    <header className="map-item-card-head">
      {item.iconUrl && <span className={`map-item-card-icon${item.weaponPreset ? ' is-weapon' : ''}`}><img src={item.iconUrl} alt="" title={item.weaponPreset ? uiText('Стандартная сборка: обвесы и цвет могут отличаться') : undefined} /></span>}
      <strong className="map-item-card-name" title={uiText(item.name)} {...copyNameProps(uiText(item.name))}>{uiText(item.name)}</strong>
      {items && tierMode && <TierLetter items={items} mode={tierMode} itemId={item.itemId} />}
    </header>
    <dl className="map-item-card-prices">
      <div><dt>{uiText('Барахолка')}{item.fleaAverage ? <small> · {uiText('средняя за 24 ч')}</small> : null}</dt><dd>{item.fleaPrice ? rub(item.fleaPrice) : '—'}</dd></div>
      <div><dt>{trader ? uiText(trader.name) : uiText('Торговец')}</dt><dd>{trader ? rub(trader.price) : '—'}</dd></div>
    </dl>
    {(item.collector || item.mate) && (
      <div className="map-item-card-tags">
        {item.collector && <span className="map-item-card-tag is-kappa">{uiText('Каппа')}</span>}
        {item.mate && <span className="map-item-card-tag is-mate" title={names.length ? names.join(', ') : undefined}>{names.length ? `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` +${names.length - 3}` : ''}` : uiText('Друг')}</span>}
      </div>
    )}
  </>
}
