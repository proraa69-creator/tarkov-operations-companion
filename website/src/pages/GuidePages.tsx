import { Archive, ClipboardList, Crosshair, Download, Map as MapIcon, Route, Users, Wrench } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Reveal } from '../components/Reveal'
import { stagger } from '../hooks/motion'
import { tr } from '../i18n'
import '../guides.css'

/**
 * «Квесты» and «Карты» (owner, 01.12.2026: «чтобы наш сайт появлялся в поиске по ключевым словам "квесты, карты,
 * тарков"»): two short public pages about what Raid OS does with quests and maps, written into ready HTML at build time
 * (scripts/prerender-website.mjs) so search engines read them without running scripts. Every claim is one the home page
 * already makes (components/promo/Presentation.tsx); nothing about where the app gets its data.
 */

type Card = { icon: ReactNode; title: string; text: string }

const QUEST_CARDS: Card[] = [
  { icon: <ClipboardList />, title: 'Прогресс без ручных отметок', text: 'Приняли задание в игре — оно уже в приложении. PvP, PvE и Сезон — отдельно.' },
  { icon: <MapIcon />, title: 'Квесты на карте', text: 'Точки ваших заданий на карте локации — по этажам.' },
  { icon: <Route />, title: 'План рейда', text: 'Где больше всего ваших заданий, какие ключи и предметы взять с собой.' },
  { icon: <Archive />, title: 'Путь к Каппе', text: 'Задания для Каппы и все 44 предмета «Коллекционера».' },
  { icon: <Wrench />, title: '«Оружейник»', text: 'Сборка для каждой части: детали, цены и кто их продаёт.' },
  { icon: <Users />, title: 'Квесты отряда', text: 'Общие квесты с друзьями по картам и с какой карты начать.' },
]

const TRADERS = ['Прапор', 'Терапевт', 'Лыжник', 'Миротворец', 'Механик', 'Барахольщик', 'Егерь', 'Реф', 'Смотритель']

const MAP_FEATURES = ['Выходы ЧВК и диких', 'Точки ваших квестов', 'Документы боевого пропуска', 'Ваша точка на карте по скриншоту из рейда', 'Боссы и места их появления']

/** The locations of «Карты» in the app (src/data/demo.ts), with the same short lines. */
const MAPS: Array<[name: string, line: string]> = [
  ['Таможня', 'Промышленная зона и общежития'],
  ['Лес', 'Открытая местность и лагеря'],
  ['Развязка', 'Торговый комплекс ULTRA'],
  ['Берег', 'Санаторий и прибрежные деревни'],
  ['Резерв', 'Военная база и бункеры'],
  ['Маяк', 'Очистные сооружения и побережье'],
  ['Улицы Таркова', 'Плотная городская застройка'],
  ['Завод', 'Ближний бой и быстрые рейды'],
  ['Эпицентр', 'Центр Таркова для новых бойцов'],
  ['Лаборатория', 'Секретный комплекс TerraGroup'],
  ['Лабиринт', 'Подземный комплекс и закрытые коридоры'],
  ['Терминал', 'Военный морской порт'],
  ['Ледокол', 'Замёрзшее судно и служебные палубы'],
]

function GuideHeader({ eyebrow, title, lead }: { eyebrow: string; title: string; lead: string }) {
  return (
    <header className="page-header about-head">
      <div>
        <div className="eyebrow stagger" style={stagger(0)}>{tr(eyebrow)}</div>
        <h1 className="page-title stagger" style={stagger(1)}>{tr(title)}</h1>
        <p className="page-subtitle stagger" style={stagger(2)}>{tr(lead)}</p>
      </div>
    </header>
  )
}

function GuideFooter({ other }: { other: { to: string; label: string } }) {
  return (
    <Reveal className="panel contact-card guide-cta">
      <div className="contact-text">
        <h2>{tr('Raid OS для Windows')}</h2>
        <p>{tr('Квесты, карты, цены и отряд — в одном окне. Не вмешивается в игру.')}</p>
      </div>
      <div className="contact-actions">
        <Link to="/download" className="button primary"><Download aria-hidden="true" />{tr('Скачать приложение')}</Link>
        <Link to={other.to} className="button">{tr(other.label)}</Link>
      </div>
    </Reveal>
  )
}

export function QuestsPage() {
  return (
    <div className="page">
      <div className="container narrow">
        <GuideHeader eyebrow="Квесты" title="Квесты Escape from Tarkov" lead="Raid OS ведёт ваши квесты в Таркове сам: что принято, что выполнено и куда идти дальше." />
        <div className="about-grid">
          {QUEST_CARDS.map((card, index) => (
            <Reveal key={card.title} className="panel about-card" delay={(index % 2) * 90}>
              <div className="about-icon" aria-hidden="true">{card.icon}</div>
              <h2>{tr(card.title)}</h2>
              <p>{tr(card.text)}</p>
            </Reveal>
          ))}
        </div>
        <Reveal className="panel guide-block">
          <h2>{tr('Квесты всех торговцев')}</h2>
          <ul className="guide-tags">{TRADERS.map((trader) => <li key={trader}>{tr(trader)}</li>)}</ul>
        </Reveal>
        <GuideFooter other={{ to: '/maps', label: 'Карты Таркова' }} />
      </div>
    </div>
  )
}

export function MapsPage() {
  return (
    <div className="page">
      <div className="container narrow">
        <GuideHeader eyebrow="Карты" title="Карты Таркова" lead="Карты всех локаций Escape from Tarkov — по этажам, с выходами и точками ваших квестов." />
        <Reveal className="panel guide-block">
          <h2>{tr('Что есть на карте')}</h2>
          <ul className="guide-points">{MAP_FEATURES.map((point) => <li key={point}><Crosshair aria-hidden="true" />{tr(point)}</li>)}</ul>
        </Reveal>
        <h2 className="guide-heading">{tr('Локации')}</h2>
        <ul className="guide-maps">
          {MAPS.map(([name, line]) => (
            <li key={name} className="panel">
              <h3>{tr(name)}</h3>
              <p>{tr(line)}</p>
            </li>
          ))}
        </ul>
        <GuideFooter other={{ to: '/quests', label: 'Квесты Escape from Tarkov' }} />
      </div>
    </div>
  )
}
