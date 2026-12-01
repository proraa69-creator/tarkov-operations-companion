/**
 * «Сообщить об ошибке» categories (owner, 13.10.2026: «там должна быть категория бага, типо квест, функция итд придумай
 * по всем где может быть проблема»), shared by the app's report window (src/components/SupportButtons.tsx) and the
 * server's validation and statistics (server/src/services/bugReportStore.ts).
 */
export const REPORT_CATEGORIES = [
  'quest', 'map', 'minimap', 'progress', 'kappa', 'item-info', 'bosses', 'traders', 'flea', 'hideout', 'gunsmith',
  'ballistics', 'squad', 'account', 'subscription', 'update', 'performance', 'interface', 'other',
] as const
export type ReportCategory = typeof REPORT_CATEGORIES[number]

export const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
  quest: 'Квест',
  map: 'Карта и метки',
  // The key stays for the reports saved before; the in-game minimap went on 15.10.2026.
  minimap: 'Местоположение на карте',
  progress: 'Прогресс и синхронизация с игрой',
  kappa: 'Каппа и сбор предметов',
  'item-info': 'Информация о предмете в рейде',
  bosses: 'Боссы',
  traders: 'Торговцы',
  flea: 'Барахолка и цены',
  hideout: 'Убежище',
  gunsmith: 'Оружейник и сборки',
  ballistics: 'Баллистика и патроны',
  squad: 'Отряд и друзья',
  account: 'Аккаунт и вход',
  subscription: 'Подписка и оплата',
  update: 'Обновление приложения',
  performance: 'Скорость и зависания',
  interface: 'Интерфейс и перевод',
  other: 'Другое',
}

/**
 * The categories in groups (owner, 11.11.2026: «придумай сортировку по категориям, то есть не общий список, а должно быть
 * например Квесты и карта, сделай общие категории при нажатии, будет следующее окно и выбор конкретной темы. должна быть
 * кнопка назад»). A group of one category is that category at once.
 */
export const REPORT_CATEGORY_GROUPS = [
  // «Карта и метки» is not offered any more (owner, 01.12.2026: «Карты и метки убрать»); its key stays for the reports saved
  // before. «Квест» shows as its four problems (QUEST_ISSUES_OFFERED), each a topic of its own.
  { id: 'quests-map', title: 'Квесты и карта', categories: ['quest', 'minimap', 'kappa', 'bosses'] },
  { id: 'items-trade', title: 'Предметы и торговля', categories: ['item-info', 'flea', 'traders', 'hideout'] },
  { id: 'weapons', title: 'Оружие и патроны', categories: ['gunsmith', 'ballistics'] },
  { id: 'progress-squad', title: 'Прогресс и отряд', categories: ['progress', 'squad'] },
  { id: 'account', title: 'Аккаунт и оплата', categories: ['account', 'subscription'] },
  { id: 'app', title: 'Работа приложения', categories: ['update', 'performance', 'interface'] },
  { id: 'other', title: 'Другое', categories: ['other'] },
] as const satisfies ReadonlyArray<{ id: string; title: string; categories: readonly ReportCategory[] }>
export type ReportCategoryGroupId = typeof REPORT_CATEGORY_GROUPS[number]['id']
export const reportCategoryGroup = (category: ReportCategory) => REPORT_CATEGORY_GROUPS.find((group) => (group.categories as readonly ReportCategory[]).includes(category))

/**
 * What is wrong with a quest (the «Квест» category). The server takes them all: an app of 0.6.0.234 may still send
 * «extra-point», one before 01.12.2026 «changed» or «other». `raid-items`: an item the quest needs in the raid is missing
 * from «Требования рейда» (the report carries the item).
 */
export const QUEST_ISSUES = ['wrong-point', 'missing-point', 'extra-point', 'wrong-text', 'changed', 'other', 'raid-items'] as const
export type QuestIssue = typeof QUEST_ISSUES[number]
/**
 * What the report window offers, as topics of «Квесты и карта» (owner, 01.12.2026: «Изменилось местоположение квеста, не
 * хватает точки, неверное описание, изменились требования рейда»; «Неверные условия» not).
 */
export const QUEST_ISSUES_OFFERED: readonly QuestIssue[] = ['wrong-point', 'missing-point', 'wrong-text', 'raid-items']

export const QUEST_ISSUE_LABELS: Record<QuestIssue, string> = {
  'wrong-point': 'Изменилось местоположение квеста',
  'missing-point': 'Не хватает точки',
  'extra-point': 'Дополнительная точка',
  'wrong-text': 'Неверное описание',
  changed: 'Квест изменился в игре',
  other: 'Другое',
  'raid-items': 'Изменились требования рейда',
}

/** The game mode the player saw it in (quests can differ between PvP, PvE and Season). */
export const REPORT_MODES = ['pvp', 'pve', 'seasonal'] as const
export type ReportMode = typeof REPORT_MODES[number]

/**
 * Players' points «сходятся» (owner: «если она сходится 2-3-4 раза значит буду в ручную менять») when they are for the
 * same quest on the same map within this many game metres of each other.
 */
export const MATCH_RADIUS_M = 15
/** From this many agreeing players a request is marked as confirmed for the owner. */
export const MATCHES_CONFIRMED = 2
