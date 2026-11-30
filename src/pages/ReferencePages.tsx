import { matchesSearchQuery } from '../shared/textSearch'
import { setMapFollowEnabled, useMapFollowEnabled } from "../maps/mapFollowSetting";
import { uiLabel, uiText } from '../i18n/renderText'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { rangeEnabled } from "../app/rangeFeature";
import { LoaderCircle } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { TraderQuestBoard } from "../components/TraderQuestBoard";
import { TraderFigure } from "../components/TraderFigure";
import { traderPortrait } from "../data/traderPortraits";
import { useGunsmithAccess } from "../gunsmith/useGunsmithAccess";
import { loyaltyNumeral, traderLevelChoices, type TraderLevelInfo } from "../gunsmith/traderLevels";
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  Crosshair,
  Crown,
  Database,
  Gift,
  HardDrive,
  KeyRound,
  Minus,
  Plus,
  Search,
} from "lucide-react";
import { useTarkovData, useTarkovDataStatus } from "../data/DataProvider";
import { useAppState } from "../state/AppState";
import { formatPrice, timeAgo } from "../shared/format";
import { bestSale, displayPrice, fleaSale, traderQuotes } from "../domain/itemPrices";
import { useLocale } from "../i18n/LocaleProvider";
import { setBossSmoke, setBossTree, useBossSmoke, useBossTree, useTreeOffered } from "../newYear/bossBackdrop";
import { ServerAccountPanel } from "../components/ServerAccountPanel";
import { usesWebAccount } from "../sync/serverSync";
import { EconomyTabs } from "../components/EconomyParts";
import { ammoFromCatalog, caliberLabel, damageText, useAmmoStats, withModePrices } from "../arsenal/ammoSource";
import { sortAmmo, type AmmoOrder } from "../arsenal/ammoOrder";
import { caliberColors } from "../arsenal/caliberColors";
import { effectiveArmorClass } from "../arsenal/ballistics";
import { AmmoScatter, ArmorEffectivenessTable, CaliberLegend } from "../arsenal/BallisticsCharts";
import { BulletDropPanel } from "../arsenal/BulletDrop";
import { BallisticsGuideButton } from "../arsenal/BallisticsGuide";
import { RestockSettingsPanel, TraderRestockTimer } from "../restock/RestockWidgets";
import { setRaidStartNotice, useRaidStartNotice } from "../notifications/raidStartNotice";
import { PHONE_GUNSMITH_VIEWS, PHONE_GUNSMITH_VIEW_LABELS, setPhoneGunsmithView, usePhoneGunsmithView } from "../gunsmith/phoneGunsmithView";

export function EconomyPage() {
  const { data, source } = useTarkovData();
  const { updatedAt } = useTarkovDataStatus();
  const state = useAppState();
  const [query, setQuery] = useState("");
  const rows = useMemo(
    () =>
      data.items
        .flatMap((item) => {
          // Sale options of this mode compared by what the seller keeps: the flea price minus the fee vs the traders.
          const best = bestSale(item, state.raidMode);
          if (!best) return [];
          const flea = fleaSale(item, state.raidMode);
          const nets = [
            ...traderQuotes(item, state.raidMode).map((quote) => quote.price),
            ...(flea ? [flea.net] : []),
          ];
          return [{ item, best, spread: best.net - Math.min(...nets) }];
        })
        .filter(({ item }) => matchesSearchQuery(query, item.name, item.shortName))
        .sort((a, b) => b.best.net - a.best.net),
    [data.items, query, state.raidMode],
  );

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">{uiText(" Рыночная разведка · ")}{uiText(state.raidMode.toUpperCase())}
          </div>
          <h1 className="page-title">{uiText("Экономика")}</h1>
          <p className="page-subtitle">{uiText(" Сравнение источников продажи. Все цены показывают режим и время последнего обновления. ")}</p>
        </div>
        <span className={`tag ${source === "demo" ? "danger" : "green"}`}>
          <Database size={12} />{uiText(" ")}
          {uiText(source === "demo" ? "демо-цены" : `обновлено ${timeAgo(updatedAt)}`)}
        </span>
      </header>
      <EconomyTabs />
      {uiText(source === "demo" && (
        <div
          className="panel"
          style={{
            padding: 14,
            marginBottom: 14,
            borderColor: "#5c4630",
            color: "#d3b485",
          }}
        >
          <AlertTriangle
            size={16}
            style={{ verticalAlign: "middle", marginRight: 8 }}
          />{uiText(" Источник данных временно недоступен. Показаны встроенные демонстрационные значения — не используйте их для точного расчёта сделки. ")}</div>
      ))}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">{uiText("Рейтинг ценности")}</div>
          <div style={{ position: "relative" }}>
            <Search
              size={14}
              style={{
                position: "absolute",
                left: 11,
                top: 11,
                color: "var(--text-dim)",
              }}
            />
            <input
              className="input"
              style={{ height: 35, paddingLeft: 32 }}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={uiText("Найти предмет…")}
            />
          </div>
        </div>
        <div className="panel-body" style={{ overflowX: "auto" }}>
          <table className="price-table">
            <thead>
              <tr>
                <th>{uiText("Предмет")}</th>
                <th>{uiText("Категория")}</th>
                <th>{uiText("Лучший источник")}</th>
                <th>{uiText("Разница")}</th>
                <th>{uiText("Цена")}</th>
              </tr>
            </thead>
            <tbody>
              {uiText(rows.map(({ item, best, spread }) => (
                <tr key={item.id}>
                  <td>
                    <Link
                      to={`/flea?selected=${item.id}`}
                      style={{ display: "flex", alignItems: "center", gap: 10 }}
                    >
                      <img className="item-thumb" src={item.iconUrl} alt={uiText("")} />
                      <span>
                        <strong {...copyNameProps(uiText(item.name))}>{uiText(item.name)}</strong>
                        <small className="dim" style={{ display: "block" }}>
                          {uiText(item.shortName)}
                        </small>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <span className="tag">{uiText(item.category)}</span>
                  </td>
                  <td>{uiText(best.source)}</td>
                  <td className="mono price-up">+{uiText(formatPrice(spread))}</td>
                  <td className="mono">
                    <strong>{uiText(formatPrice(best.net))}</strong>
                    {best.fee ? <small className="dim" style={{ display: "block" }}>{uiText("после комиссии")}</small> : null}
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function KeysPage() {
  const { data } = useTarkovData();
  const state = useAppState();
  const [query, setQuery] = useState("");
  const keys = data.items.filter(
    (item) =>
      item.category === "Ключ" &&
      matchesSearchQuery(query, item.name, item.shortName),
  );
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">{uiText("Доступ и маршруты")}</div>
          <h1 className="page-title">{uiText("Ключи")}</h1>
          <p className="page-subtitle">{uiText(" Где применяется ключ, какое задание открывает и сколько он стоит. ")}</p>
        </div>
        <span className="tag brass">
          <KeyRound size={12} /> {uiText(keys.length)}{uiText(" ключей ")}</span>
      </header>
      <div className="filter-row">
        <div style={{ position: "relative" }}>
          <Search
            size={14}
            style={{
              position: "absolute",
              left: 12,
              top: 13,
              color: "var(--text-dim)",
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 34 }}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={uiText("Номер комнаты или название…")}
          />
        </div>
      </div>
      <div className="grid-3">
        {uiText(keys.map((item) => {
          const map = data.maps.find((entry) => entry.id === item.mapId);
          const quests =
            item.questIds
              ?.map((id) => data.quests.find((entry) => entry.id === id))
              .filter(Boolean) ?? [];
          const price = displayPrice(item, state.raidMode);
          return (
            <article className="panel" key={item.id}>
              <div className="item-detail-visual" style={{ minHeight: 140 }}>
                <img
                  src={item.iconUrl}
                  alt={uiText(item.name)}
                  style={{ maxHeight: 90 }}
                />
              </div>
              <div className="panel-body">
                <div className="eyebrow">{uiText(map?.name ?? "Разные локации")}</div>
                <h3 style={{ margin: "9px 0 7px" }}>{uiText(item.name)}</h3>
                <p className="muted" style={{ minHeight: 58, lineHeight: 1.5 }}>
                  {uiText(item.description)}
                </p>
                <div className="filter-row">
                  {uiText(quests.map(
                    (quest) =>
                      quest && (
                        <span className="tag brass" key={quest.id}>
                          {uiText(quest.name)}
                        </span>
                      ),
                  ))}
                </div>
                <div className="divider" />
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingTop: 13,
                  }}
                >
                  <strong className="mono price-up">
                    {uiText(price ? formatPrice(price.price) : "—")}
                  </strong>
                  <Link
                    className="button small"
                    to={`/flea?selected=${item.id}`}
                  >{uiText(" Подробнее ")}<ArrowUpRight size={13} />
                  </Link>
                </div>
              </div>
            </article>
          );
        }))}
      </div>
    </div>
  );
}

const AMMO_ORDERS: readonly { key: AmmoOrder; label: string; title: string }[] = [
  { key: "penetration", label: "Пробитие", title: "Сначала с самым большим пробитием" },
  { key: "damage", label: "Урон", title: "Сначала с самым большим уроном" },
  { key: "balance", label: "Баланс", title: "Сначала сильные и в уроне, и в пробитии" },
];

const BALLISTICS_TABS = [
  // «Полигон» first, and the tab «Баллистика» opens on (owner, 23.11.2026: «Это у нас будет первая вкладка… сразу вот это
  // открывается тир. Но с тира мы переименуем в полигон»); in test builds only (src/app/rangeFeature.ts)
  { key: "range", label: "Полигон" },
  { key: "scatter", label: "Пробитие и урон" },
  { key: "drop", label: "Падение пули" },
  { key: "armor", label: "Пробитие брони" },
  { key: "rounds", label: "Список патронов" },
] as const;
type BallisticsTab = (typeof BALLISTICS_TABS)[number]["key"];

// «Тир» (owner, 22.11.2026: «Тир у нас будет в баллистике»): the shooting range, in test builds only (src/app/rangeFeature.ts)
const RangeShooting = lazy(() => import("../range/RangeShooting").then((module) => ({ default: module.RangeShooting })));

/**
 * «Баллистика» (sidebar group «Арсенал»): live ammo stats, one table at a time (owner, 06.11.2026: «переключаться между таблицами»,
 * «не чтобы листать вниз, одну страницу»). «Пробитие и урон» first, «Список патронов» on the right, with its order by
 * penetration, damage and balance. The round chosen in one tab is the round of the others; the tab stays in the address.
 */
export function AmmoPage() {
  const { data } = useTarkovData();
  const state = useAppState();
  const { locale } = useLocale();
  const live = useAmmoStats(state.raidMode, locale);
  const ammo = useMemo(
    () => (live.data?.length ? withModePrices(live.data, data.items, state.raidMode) : ammoFromCatalog(data.items, state.raidMode)),
    [live.data, data.items, state.raidMode],
  );
  const { colorOf, ordered } = useMemo(() => caliberColors(ammo), [ammo]);
  const [params, setParams] = useSearchParams();
  const shownTabs = BALLISTICS_TABS.filter((entry) => entry.key !== "range" || rangeEnabled());
  const firstTab: BallisticsTab = shownTabs[0]?.key ?? "scatter";
  const tab: BallisticsTab = shownTabs.find((entry) => entry.key === params.get("tab"))?.key ?? firstTab;
  const openTab = (next: BallisticsTab) => setParams((current) => {
    const value = new URLSearchParams(current);
    if (next === firstTab) value.delete("tab");
    else value.set("tab", next);
    return value;
  }, { replace: true });
  const [caliber, setCaliber] = useState("");
  const [order, setOrder] = useState<AmmoOrder>("penetration");
  const [selectedId, setSelectedId] = useState<string>();
  const filtered = useMemo(
    () => sortAmmo(ammo.filter((round) => !caliber || round.caliber === caliber), order),
    [ammo, caliber, order],
  );
  const selected = filtered.find((round) => round.id === selectedId) ?? filtered[0];
  const isLive = Boolean(live.data?.length);
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">{uiText("Арсенал")}{" · "}{state.raidMode === "seasonal" ? uiText("Сезон") : state.raidMode.toUpperCase()}</div>
          <h1 className="page-title">{uiText("Баллистика")}</h1>
          <p className="page-subtitle">{uiText("Пробитие и урон всех патронов, падение пули по дистанции и шанс пробить броню 1–6 класса.")}</p>
        </div>
        <span className={`tag ${isLive ? "green" : "danger"}`}>
          <Crosshair size={12} />{" "}
          {uiText(isLive ? "Живые данные" : live.isLoading ? "Загрузка данных…" : "Каталог: только урон и пробитие")}
        </span>
      </header>
      <div className="filter-row ballistics-bar">
        <div className="mode-switch ballistics-tabs" role="tablist" aria-label={uiLabel("Баллистика")}>
          {shownTabs.map((entry) => (
            <button key={entry.key} type="button" role="tab" aria-selected={tab === entry.key} className={tab === entry.key ? "active" : ""} onClick={() => openTab(entry.key)}>{uiLabel(entry.label)}</button>
          ))}
        </div>
        {/* «Как работает баллистика» right of the tabs, on every tab (owner, 28.11.2026) */}
        <BallisticsGuideButton />
        {tab !== "range" && <select
          className="select"
          aria-label={uiText("Калибр")}
          value={caliber}
          onChange={(event) => setCaliber(event.target.value)}
        >
          <option value="">{uiText("Все калибры")}</option>
          {ordered.map((entry) => (
            <option key={entry} value={entry}>{caliberLabel(entry)}</option>
          ))}
        </select>}
        {tab === "rounds" && <div className="mode-switch ammo-order" role="group" aria-label={uiLabel("Сначала")}>
          {AMMO_ORDERS.map((entry) => (
            <button key={entry.key} type="button" className={order === entry.key ? "active" : ""} aria-pressed={order === entry.key} title={uiLabel(entry.title)} onClick={() => setOrder(entry.key)}>{uiText(entry.label)}</button>
          ))}
        </div>}
      </div>
      {tab === "range" && <Suspense fallback={<div className="panel range-loading"><LoaderCircle className="spin" size={18} /></div>}><RangeShooting /></Suspense>}
      <div className="ballistics-layout">
        {tab === "scatter" && <section className="panel">
          <div className="panel-header">
            <div className="panel-title">{uiText("Пробитие и урон")}</div>
            <small className="dim">{filtered.length}{uiText(" патронов")}</small>
          </div>
          <div className="panel-body">
            <div className="ballistics-scroll">
              <AmmoScatter ammo={filtered} colorOf={colorOf} selectedId={selected?.id} onSelect={setSelectedId} />
            </div>
            <CaliberLegend calibers={ordered} colorOf={colorOf} active={caliber} onPick={setCaliber} />
          </div>
        </section>}
        {/* «Падение пули» (owner, 17.10.2026): the game's G1 solver, up to four rounds, zeroing 50–200 m. */}
        {tab === "drop" && <section className="panel">
          <div className="panel-header">
            <div className="panel-title">{uiText("Падение пули")}</div>
            <small className="dim">{uiText("до 600 м · сравнение до 4 патронов")}</small>
          </div>
          <div className="panel-body"><BulletDropPanel key={selected?.id} ammo={ammo} selected={selected} colorOf={colorOf} /></div>
        </section>}
        {tab === "armor" && selected && (
          <section className="panel">
            <div className="panel-header">
              <div className="panel-title selected-ammo-head">
                <span className="swatch" style={{ background: colorOf(selected.caliber) }} />
                {uiLabel("Пробитие брони")}{" · "}{selected.shortName}
              </div>
              <span className="ballistics-round">
                <small className="dim">{caliberLabel(selected.caliber)}{" · "}{uiText("пробитие")}{" "}{selected.penetration}</small>
                <select className="select" aria-label={uiText("Патрон")} value={selected.id} onChange={(event) => setSelectedId(event.target.value)}>
                  {filtered.map((round) => <option key={round.id} value={round.id}>{caliberLabel(round.caliber)}{" · "}{round.shortName}</option>)}
                </select>
              </span>
            </div>
            <div className="panel-body"><ArmorEffectivenessTable ammo={selected} /></div>
          </section>
        )}
        {tab === "rounds" && <section className="panel">
          <div className="panel-body" style={{ overflowX: "auto" }}>
            <table className="price-table ammo-table">
              <thead>
                <tr>
                  <th>{uiText("Патрон")}</th>
                  <th>{uiText("Калибр")}</th>
                  <th>{uiText("Урон")}</th>
                  <th>{uiText("Пробитие")}</th>
                  <th>{uiText("Урон броне")}</th>
                  <th>{uiText("Фрагм.")}</th>
                  <th>{uiText("Скорость")}</th>
                  <th>{uiText("Против брони")}</th>
                  <th>{uiText("Цена")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((round) => {
                  const ruleClass = effectiveArmorClass(round.penetration);
                  return (
                    <tr key={round.id} className={round.id === selected?.id ? "ammo-row-selected" : ""} onClick={() => setSelectedId(round.id)}>
                      <td>
                        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          {round.iconUrl ? <img className="item-thumb" src={round.iconUrl} alt="" /> : <span className="swatch" style={{ background: colorOf(round.caliber) }} />}
                          <span>
                            <strong>{round.shortName}</strong>
                            <small className="dim" style={{ display: "block" }}>{round.name}</small>
                          </span>
                        </span>
                      </td>
                      <td>{caliberLabel(round.caliber)}</td>
                      <td className="mono">{damageText(round)}</td>
                      <td>
                        <strong className="mono">{round.penetration}</strong>
                        <div className="priority-bar" style={{ width: 110, marginTop: 6 }}>
                          <span style={{ width: `${Math.min(100, round.penetration * 1.4)}%` }} />
                        </div>
                      </td>
                      <td className="mono">{round.armorDamage === undefined ? "—" : `${round.armorDamage}%`}</td>
                      <td className="mono">{round.fragmentationChance === undefined ? "—" : `${Math.round(round.fragmentationChance * 100)}%`}</td>
                      <td className="mono">{round.initialSpeed ? `${Math.round(round.initialSpeed)} ${uiText("м/с")}` : "—"}</td>
                      <td>
                        <span className={`tag ${ruleClass >= 4 ? "green" : "brass"}`}>
                          {ruleClass ? `${uiText("до класса")} ${ruleClass}` : uiText("ниже 1 класса")}
                        </span>
                      </td>
                      <td className="mono">{round.price ? formatPrice(round.price) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>}
      </div>
    </div>
  );
}

export function HideoutPage() {
  const { data } = useTarkovData();
  const state = useAppState();
  const [selectedId, setSelectedId] = useState(data.hideout[0]?.id ?? "");
  const selected =
    data.hideout.find((station) => station.id === selectedId) ??
    data.hideout[0];
  const currentLevel = selected
    ? (state.activeProfile.modes[state.raidMode].hideoutLevels[selected.id] ??
      0)
    : 0;
  const next = selected?.levels?.find(
    (level) => level.level === currentLevel + 1,
  );
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">{uiText(" Инфраструктура · ")}{uiText(state.raidMode.toUpperCase())}
          </div>
          <h1 className="page-title">{uiText("Убежище")}</h1>
          <p className="page-subtitle">{uiText(" Схематический вид сверху: модули, уровни и требования к постройке. Уровни пока указываются вручную — в журналах EFT нет надёжного снимка убежища. ")}</p>
        </div>
        <span className="tag brass">
          <Boxes size={12} /> {uiText(data.hideout.length)}{uiText(" модулей ")}</span>
      </header>
      <div className="hideout-layout">
        <section className="panel hideout-map" aria-label={uiText("Схема убежища")}>
          <div className="hideout-schematic">
            <div className="hideout-corridor" aria-hidden="true">{uiText("ВХОД ↓")}</div>
            {uiText(data.hideout.map((station, index) => {
              const level =
                state.activeProfile.modes[state.raidMode].hideoutLevels[
                  station.id
                ] ?? 0;
              const layout = station.layout ?? {
                x: 8 + (index % 5) * 20,
                y: 8 + Math.floor(index / 5) * 22,
              };
              return (
                <button
                  key={station.id}
                  className={`hideout-node ${selected?.id === station.id ? "active" : ""} ${level > 0 ? "built" : ""}`}
                  style={{ left: `${layout.x}%`, top: `${layout.y}%` }}
                  onClick={() => setSelectedId(station.id)}
                  title={uiText(station.name)}
                >
                  {uiText(station.imageUrl ? (
                    <img src={station.imageUrl} alt={uiText("")} />
                  ) : (
                    <Boxes size={18} />
                  ))}
                  <span>
                    <strong>{uiText(station.name)}</strong>
                    <small>{uiText(" ур. ")}{uiText(level)}/{uiText(station.maxLevel ?? 0)}
                    </small>
                  </span>
                </button>
              );
            }))}
          </div>
        </section>
        {uiText(selected && (
          <aside className="panel hideout-detail">
            <div className="panel-header">
              <div>
                <div className="eyebrow">{uiText("Модуль")}</div>
                <div className="panel-title">{uiText(selected.name)}</div>
              </div>
              {uiText(selected.imageUrl && <img src={selected.imageUrl} alt={uiText("")} />)}
            </div>
            <div className="panel-body">
              <div className="hideout-level-control">
                <button
                  className="icon-button"
                  onClick={() =>
                    state.setHideoutLevel(
                      selected.id,
                      Math.max(0, currentLevel - 1),
                    )
                  }
                >
                  <Minus size={15} />
                </button>
                <strong>{uiText("Уровень ")}{uiText(currentLevel)}</strong>
                <button
                  className="icon-button"
                  disabled={currentLevel >= (selected.maxLevel ?? 0)}
                  onClick={() =>
                    state.setHideoutLevel(selected.id, currentLevel + 1)
                  }
                >
                  <Plus size={15} />
                </button>
              </div>
              <small className="dim">{uiText("Указано игроком")}</small>
              <div className="divider" style={{ margin: "15px 0" }} />
              <div className="stat-label">
                {uiText(next ? `Для уровня ${next.level}` : "Максимальный уровень")}
              </div>
              {uiText(next?.stationRequirements?.length ? (
                <>
                  <div className="stat-label" style={{ marginTop: 10 }}>{uiText(" Модули ")}</div>
                  {uiText(next.stationRequirements.map((requirement) => (
                    <div className="quest-objective" key={requirement}>
                      <span className="objective-dot" />
                      <span>{uiText(requirement)}</span>
                    </div>
                  )))}
                </>
              ) : null)}
              {uiText(next?.requirements.length ? (
                <>
                  <div className="stat-label" style={{ marginTop: 10 }}>{uiText(" Предметы и условия ")}</div>
                  {uiText(next.requirements.map((requirement) => (
                    <div className="quest-objective" key={requirement}>
                      <span className="objective-dot" />
                      <span>{uiText(requirement)}</span>
                    </div>
                  )))}
                </>
              ) : (
                <p className="muted">
                  {uiText(next
                    ? "Предметные требования не указаны в источнике."
                    : "Дальнейших улучшений нет.")}
                </p>
              ))}
              {uiText(typeof next?.constructionTimeHours === "number" && (
                <p className="muted">{uiText(" Время постройки: ~")}{uiText(next.constructionTimeHours)}{uiText(" ч ")}</p>
              ))}
              <p className="muted">{uiText(next?.bonus ?? selected.bonus)}</p>
              {uiText(selected.levels && selected.levels.length > 1 && (
                <>
                  <div className="divider" style={{ margin: "15px 0" }} />
                  <div className="stat-label">{uiText("Все уровни")}</div>
                  {uiText(selected.levels.map((level) => (
                    <div className="quest-objective" key={level.level}>
                      <span className="objective-dot" />
                      <span>{uiText(" Ур. ")}{uiText(level.level)}:{uiText(" ")}
                        {uiText([
                          ...(level.stationRequirements ?? []),
                          ...level.requirements,
                        ]

                          .join(" · ") || level.bonus)}
                      </span>
                    </div>
                  )))}
                </>
              ))}
            </div>
          </aside>
        ))}
      </div>
    </div>
  );
}

/** The level as in the game: I, II, III, a crown. */
const loyaltyGlyph = (level: number) => (level >= 4 ? <Crown size={13} strokeWidth={2.5} aria-label="IV" /> : loyaltyNumeral(level));

/**
 * The loyalty badge on a trader's card (owner, 04.11.2026: «уровни лояльности торговцев менялись вручную по нажатию на каждый
 * значок»): a click offers the levels; the choice counts everywhere the app uses the level, in this mode (gunsmith/traderLevels.ts),
 * until «из игры» gives it back to what the app reads itself.
 */
function TraderLevelBadge({ info, onLevel }: { info: TraderLevelInfo; onLevel: (key: string, level: number | null) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", outside, true); window.removeEventListener("keydown", key); };
  }, [open]);
  const choose = (level: number | null) => { onLevel(info.key, level); setOpen(false); };
  return (
    <div className="trader-level-box" ref={root}>
      <button type="button" className={`trader-level${info.manual !== undefined ? " is-manual" : ""}`} aria-expanded={open} aria-label={`${uiText("Изменить уровень лояльности")}: ${uiText(info.trader.name)}`} title={uiText("Изменить уровень лояльности")} onClick={() => setOpen((value) => !value)}>
        {loyaltyGlyph(info.level)}
      </button>
      {open && (
        <div className="trader-level-menu" role="radiogroup" aria-label={uiText(info.trader.name)}>
          {traderLevelChoices(info.key).map((level) => <button type="button" key={level} role="radio" aria-checked={info.level === level} onClick={() => choose(level)}>{loyaltyGlyph(level)}</button>)}
          {info.manual !== undefined && <button type="button" className="trader-level-auto" onClick={() => choose(null)}>{uiText("из игры")}</button>}
        </div>
      )}
    </div>
  );
}

export function TradersPage() {
  const { data } = useTarkovData();
  const shop = useGunsmithAccess();
  // The selected trader (and the opened quest) live in the address, so «Назад» returns to the previous quest.
  const [params, setParams] = useSearchParams();
  const selectedTrader = data.traders.find((trader) => trader.id === params.get("trader")) ?? data.traders[0];
  const selectedId = selectedTrader?.id ?? "";
  const setSelectedId = (id: string) => setParams((current) => {
    const next = new URLSearchParams(current);
    next.set("trader", id);
    if (id !== selectedId) next.delete("quest");
    return next;
  });
  const levels = new Map(shop.infos.map((info) => [info.trader.id, info]));
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">{uiText("Контакты")}</div>
          <h1 className="page-title">{uiText("Торговцы")}</h1>
          <p className="page-subtitle">{uiText("Выберите торговца: его задания идут по порядку выдачи в игре. Выполненные зачёркнуты, доступное задание открывается с полным описанием.")}</p>
          <p className="page-subtitle">{uiText("Время рестока — для выбранного режима. Сезон использует время PvP.")}</p>
        </div>
      </header>
      {/* The cards with the selected trader's 3D figure beside them, his quests below (owner, 11.10.2026). */}
      <div className="trader-top">
      <div className="trader-grid">
        {uiText(data.traders.map((trader) => (
          <div className="trader-slot" key={trader.id}>
          <button
            className={`panel trader-card ${selectedId === trader.id ? "active" : ""}`}
            onClick={() => setSelectedId(trader.id)}
            aria-label={uiText(trader.name)}
            aria-pressed={selectedId === trader.id}
          >
            <div className="trader-portrait">
              {uiText(traderPortrait(trader) ? (
                <img src={traderPortrait(trader)} alt={uiText("")} />
              ) : (
                trader.name[0]
              ))}
            </div>
            <span className="trader-caption">
              <strong>{uiText(trader.name)}</strong>
              <TraderRestockTimer trader={trader} />
            </span>
          </button>
          {/* Owner, 04.11.2026: the level as in the game, by what the app knows of this mode. Beside the card, a button of its own. */}
          {levels.has(trader.id) && <TraderLevelBadge info={levels.get(trader.id)!} onLevel={shop.setLevel} />}
          </div>
        )))}
      </div>
      {selectedTrader && <TraderFigure trader={selectedTrader} />}
      </div>
      {selectedTrader && <TraderQuestBoard trader={selectedTrader} />}
    </div>
  );
}

import { ThemePicker } from "../components/ThemePicker";
import { AppUpdateSettings } from "../components/AppUpdateSettings";
import { WindowSettings } from "../components/WindowSettings";
import { AndroidUpdateSettings } from "../mobile/AndroidUpdatePanel";
import { AccountDeletionPanel } from "../account/IosAccount";
import { isAndroidApp, isDesktopShell, hidesPayments, isMobileLayout } from "../platform";
import { BackButtonSettings } from "../mobile/backNavigation";
import { setCurrentTasksView, useCurrentTasksView, type CurrentTasksView } from "../overview/currentTasksView";
import { REWARD_NOTE, SupportButtons } from "../components/SupportButtons";
import { DonateCard } from "../components/DonateCard";
import { GuideReplaySetting } from "../onboarding/GuideReplaySetting";
import { SettingHelp } from "../components/SettingHelp";
import { ClickVolumeSetting } from "../components/ClickVolumeSetting";
import { FONT_SIZES, FONT_SIZE_LABELS, setFontSize, useFontSize } from "../theme/fontSize";
import { RaidToolsSettings, hasRaidTools } from "./RaidToolsSettings";
import { LanguageButtons } from "../components/LanguagePicker";
import { copyNameProps } from '../components/copyName';

/** «Поддержка»: the chat, a bug report with its reward, an idea, and the donation card. */
function SupportPanel() {
  return (
    <section className="panel">
      <div className="panel-header">
        <div className="panel-title">{uiText("Поддержка")}</div>
      </div>
      <div className="panel-body">
        <div className="setting-row">
          <span>
            {/* The same reward as in the report dialog (owner, 12.10.2026: «сюда тоже добавь что за ошибку 1 день»). */}
            <strong>{uiText("Нашли ошибку или есть вопрос?")}<SettingHelp id="support" /> {!hidesPayments() && <span className="tag brass support-reward"><Gift size={11} aria-hidden="true" />{uiText("+2 дня за ошибку")}</span>}</strong>
            <small>{uiText("Напишите нам в чат поддержки, отправьте отчёт об ошибке со скриншотами или поделитесь идеей для приложения.")}{!hidesPayments() && <> {uiText(REWARD_NOTE)}</>}</small>
          </span>
        </div>
        <div className="support-row"><SupportButtons variant="panel" /></div>
        {/* «Поддержать проект» (owner, 13.10.2026): the donation card in this theme's colours. */}
        {!hidesPayments() && <div className="support-row"><DonateCard /></div>}
      </div>
    </section>
  );
}

/** «Оружейник» on the phone (owner, 16.11.2026): a part opens as a window with «Назад» or unfolds under its row. */
function PhoneGunsmithSetting() {
  const view = usePhoneGunsmithView();
  return (
    <div className="setting-row">
      <span>
        <strong>{uiText("Квест оружейника")}<SettingHelp id="phoneGunsmithView" /></strong>
      </span>
      <div className="locale-switch" role="radiogroup" aria-label={uiText("Квест оружейника")}>
        {PHONE_GUNSMITH_VIEWS.map((id) => <button type="button" role="radio" aria-checked={view === id} key={id} className={view === id ? "active" : ""} onClick={() => setPhoneGunsmithView(id)}>{uiText(PHONE_GUNSMITH_VIEW_LABELS[id])}</button>)}
      </div>
    </div>
  );
}

/** «Размер шрифта» (owner, 21.11.2026): the standard text or a little larger, on this device (src/theme/fontSize.ts). */
function FontSizeSetting() {
  const size = useFontSize();
  return (
    <div className="setting-row">
      <span>
        <strong>{uiText("Размер шрифта")}<SettingHelp id="fontSize" /></strong>
      </span>
      <div className="locale-switch" role="radiogroup" aria-label={uiText("Размер шрифта")}>
        {FONT_SIZES.map((id) => <button type="button" role="radio" aria-checked={size === id} key={id} className={size === id ? "active" : ""} onClick={() => setFontSize(id)}>{uiText(FONT_SIZE_LABELS[id])}</button>)}
      </div>
    </div>
  );
}

function CurrentTasksViewSetting() {
  const view = useCurrentTasksView();
  const choices: Array<[CurrentTasksView, string]> = [["expand", "Разворачивать список"], ["scroll", "Прокручивать список"]];
  return (
    <div className="setting-row">
      <span>
        <strong>{uiText("Текущие задания")}<SettingHelp id="currentTasksView" /></strong>
      </span>
      <div className="locale-switch" role="radiogroup" aria-label={uiText("Текущие задания")}>
        {choices.map(([id, name]) => <button type="button" role="radio" aria-checked={view === id} key={id} className={view === id ? "active" : ""} onClick={() => setCurrentTasksView(id)}>{uiText(name)}</button>)}
      </div>
    </div>
  );
}

/** «Перемещать карту к точке» (report 143): whether the map flies to a picked point (src/maps/mapFollowSetting.ts). */
function MapFollowSetting() {
  const follow = useMapFollowEnabled();
  return (
    <div className="setting-row">
      <span>
        <strong>{uiText("Перемещать карту к точке")}<SettingHelp id="mapFollow" /></strong>
        <small>{uiText("При нажатии на метку и после галочки в квесте")}</small>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={follow}
        aria-label={uiText("Перемещать карту к точке")}
        className={`toggle ${follow ? "on" : ""}`}
        onClick={() => setMapFollowEnabled(!follow)}
      >
        <span />
      </button>
    </div>
  );
}

/** «Рейд начался» (owner, 15.11.2026): the small card when the raid itself begins (src/notifications/RaidStartNotifier.tsx). */
function RaidStartSetting() {
  const on = useRaidStartNotice();
  return (
    <div className="setting-row">
      <span>
        <strong>{uiText("Уведомление о начале рейда")}<SettingHelp id="raidStartNotice" /></strong>
        <small>{uiText("Когда загрузка закончилась и рейд начался")}</small>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={uiText("Уведомление о начале рейда")}
        className={`toggle ${on ? "on" : ""}`}
        onClick={() => setRaidStartNotice(!on)}
      >
        <span />
      </button>
    </div>
  );
}

export function SettingsPage() {
  const { source } = useTarkovData();
  const { updatedAt } = useTarkovDataStatus();
  // drawn again in the language chosen (its own words come through uiText)
  useLocale();
  // «Дым за боссами» and, in the New Year season on the PC, «Ёлка»: never both on (src/newYear/bossBackdrop.ts)
  const raidSmoke = useBossSmoke();
  const treeOffered = useTreeOffered();
  const bossTree = useBossTree();
  const raidTools = hasRaidTools();
  const support = <SupportPanel />;
  const interfacePanel = (
    <section className="panel">
      <div className="panel-header">
        <div className="panel-title">{uiText("Интерфейс")}</div>
      </div>
      <div className="panel-body">
        <div className="setting-row">
          <span>
            <strong>{uiText("Дым за боссами")}<SettingHelp id="raidSmoke" /></strong>
            <small>{uiText("Сигнальный дым в карточке рейда на обзоре")}</small>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={raidSmoke}
            aria-label={uiText("Дым за боссами")}
            className={`toggle ${raidSmoke ? "on" : ""}`}
            onClick={() => setBossSmoke(!raidSmoke)}
          >
            <span />
          </button>
        </div>
        {/* Owner, 27.11.2026: «сделай просто в настройках кнопку елки. Она появляется и все, и исчезает». */}
        {treeOffered && <div className="setting-row">
          <span>
            <strong>{uiText("Ёлка")}<SettingHelp id="newYearTree" /></strong>
            <small>{uiText("Новогодняя ёлка в карточке рейда на обзоре")}</small>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={bossTree}
            aria-label={uiText("Ёлка")}
            className={`toggle ${bossTree ? "on" : ""}`}
            onClick={() => setBossTree(!bossTree)}
          >
            <span />
          </button>
        </div>}
        {/* The colour scheme and the language are in the top bar on the PC (owner, 28.10.2026: «убери из настроек, у нас
            есть наверху»); the phone keeps them here. */}
        {isMobileLayout() && <ThemePicker />}
        {isMobileLayout() && <div className="setting-row">
          <span>
            <strong>{uiText("Язык интерфейса")}<SettingHelp id="language" /></strong>
            <small>{uiText("Первая версия")}</small>
          </span>
          <LanguageButtons />
        </div>}
        <MapFollowSetting />
        <RaidStartSetting />
        {/* «Показывать требования для выхода» moved to «Требования рейда»'s own settings (owner, 30.11.2026) */}
        <FontSizeSetting />
        <ClickVolumeSetting />
        {!isMobileLayout() && <CurrentTasksViewSetting />}
        <GuideReplaySetting />
        {isMobileLayout() && <BackButtonSettings />}
        {isMobileLayout() && <PhoneGunsmithSetting />}
      </div>
    </section>
  );
  const dataPanel = (
    <section className="panel">
      <div className="panel-header">
        {/* uiLabel: «Данные» is also the short name of a game item, which read «PMC» in English. */}
        <div className="panel-title">{uiLabel("Данные")}</div>
      </div>
      <div className="panel-body">
        {/* No «Каталог» counts row (owner, 28.10.2026: «удали строку каталог… задания, предметы, карты»). */}
        {/* iPhone: no app update in the app (owner, 17.10.2026: «функции автообновления на айфоне не будет, на андроиде да»). */}
        {isAndroidApp() ? <AndroidUpdateSettings /> : isDesktopShell() ? <AppUpdateSettings /> : null}
        {/* Report 261: «Автозапуск» and what the window's cross does. */}
        {isDesktopShell() && !isAndroidApp() ? <WindowSettings /> : null}
      </div>
    </section>
  );
  const restockPanel = (
    <section className="panel">
      <div className="panel-header">
        <div className="panel-title">{uiText("Ресток торговцев")}</div>
      </div>
      <div className="panel-body">
        <RestockSettingsPanel />
      </div>
    </section>
  );
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">{uiText("Система")}</div>
          <h1 className="page-title">{uiText("Настройки")}</h1>
          <p className="page-subtitle">{uiText(" Локальные предпочтения и управление данными аккаунта. ")}</p>
        </div>
        <span className={`tag ${source === "demo" ? "danger" : "green"}`}>
          <HardDrive size={12} />{uiText(" ")}
          {uiText(source === "demo" ? "Демо-режим" : `Данные ${timeAgo(updatedAt)}`)}
        </span>
      </header>
      {/* The PC app: the item key and the position, the settings of the former «Мини Карта» page (owner, 15.10.2026), and
          the rest continues its two columns: «Поддержка», «Данные» and «Ресток торговцев» one under the other on the right
          (owner, 04.11.2026), with no gap under the shorter one. Elsewhere (site, phone) one grid of the same panels. */}
      {raidTools
        ? <RaidToolsSettings left={interfacePanel} right={<>{support}{dataPanel}{restockPanel}</>} />
        : <div className="settings-grid">{interfacePanel}{support}{dataPanel}{restockPanel}</div>}
      {/* The phone always talks to raidos.app (owner, 13.10.2026: «убрать в настройках адрес сервера»); a QR sign-in from
          the desktop app still brings its own server along (mobile/DeepLinkLogin.tsx). */}
      {usesWebAccount() && (
        <div className="settings-server stack">
          <ServerAccountPanel />
          {/* Android and iPhone: «Удаление аккаунта» (10 days, cancellable) in Settings (owner, 20.10.2026). */}
          <AccountDeletionPanel />
        </div>
      )}
    </div>
  );
}
