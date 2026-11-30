/**
 * Russian words tarkov.dev's Russian file left in English (owner, 30.11.2026: «квесты, которые у нас на английском языке были…
 * переведи их… нам нужно, чтобы перевод был полный»). Keyed as tarkov.dev's dictionary keys them: an objective's id, a quest's
 * «<id> name». Used only where that file has no Russian of its own (catalogSource.ts fetchTranslated), so a translation it
 * gets later wins. The words are the game's, from the Russian EFT wiki's objective templates (30.11.2026); an objective
 * tarkov.dev folds into one («найти в рейде» and «передать» as one hand-over) gets both in one line.
 */
export const RU_TASK_TEXT: Readonly<Record<string, string>> = {
  // «Мирный атом» (Peacekeeper, Icebreaker)
  '69ce1f84ebbdbf36a200627e': 'Найти журнал контроля ЯЭУ на локации Ледокол',
  '69ce1f84ebbdbf36a200627f': 'Передать найденный предмет',
  // «Судовая электрика» (Peacekeeper, Icebreaker)
  '69e5593e3f425636f1d762d9': 'Отремонтировать оборудование в помещении автоматики по пути в машинное отделение на локации Ледокол',
  '69e5594c6dd4d9e12fa3de0d': 'Отремонтировать оборудование в помещении автоматики под машинным отделением на локации Ледокол',
  '69e559525afcf4e746e98e33': 'Отремонтировать оборудование в помещении автоматики рядом с кладовой на локации Ледокол',
  '69e559bf4b53b554a2779130': 'Установить устройство взлома в центральном посту управления на локации Ледокол',
  // «Биохимия» (Therapist, Icebreaker)
  '69ce213a298a6529b30d7136': 'Найти в рейде и передать полуавтоматические биохимические анализаторы Aceso Xpress',
}

const CYRILLIC = /[а-яё]/i

/** tarkov.dev's Russian dictionary with our words where it has none, or only English. The same object when nothing is missing. */
export function withRussianTaskText(dictionary: Record<string, unknown>, text: Readonly<Record<string, string>> = RU_TASK_TEXT): Record<string, unknown> {
  const missing = Object.entries(text).filter(([key]) => typeof dictionary[key] !== 'string' || !CYRILLIC.test(dictionary[key] as string))
  return missing.length ? { ...dictionary, ...Object.fromEntries(missing) } : dictionary
}
