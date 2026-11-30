import type { NewYearGift, NewYearGiftResult } from '../account/newYearGifts'

/**
 * The short word that rises where a gift on the tree was clicked (NewYearTree; owner: short texts in the interface): «+1 день»,
 * «Уже получено», «Откроется 1 декабря»… The popup «Вам зачислен 1 день» comes from the server, this is only the touch.
 */
const DECEMBER_1 = { ru: '1 декабря', en: '1 December' }
const OPENS: Record<NewYearGift, { ru: string; en: string }> = {
  ledx: DECEMBER_1,
  bitcoin: DECEMBER_1,
  ration: DECEMBER_1,
}

export function daysRu(days: number) {
  const ones = days % 10, tens = days % 100
  if (ones === 1 && tens !== 11) return `${days} день`
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return `${days} дня`
  return `${days} дней`
}

export function wordFor(gift: NewYearGift, result: NewYearGiftResult, locale: string): { text: string; good: boolean } {
  const en = locale === 'en'
  switch (result.status) {
    case 'granted': return { text: result.days ? (en ? `+${result.days} ${result.days === 1 ? 'day' : 'days'}` : `+${daysRu(result.days)}`) : (en ? 'Found!' : 'Найдено!'), good: true }
    case 'already': return { text: en ? 'Already taken' : 'Уже получено', good: false }
    case 'not-yet': return { text: en ? `Opens on ${OPENS[gift].en}` : `Откроется ${OPENS[gift].ru}`, good: false }
    case 'over': return { text: en ? 'The gifts are over' : 'Подарки закончились', good: false }
    case 'signed-out': return { text: en ? 'Sign in first' : 'Войдите в аккаунт', good: false }
    default: return { text: en ? 'Failed, try later' : 'Не вышло, попробуйте позже', good: false }
  }
}
