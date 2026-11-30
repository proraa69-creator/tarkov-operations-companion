import { useEffect, useMemo } from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { Item, PriceQuote, RaidMode } from '../domain/types'
import { FLEA_SOURCE, quoteKind, steadyFleaPrice } from '../domain/itemPrices'
import { dataRoute, gatewayRequest } from './tarkovApi'
import type { MinutePrice, MinutePriceSnapshot } from './tarkovJsonAdapters'
import { onSightingsSent, useScreenPricesVersion, withScreenPrices } from './screenFleaPrices'

/**
 * The flea prices of one mode, fresh every minute (owner, 02.11.2026: «в тир листах цены на предметы не соответствуют
 * барахолке, возьми цены актуальные, и они тоже должны меняться в реальном времени»; the weapon builds too: «цена
 * изменилась на барахолке, сборка тоже изменилась»). Our server's price mirror renews `/v1/data/prices/:mode` every
 * minute (server/src/services/priceMirror.ts, ~90 KB compressed; 60 requests at once cost ~0.3 s measured on the owner's PC), while the whole catalog comes every 10 minutes
 * (catalogRefresh.ts). Only through our server: a development build keeps the catalog's prices.
 */
// Every 15 s while a page with prices is open (owner, 26.11.2026: «все это должно происходить моментально»; 30.11.2026:
// «все игроки берут новую цену уже с сервера»): another player's price read on his screen reaches it within that; this
// app's own at once (screenFleaPrices.ts), and the server's are asked again as soon as it took them. The item card asks
// on each look instead (currentLivePrices).
export const LIVE_PRICES_MS = 15_000
const MINUTE_MS = 60_000

export interface LivePrices {
  /** When the server took these prices (ms). */
  updatedAt?: number
  /** When tarkov.dev itself last renewed a price (ms): what the player is told. */
  pricesAt?: number
  items: ReadonlyMap<string, MinutePrice>
}

const MODE_KEY: Record<RaidMode, string> = { pvp: 'regular', pve: 'pve', seasonal: 'pvp-season' }
const positive = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined

/** The server's minute snapshot of one mode, or null when it is another mode's or empty. */
export function parseLivePrices(body: unknown, mode: RaidMode): LivePrices | null {
  const root = (body && typeof body === 'object' ? (body as { data?: unknown }).data ?? body : {}) as MinutePriceSnapshot
  if (root.mode && root.mode !== MODE_KEY[mode]) return null
  const items = new Map<string, MinutePrice>()
  for (const [id, price] of Object.entries(root.items ?? {})) if (price && typeof price === 'object') items.set(id, price)
  if (!items.size) return null
  const at = root.updatedAt ? Date.parse(root.updatedAt) : Number.NaN
  const renewed = root.pricesAt ? Date.parse(root.pricesAt) : Number.NaN
  return { items, ...(Number.isFinite(at) ? { updatedAt: at } : {}), ...(Number.isFinite(renewed) ? { pricesAt: renewed } : {}) }
}

/** One query of a mode's minute prices for the pages and the item card. */
const livePricesQuery = (mode: RaidMode) => ({
  queryKey: ['live-prices', mode],
  queryFn: async () => parseLivePrices(await gatewayRequest('GET', `/v1/data/prices/${mode}`), mode),
  staleTime: LIVE_PRICES_MS / 2,
  retry: 1,
})

/**
 * This mode's minute prices while a page that shows them is open (null until the first answer, or off the server), with
 * the prices the player's own screen showed over them (src/data/screenFleaPrices.ts). Not `enabled`: never asked for by
 * itself, only what a page or currentLivePrices asked for.
 */
export function useLivePrices(mode: RaidMode, enabled = true): LivePrices | null {
  const screen = useScreenPricesVersion()
  const client = useQueryClient()
  useEffect(() => onSightingsSent((sent) => { if (sent === mode) void client.invalidateQueries({ queryKey: ['live-prices', mode] }) }), [client, mode])
  const { data } = useQuery({ ...livePricesQuery(mode), enabled: enabled && dataRoute() === 'gateway', refetchInterval: LIVE_PRICES_MS })
  const server = data ?? null
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `screen` changes with every price from the screen
  return useMemo(() => withScreenPrices(server, mode), [server, mode, screen])
}

/**
 * This mode's prices as they are now, for the item card (owner, 30.11.2026: «как только я зашел в барахолку, подхватывается
 * цена… сервер уже моментально отдает новую цену»): the server asked when its answer is over ten seconds old, waited for at
 * most `waitMs` (then what is kept), with the player's own screen prices over it.
 */
export async function currentLivePrices(client: QueryClient, mode: RaidMode, waitMs = 1_500): Promise<LivePrices | null> {
  const kept = () => (client.getQueryData(['live-prices', mode]) as LivePrices | undefined) ?? null
  if (dataRoute() !== 'gateway') return withScreenPrices(kept(), mode)
  const asked = client.fetchQuery({ ...livePricesQuery(mode), staleTime: 10_000 }).catch(() => null)
  const fresh = await Promise.race([asked, new Promise<null>((resolve) => setTimeout(() => resolve(null), waitMs))])
  return withScreenPrices(fresh ?? kept(), mode)
}

/** The item with this mode's flea quote at the minute's price: the lowest offer now, else the 24-hour average (steadyFleaPrice). */
export function withLivePrice(item: Item, mode: RaidMode, live: LivePrices | null): Item {
  const price = live?.items.get(item.id)
  if (!price) return item
  const quotes = item.prices ?? []
  const index = quotes.findIndex((quote) => quote.mode === mode && quoteKind(quote) === 'flea')
  const steady = price.noFlea ? undefined : steadyFleaPrice(positive(price.lastLowPrice), positive(price.avg24hPrice))
  if (!steady) return index === -1 ? item : { ...item, prices: quotes.filter((_, at) => at !== index) }
  const { price: value, basis } = steady
  const known = index === -1 ? undefined : quotes[index]
  // The item's own time when the file has it (the catalog's has seconds, the file whole minutes), else when the server asked.
  const renewed = positive(price.at)
  const sameTime = !renewed || (known !== undefined && Math.floor(Date.parse(known.updatedAt) / MINUTE_MS) === renewed)
  if (known && known.price === value && known.basis === basis && sameTime) return item
  const updatedAt = renewed ? new Date(renewed * MINUTE_MS).toISOString() : live?.updatedAt ? new Date(live.updatedAt).toISOString() : known?.updatedAt ?? new Date().toISOString()
  const quote: PriceQuote = { source: known?.source ?? FLEA_SOURCE, kind: 'flea', mode, price: value, basis, updatedAt }
  return { ...item, prices: known ? quotes.map((entry, at) => at === index ? quote : entry) : [...quotes, quote] }
}

/** The catalog's items at the minute's flea prices of this mode (the same array when there are none). */
export function withLivePrices(items: Item[], mode: RaidMode, live: LivePrices | null): Item[] {
  return live ? items.map((item) => withLivePrice(item, mode, live)) : items
}
