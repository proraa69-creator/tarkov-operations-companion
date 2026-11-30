import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Bomb, Check, Crosshair, HeartPulse, Settings2, X } from 'lucide-react'
import { useOptionalTarkovData } from '../data/DataProvider'
import { tarkovJson } from '../data/tarkovApi'
import { mirrorMode } from '../data/tarkovDataset'
import type { Item, RaidMode } from '../domain/types'
import { useLocale } from '../i18n/LocaleProvider'
import { uiText } from '../i18n/renderText'
import { setExitRequirementsShown, useExitRequirementsShown } from '../raidprep/exitRequirementsSetting'
import { setMedKit, setRaidBlockShown, useMedKitId, useRaidBlocksOff, type RaidBlock } from '../raidprep/raidBlocksSetting'
import { AMMO_PICTURE_ID, GRENADES, MED_ANALOGUES, MED_KITS, medKitById, medResourceIndex, resourceText, type MedKit, type MedPiece, type MedResource } from '../raidprep/raidKits'
import { useOptionalAppState } from '../state/AppState'
import { useHoverCard } from './useHoverCard'
import { usePopupMenu } from './usePopupMenu'
import '../styles/raidKits.css'

/**
 * «Взять медицину», «Взять патроны», «Взять гранаты» in «Требования рейда» (owner, 30.11.2026), and the panel's small square
 * settings button that turns each on or off, «Требования выхода» (the flare an exit needs) with them (raidprep/raidKits.ts).
 */

interface KitData {
  items: ReadonlyMap<string, Item>
  english: boolean
  resources: ReadonlyMap<string, MedResource>
}

/** The medical items' resource from the mode's items file (a medkit's hit points, an item's uses). */
function useMedResources(mode: RaidMode) {
  const [resources, setResources] = useState<{ mode: RaidMode; index: Map<string, MedResource> } | null>(null)
  useEffect(() => {
    if (resources?.mode === mode) return
    let alive = true
    void tarkovJson(`${mirrorMode(mode)}/items`).then((root) => {
      if (alive) setResources({ mode, index: medResourceIndex((root as { data?: unknown })?.data ?? root) })
    }).catch(() => {})
    return () => { alive = false }
  }, [mode, resources?.mode])
  return useMemo(() => resources?.mode === mode ? resources.index : new Map<string, MedResource>(), [mode, resources])
}

const picture = (item: Item | undefined) => item?.iconUrl
const SPECIAL_SLOT = 'Положить в спец. слот'

function PieceLine({ itemId, count, data, note }: { itemId: string; count?: number; data: KitData; note?: string }) {
  const item = data.items.get(itemId)
  const resource = resourceText(data.resources.get(itemId), data.english)
  return <li>
    <img src={picture(item)} alt="" />
    <span>
      {uiText(item?.name ?? itemId)}{count && count > 1 ? ` ×${count}` : ''}
      {resource && <small className="raid-kit-resource">{resource}</small>}
      {note && <small className="raid-kit-note">{uiText(note)}</small>}
    </span>
  </li>
}

/** A kit's pieces as the hover card shows them. */
function KitList({ kit, data }: { kit: MedKit; data: KitData }) {
  return <ul className="hover-card-items raid-kit-list">
    {kit.pieces.map((piece) => <PieceLine key={piece.itemId} itemId={piece.itemId} count={piece.count} data={data} note={piece.specialSlot ? SPECIAL_SLOT : undefined} />)}
  </ul>
}

/** One of the blocks: the picture, the title, a line under it; a hover card and a click when it has them. */
function KitCard({ icon, title, line, picture: pictureUrl, more, hover, onOpen }: { icon: ReactNode; title: string; line?: string; picture?: string; more?: number; hover?: ReactNode; onOpen?: () => void }) {
  const { anchorProps, card } = useHoverCard(hover)
  return <>
    <div className={`raid-need raid-kit${onOpen ? ' is-clickable' : ''}`} {...(onOpen ? { role: 'button', tabIndex: 0, onClick: onOpen, onKeyDown: (event: { key: string }) => { if (event.key === 'Enter') onOpen() } } : {})} {...anchorProps}>
      {pictureUrl ? <img className="item-thumb" src={pictureUrl} alt="" /> : <span className="item-thumb raid-kit-glyph">{icon}</span>}
      <span className="raid-need-copy">
        <strong className="raid-kit-title">{icon}{uiText(title)}{more ? <span className="tag raid-need-badge">+{more}</span> : null}</strong>
        {line && <small>{line}</small>}
      </span>
    </div>
    {card}
  </>
}

function RaidKitDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="raid-kit-backdrop" role="dialog" aria-modal="true" aria-label={uiText(title)} onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="raid-kit-dialog">
        <header><strong>{uiText(title)}</strong><button type="button" className="raid-kit-close" aria-label={uiText('Закрыть')} onClick={onClose}><X size={16} /></button></header>
        <div className="raid-kit-dialog-body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

/** A piece of a kit in the window: its hover card names the analogues of its role (owner: «всплывающее окно с аналогами»). */
function KitPiece({ piece, data }: { piece: MedPiece; data: KitData }) {
  const item = data.items.get(piece.itemId)
  const analogues = MED_ANALOGUES[piece.role].filter((id) => id !== piece.itemId)
  const { anchorProps, card } = useHoverCard(analogues.length ? <>
    <p className="hover-card-title">{uiText('Аналоги')}</p>
    <ul className="hover-card-items raid-kit-list">{analogues.map((id) => <PieceLine key={id} itemId={id} data={data} />)}</ul>
  </> : null)
  const resource = resourceText(data.resources.get(piece.itemId), data.english)
  return <>
    <div className="raid-kit-piece" {...anchorProps}>
      <img src={picture(item)} alt="" />
      <span>
        <b>{uiText(item?.name ?? piece.itemId)}{piece.count && piece.count > 1 ? ` ×${piece.count}` : ''}</b>
        {resource && <small className="raid-kit-resource">{resource}</small>}
        {piece.specialSlot && <small className="raid-kit-note">{uiText(SPECIAL_SLOT)}</small>}
      </span>
    </div>
    {card}
  </>
}

function MedBlock({ data }: { data: KitData }) {
  const kit = medKitById(useMedKitId())
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const first = data.items.get(kit.pieces[0]!.itemId)
  const title = kit.id === MED_KITS[0]!.id ? uiText('Рекомендуемый набор') : `${uiText('Комплект')} · ${uiText(kit.name)}`
  return <>
    <KitCard icon={<HeartPulse size={13} aria-hidden="true" />} title="Взять медицину" line={`${uiText('Комплект')}: ${uiText(kit.name)}`} picture={picture(first)} more={kit.pieces.length - 1}
      hover={<><p className="hover-card-title">{title}</p><KitList kit={kit} data={data} /></>} onOpen={() => setOpen(true)} />
    {open && <RaidKitDialog title="Комплект медицины" onClose={close}>
      <div className="raid-kit-choices">
        {MED_KITS.map((choice) => <section key={choice.id} className={`raid-kit-choice${choice.id === kit.id ? ' is-chosen' : ''}`}>
          <header>
            <strong>{uiText(choice.name)}</strong>
            <button type="button" className={`button small${choice.id === kit.id ? ' primary' : ''}`} onClick={() => setMedKit(choice.id)}>
              {choice.id === kit.id ? <><Check size={13} aria-hidden="true" />{uiText('Выбран')}</> : uiText('Выбрать')}
            </button>
          </header>
          {choice.pieces.map((piece) => <KitPiece key={piece.itemId} piece={piece} data={data} />)}
        </section>)}
      </div>
    </RaidKitDialog>}
  </>
}

/** «Взять патроны»: only the words and the M993 round (owner: «остальные больше ни надписи, ничего не пиши»). */
function AmmoBlock({ data }: { data: KitData }) {
  return <KitCard icon={<Crosshair size={13} aria-hidden="true" />} title="Взять патроны" picture={picture(data.items.get(AMMO_PICTURE_ID))} />
}

/** «Взять гранаты»: one smoke, F-1, RGD-5 and Zarya; the first's picture, the four in the hover card. */
function GrenadeBlock({ data }: { data: KitData }) {
  const known = GRENADES.filter((id) => data.items.has(id))
  return <KitCard icon={<Bomb size={13} aria-hidden="true" />} title="Взять гранаты" picture={picture(data.items.get(known[1] ?? known[0] ?? ''))} more={known.length > 1 ? known.length - 1 : undefined}
    hover={<><p className="hover-card-title">{uiText('По одной')}</p><ul className="hover-card-items raid-kit-list">{known.map((id) => <PieceLine key={id} itemId={id} data={data} />)}</ul></>} />
}

/** The blocks that are on, before the quests' items in the panel's grid. */
export function RaidKitBlocks() {
  // outside the app's data (a test of the panel alone) there is nothing to show
  const data = useOptionalTarkovData()?.data
  const appState = useOptionalAppState()
  const { locale } = useLocale()
  const off = useRaidBlocksOff()
  const resources = useMedResources(appState?.raidMode ?? 'pvp')
  const items = useMemo(() => new Map((data?.items ?? []).map((item) => [item.id, item])), [data?.items])
  if (!data) return null
  const kitData: KitData = { items, english: locale === 'en', resources }
  return <>
    {!off.has('meds') && <MedBlock data={kitData} />}
    {!off.has('ammo') && <AmmoBlock data={kitData} />}
    {!off.has('grenades') && <GrenadeBlock data={kitData} />}
  </>
}

const SWITCHES: ReadonlyArray<[RaidBlock, string]> = [['meds', 'Взять медицину'], ['ammo', 'Взять патроны'], ['grenades', 'Взять гранаты']]

/** The small square settings button of «Требования рейда» and its switches. */
export function RaidBlocksSettings() {
  const off = useRaidBlocksOff()
  const exits = useExitRequirementsShown()
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const button = useRef<HTMLButtonElement | null>(null)
  const close = useCallback(() => setAt(null), [])
  const ref = usePopupMenu(at, close)
  const label = uiText('Настройки требований рейда')
  const toggle = () => {
    if (at) { close(); return }
    const box = button.current?.getBoundingClientRect()
    if (box) setAt({ x: Math.max(8, Math.min(box.right - 260, window.innerWidth - 268)), y: box.bottom + 6 })
  }
  const row = (key: string, text: string, on: boolean, change: (on: boolean) => void, hint?: string) => <div className="skill-timer-row" key={key}>
    <span>{uiText(text)}{hint && <small>{uiText(hint)}</small>}</span>
    <button type="button" role="switch" aria-checked={on} aria-label={uiText(text)} className={`toggle ${on ? 'on' : ''}`} onClick={() => change(!on)}><span /></button>
  </div>
  return <>
    <button ref={button} type="button" className={`raid-blocks-settings${at ? ' is-open' : ''}`} aria-label={label} title={label} aria-expanded={Boolean(at)} onMouseDown={(event) => event.stopPropagation()} onClick={toggle}>
      <Settings2 size={13} aria-hidden="true" />
    </button>
    {at && createPortal(<div ref={ref} className="raid-blocks-menu" role="dialog" aria-label={label} style={{ left: at.x, top: at.y }}>
      {SWITCHES.map(([block, text]) => row(block, text, !off.has(block), (on) => setRaidBlockShown(block, on)))}
      {row('exits', 'Требования выхода', exits, setExitRequirementsShown, 'Сигнальный патрон для выхода')}
    </div>, document.body)}
  </>
}
