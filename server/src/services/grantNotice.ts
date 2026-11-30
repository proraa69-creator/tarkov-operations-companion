import type { NewYearGift } from '../../../src/shared/newYearGifts.js'

/**
 * The popup that granted days bring to the player's apps (owner, 02.11.2026: «когда я зачисляю бонусные дни за отчет или
 * еще что либо, у человека в окне должно появлятся окно в котором написано "Вам зачислено N дней за отчет. Спасибо"»):
 * a personal announcement (NoticeStore.personal). A reward names the report or the idea (routes/bugReports.ts gives the
 * reason «Отчёт об ошибке №N» / «Предложение №N»); the owner's own reason for other grants stays in the admin panel.
 */
export interface NoticeTexts { title: string; text: string; titleEn: string; textEn: string }

export function grantNoticeTexts(days: number, reason: string): NoticeTexts {
  const what = /^Отчёт об ошибке №/.test(reason) ? { ru: ' за отчёт', en: ' for your report' }
    : /^Предложение №/.test(reason) ? { ru: ' за предложение', en: ' for your idea' }
      : { ru: '', en: '' }
  return { title: `${creditedRu(days)}${what.ru}`, text: 'Спасибо!', titleEn: `${daysEn(days)} added${what.en}`, textEn: 'Thank you!' }
}

/**
 * «Взял в работу» (owner, 06.11.2026: «у человека появляется уведомление, что его отчет принят в работу. Чтобы они видели, что
 * работа ведется по их заявкам»). The number and the topic (owner, 08.11.2026: «должна писаться номер заявки и тема»).
 */
export function reportTakenNoticeTexts(id: number, kind: 'bug' | 'idea', topic = ''): NoticeTexts {
  return kind === 'idea'
    ? { title: `Предложение №${id} принято в работу`, text: thanks(topic, 'Спасибо!'), titleEn: `Your idea №${id} is being worked on`, textEn: thanks(topic, 'Thank you!') }
    : { title: `Отчёт №${id} принят в работу`, text: thanks(topic, 'Спасибо!'), titleEn: `Your report №${id} is being worked on`, textEn: thanks(topic, 'Thank you!') }
}

/** «Тема». Спасибо! — the topic as the player wrote it, on one line and not too long for the window. */
function thanks(topic: string, word: string) {
  const line = topic.replace(/\s+/g, ' ').trim()
  if (!line) return word
  const short = line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line
  return `«${short}». ${word}`
}

/**
 * «Готово», the same window as at «Взял в работу». The owner's press (owner, 25.11.2026: «По нажатию „Готово“ пиши, что ваша заявка
 * будет готова в следующем обновлении»): the fix comes with the next update. `live`: the release that carries it is out already, or
 * the point stands on the map (services/releaseReports.ts, «Принять точку»): it is ready now. A bug and an idea read alike.
 */
export function reportDoneNoticeTexts(id: number, _kind: 'bug' | 'idea', topic = '', live = false): NoticeTexts {
  return live
    ? { title: `Ваша заявка №${id} готова`, text: thanks(topic, 'Спасибо!'), titleEn: `Your request №${id} is ready`, textEn: thanks(topic, 'Thank you!') }
    : { title: `Ваша заявка №${id} будет готова в следующем обновлении`, text: thanks(topic, 'Спасибо!'), titleEn: `Your request №${id} will be ready in the next update`, textEn: thanks(topic, 'Thank you!') }
}

/**
 * The icicles' Easter egg (routes/icicleBonus.ts): the owner's own words (owner, 26.11.2026: «хорошая работа, вот вам бонус, один
 * день»).
 */
export function icicleBonusNoticeTexts(): NoticeTexts {
  return { title: 'Хорошая работа!', text: 'Вот вам бонус: один день.', titleEn: 'Good job!', textEn: 'Here is your bonus: one day.' }
}

/** The free days of the one-time bonus to the accounts that never paid (services/trialBonus.ts). */
export function trialBonusNoticeTexts(days: number): NoticeTexts {
  return { title: `${creditedRu(days)} пробного периода`, text: 'Спасибо, что пользуетесь Raid OS!', titleEn: `${daysEn(days)} of free trial added`, textEn: 'Thank you for using Raid OS!' }
}

/** The free days that start with the first raid (services/trialBonus.ts grantRaidTrialBonus, owner 08.11.2026). */
export function raidTrialBonusNoticeTexts(days: number): NoticeTexts {
  return { title: `${creditedRu(days)} пробного периода`, text: 'Отсчёт начнётся с первого рейда.', titleEn: `${daysEn(days)} of free trial added`, textEn: 'They start with your first raid.' }
}

/**
 * «Новогодние подарки» on the app's tree (services/newYearGifts.ts, owner 26.11.2026): what lies under it (the ration, «Вам
 * зачислено 2 дня»), what hangs on it.
 */
export function newYearGiftNoticeTexts(gift: NewYearGift, days: number): NoticeTexts {
  const text = gift === 'ration' ? { ru: 'Пасхалка под ёлкой найдена!', en: 'You found the easter egg under the tree!' }
    : { ru: 'Пасхалка на ёлке найдена!', en: 'You found the tree\'s easter egg!' }
  return { title: creditedRu(days), text: text.ru, titleEn: `${daysEn(days)} added`, textEn: text.en }
}

/** «Вам зачислен 1 день», «Вам зачислено 2 дня», «Вам зачислено 5 дней», «Вам зачислен 21 день». */
function creditedRu(days: number) {
  const ones = days % 10
  const tens = days % 100
  if (ones === 1 && tens !== 11) return `Вам зачислен ${days} день`
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return `Вам зачислено ${days} дня`
  return `Вам зачислено ${days} дней`
}

const daysEn = (days: number) => `${days} ${days === 1 ? 'day' : 'days'}`
