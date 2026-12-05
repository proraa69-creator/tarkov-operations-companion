import { FEATURE_PHRASES } from './uiEnglishFeatures'
import { GOON_PHRASES } from './uiEnglishGoons'
import { MAP_PHRASES, MAP_RULES } from './uiEnglishMap'
import { SERVER_PHRASES } from './uiEnglishServer'
import { SERVER_STATUS_PHRASES } from './uiEnglishServerStatus'
import { THEME_PHRASES } from './uiEnglishThemes'
import { MOBILE_PHRASES } from './uiEnglishMobile'
import { SETTINGS_AREA_PHRASES } from './uiEnglishSettingsArea'
import { ACCOUNT_PHRASES, ACCOUNT_RULES } from './uiEnglishAccount'
import { OWNER_SITE_PHRASES } from './uiEnglishOwnerSite'
import { OWNER_ADMIN_PHRASES, OWNER_ADMIN_RULES } from './uiEnglishOwnerAdmin'
import { PAYMENT_PHRASES } from './uiEnglishPayments'
import { PHONE_PHRASES } from './uiEnglishPhone'
import { EMAIL_PHRASES } from './uiEnglishEmail'
import { ACCOUNT_GATE_PHRASES } from './uiEnglishAccountGate'
import { QUEST_PHRASES, QUEST_RULES } from './uiEnglishQuests'
import { MINIMAP_PAGE_PHRASES } from './uiEnglishMinimap'
import { NO_OVERLAY_PHRASES } from './uiEnglishNoOverlay'
import { BOSS_INFO_PHRASES } from './uiEnglishBossInfo'
import { GAME_DATA_PHRASES } from './uiEnglishGameData'
import { BOSS_SUPPLEMENT_PHRASES } from './uiEnglishBossSupplement'
import { PAYWALL_PHRASES } from './uiEnglishPaywall'
import { IOS_PHRASES } from './uiEnglishIos'
import { ECONOMY_PHRASES } from './uiEnglishEconomy'
import { HIDEOUT_VIEW_PHRASES } from './uiEnglishHideoutView'
import { ARSENAL_PHRASES } from './uiEnglishArsenal'
import { GUN_BUILDER_PHRASES } from './uiEnglishGunBuilder'
import { RAID_PREP_PHRASES } from './uiEnglishRaidPrep'
import { SQUAD_PHRASES } from './uiEnglishSquad'
import { WORLD_MAP_PHRASES } from './uiEnglishWorldMap'
import { SERVER_UPDATE_PHRASES } from './uiEnglishServerUpdate'
import { SUPPORT_PHRASES } from './uiEnglishSupport'
import { SUPPORT_CHAT_PHRASES } from './uiEnglishSupportChat'
import { STICKER_PHRASES } from './uiEnglishStickers'
import { OVERVIEW_PHRASES } from './uiEnglishOverview'
import { GUNSMITH_PHRASES } from './uiEnglishGunsmith'
import { LOG_SEARCH_PHRASES } from './uiEnglishLogs'
import { CHARACTER_PHRASES, CHARACTER_RULES } from './uiEnglishCharacter'
import { REQUESTS_KEY_PHRASES } from './uiEnglishRequestsKey'
import { REPORTS_TABLE_PHRASES } from './uiEnglishReports'
// First in the list: a word the other dictionaries already translate keeps their English.
import { SUGGEST_POINT_PHRASES } from './uiEnglishSuggestPoint'
import { REPORT_FIX_PHRASES } from './uiEnglishReportFix'
import { NOTICE_PHRASES } from './uiEnglishNotices'
import { QUEST_CONDITION_PHRASES, QUEST_CONDITION_RULES } from './uiEnglishQuestConditions'
import { KEY_DOOR_PHRASES } from './uiEnglishKeyDoors'
import { QUEST_EDITOR_PHRASES, QUEST_EDITOR_RULES } from './uiEnglishQuestEditor'
import { POINT_CONSTRUCTOR_PHRASES, POINT_CONSTRUCTOR_RULES } from './uiEnglishPointConstructor'
import { EVENT_QUEST_PHRASES, EVENT_QUEST_RULES } from './uiEnglishEventQuests'
import { ADMIN_PANEL_PHRASES, ADMIN_PANEL_RULES } from './uiEnglishAdminPanel'
import { SCREEN_PHRASES, SCREEN_RULES } from './uiEnglishScreen'
import { PLAYER_SCREEN_PHRASES, PLAYER_SCREEN_RULES, PLAYER_SCREEN_WORDS } from './uiEnglishPlayerScreens'

const PHRASES: Array<[string, string]> = [
  ['Следующий рейд начинается здесь', 'Your next raid starts here'],
  ['Оперативный штаб', 'Operations center'], ['Открыть карту', 'Open map'],
  ['Текущие задания', 'Current tasks'], ['Доступные задания', 'Available tasks'], ['Выполненные', 'Completed'],
  ['Недоступные', 'Locked'], ['Все задания', 'All tasks'], ['Мои задания', 'Current tasks'],
  ['Прогресс', 'Progress'], ['Капа', 'Kappa'], ['Кочевники', 'Goons'], ['Нет данных', 'No data'],
  ['обновление каждую минуту', 'updates every minute'], ['ПЛАН РЕЙДА', 'RAID PLAN'],
  ['Построить маршрут', 'Build route'], ['Задания', 'Tasks'], ['Выбрать карту', 'Choose map'],
  ['Приоритет карт', 'Map priority'], ['Все карты', 'All maps'], ['Любая карта', 'Any map'],
  ['Требования рейда', 'Raid requirements'], ['Рынок · избранное', 'Market · favorites'], ['Подробнее', 'Details'],
  ['лучшее предложение', 'best offer'], ['Добавлено с барахолки', 'Added from flea market'],
  ['Взять и заложить', 'Take and plant'], ['Взять для маркировки', 'Take for marking'], ['Взять ключ', 'Take key'],
  ['Взять с собой', 'Bring along'], ['Передать торговцу', 'Hand over to trader'], ['Найти в рейде', 'Find in raid'],
  ['Профиль оператора', 'Operator profile'], ['Локальная учётная запись', 'Local account'],
  ['Данные персонажа обновляются каждую минуту.', 'Character data is refreshed every minute.'],
  ['игра не изменяется', 'the game is not changed'], ['Raid OS только читает журналы игры на этом компьютере и ничего в игре не меняет.', 'Raid OS only reads the game\'s logs on this computer and changes nothing in the game.'], ['Персонаж', 'Character'], ['Режим', 'Mode'], ['Сезон', 'Season'],
  ['Ник не привязан', 'Nickname not linked'], ['Привяжите ник для выбранного режима', 'Link a nickname for this mode'],
  ['Привязан', 'Linked'], ['Не настроен', 'Not configured'], ['Смена ника (вайп)', 'Change nickname (reset)'],
  ['Привязать ник', 'Link nickname'], ['Текущий профиль', 'Current profile'],
  ['Профиль игрока ещё не обновлён', 'Player profile has not been refreshed yet'],
  ['Уровень', 'Level'], ['ч. в игре', 'hours played'], ['Настройки', 'Settings'], ['Обзор', 'Overview'],
  ['Карты', 'Maps'], ['Барахолка', 'Flea market'], ['Торговцы', 'Traders'], ['Профиль', 'Profile'],
  ['Убежище', 'Hideout'], ['Предметы', 'Items'], ['Ключи', 'Keys'], ['Боеприпасы', 'Ammo'],
  ['Поиск', 'Search'], ['Фильтр', 'Filter'], ['Сбросить', 'Reset'], ['Закрыть', 'Close'], ['Назад', 'Back'],
  ['Сохранить', 'Save'], ['Удалить', 'Delete'], ['Отмена', 'Cancel'], ['Подтвердить', 'Confirm'], ['Обновить', 'Refresh'],
  ['Источник данных', 'Data source'], ['Последнее обновление', 'Last updated'], ['Автообновление', 'Auto refresh'],
  ['Тёмная', 'Dark'], ['Светлая', 'Light'], ['Язык', 'Language'], ['Интерфейс', 'Interface'],
  ['Квестовые предметы', 'Quest items'], ['Выходы PMC', 'PMC extracts'], ['Выходы Диких', 'Scav extracts'],
  ['Боссы', 'Bosses'], ['Лут', 'Loot'], ['Точки интереса', 'Points of interest'], ['Скрыть все', 'Hide all'], ['Показать все', 'Show all'],
  ['Название', 'Name'], ['Торговец', 'Trader'], ['Локация', 'Location'], ['Описание', 'Description'],
  ['Цели', 'Objectives'], ['Награды', 'Rewards'], ['Требования', 'Requirements'], ['Уровень лояльности', 'Loyalty level'],
  ['Заблокировано', 'Locked'], ['Доступно', 'Available'], ['Активно', 'Active'], ['Завершено', 'Completed'],
  ['Нет результатов', 'No results'], ['Не найдено', 'Not found'], ['Любая локация', 'Any location'],
  ['Загружаем актуальную базу', 'Loading current database'],
  ['Демо-режим', 'Demo mode'], ['Идёт обновление данных', 'Refreshing data'], ['Ожидание обновления', 'Waiting for refresh'],
  ['Данные онлайн', 'Data online'], ['Локальный кэш', 'Local cache'], ['Последнее обновление:', 'Last updated:'],
  ['Задания, предметы, карты и модули убежища…', 'Tasks, items, maps, and hideout modules…'],
  ['Основная навигация', 'Main navigation'], ['Игровой режим', 'Game mode'], ['Язык интерфейса', 'Interface language'],
  ['Обновить данные', 'Refresh data'], ['Глобальный поиск', 'Global search'],
  ['Например: Водолей, ключ 206, Таможня…', 'For example: Aquarius, room 206 key, Customs…'],
  ['Введите минимум два символа', 'Enter at least two characters'],
  ['Ничего не найдено. Попробуйте другое название.', 'Nothing found. Try another name.'],
  ['Текущие', 'Current'], ['Сюжетные', 'Story'], ['Все', 'All'], ['Все торговцы', 'All traders'],
  ['Выполненные задания', 'Completed tasks'], ['Сюжетные квесты', 'Story quests'], ['Задания Каппы', 'Kappa tasks'],
  ['Прогресс операции', 'Operation progress'], ['Поиск задания…', 'Search tasks…'], ['Найдено:', 'Found:'],
  ['Главы истории', 'Story chapters'], ['Каталог заданий', 'Task catalog'], ['Актуальный этап', 'Current stage'],
  ['Глава истории', 'Story chapter'], ['Текущая глава', 'Current chapter'], ['Текущее', 'Current'], ['Каталог', 'Catalog'],
  ['У торговца', 'At trader'], ['Показать на карте', 'Show on map'], ['Нет выбранного задания', 'No task selected'],
  ['Задача', 'Task'], ['Этапы главы', 'Chapter stages'], ['Сейчас выполняется', 'In progress'],
  ['Подробные цели временно недоступны.', 'Detailed objectives are temporarily unavailable.'],
  ['Требуемые предметы', 'Required items'], ['Награды не указаны.', 'No rewards listed.'],
  ['Сюжетные главы не найдены.', 'No story chapters found.'],
  ['Нет заданий с такими фильтрами.', 'No tasks match these filters.'], ['Провалено', 'Failed'],
  ['Выберите портрет торговца, подробные данные появятся в следующих версиях.', 'Choose a trader portrait. Detailed data will appear in a future version.'],
  ['Контакты', 'Contacts'], ['Система', 'System'], ['Локальные предпочтения и управление данными аккаунта.', 'Local preferences and account data management.'],
  ['Компактные таблицы', 'Compact tables'], ['Больше строк на экране', 'More rows on screen'], ['Первая версия', 'Initial version'],
  ['Данные', 'Data'], ['Обновить сейчас', 'Refresh now'], ['Запрос выполняется…', 'Request in progress…'],
  ['Локальный прогресс', 'Local progress'], ['Сбросить аккаунт', 'Reset account'],
  ['Привязка профиля', 'Profile linking'], ['Привяжите игровой профиль', 'Link your game profile'],
  ['Ник Escape from Tarkov', 'Escape from Tarkov nickname'], ['Например: shaurma', 'For example: shaurma'],
  ['Найти профиль', 'Find profile'], ['Подтвердить', 'Confirm'],
  ['Распознаю предмет…', 'Recognizing item…'], ['Предмет не распознан', 'Item not recognized'],
  ['Нужен для квестов', 'Needed for tasks'], ['Для квестов не нужен', 'Not needed for tasks'],
  ['Нужен для Каппы', 'Needed for Kappa'], ['Загрузка карты…', 'Loading map…'], ['Мини-карта', 'Minimap'],
  ['Нет данных карты.', 'No map data.'], ['нет цены', 'no price'], ['нет квестов', 'no tasks'],
]

const EXTRA: Array<[string, string]> = [
  ['только что', 'just now'], ['назад', 'ago'], ['опыта', 'XP'], ['репутация', 'reputation'], ['Задание от торговца', 'Task from'],
  ['Таможня', 'Customs'], ['Завод', 'Factory'], ['Лес', 'Woods'], ['Берег', 'Shoreline'], ['Развязка', 'Interchange'], ['Резерв', 'Reserve'], ['Маяк', 'Lighthouse'], ['Улицы Таркова', 'Streets of Tarkov'], ['Лаборатория', 'The Lab'], ['Лабиринт', 'The Labyrinth'], ['Эпицентр', 'Ground Zero'], ['Терминал', 'Terminal'], ['Ледокол', 'Icebreaker'],
  ['Тоннели', 'Tunnels'], ['Гараж', 'Garage'], ['Лазарет', 'Infirmary'], ['Вертолётная площадка', 'Helipad'], ['Спортзал / столовая', 'Gym / canteen'], ['Каюты (нижние)', 'Lower accommodation'], ['Каюты (средние)', 'Middle accommodation'], ['Каюты (верхние)', 'Upper accommodation'], ['Офицерская палуба', "Officers’ deck"], ['Лестница (закрыта)', 'Stairs (blocked)'], ['Мостик', 'Bridge'], ['Крыша мостика', 'Bridge roof'], ['Пост управления', 'Control room'], ['Машинное отделение', 'Engine room'], ['Машинное отделение (верх)', 'Upper engine room'], ['Топливные насосы (низ)', 'Lower fuel pumps'], ['Топливные насосы', 'Fuel pumps'], ['Склад / охрана', 'Storage / security'],
  ['Эксперименты', 'Experimental'], ['Задание', 'Task'], ['Карта', 'Map'], ['ОПЕРАЦИИ', 'OPERATIONS'], ['СИСТЕМА', 'SYSTEM'],
  ['Поиск по заданиям, предметам и картам', 'Search tasks, items, and maps'], ['Выполнено', 'Completed'], ['из', 'of'],
  ['Видел', 'Spotted'], ['Ваша отметка', 'Your sighting'], ['Сообщение сообщества', 'Community report'],
  ['мин', 'min'], ['игроков', 'players'], ['задание', 'task'], ['задания', 'tasks'], ['заданий', 'tasks'], ['на', 'on'], ['ур.', 'lvl.'], ['капа', 'Kappa'],
  ['На карте «', 'On “'], ['» нет заданий текущего этапа. Они появятся, когда вы примете в игре задание с этой локации.', '” there are no current-stage tasks. They will appear when you accept a task for this location in the game.'],
  ['Для текущих заданий на этой карте нет предметов, которые нужно взять с собой или заложить.', 'Your current tasks on this map do not require any items to bring or plant.'],
  ['Только ключи, сигналы и предметы, которые нужно заложить или пометить. Оружие и снаряжение квестов — в «Сбор на рейд».', 'Only keys and the items to plant or mark. The weapons and gear quests ask for are in «Raid loadout».'], ['Подать сигнал', 'Fire a flare'], ['Использовать в рейде', 'Use in the raid'],
  ['Экспериментальная сборка', 'Experimental build'],
  ['Эти функции работают только в приложении для Windows.', 'These features are available only in the Windows application.'],
  ['«Оконный без рамки»', '“Borderless fullscreen”'],
  ['Функции', 'Features'], ['Информация о предмете — клавиша «Ж»', 'Item price — semicolon (;) key'],
  ['Наведите курсор на предмет, дождитесь подсказки с названием и нажмите «Ж»: только цена на барахолке.', 'Hover over an item, wait for its name tooltip, and press semicolon (;): flea market price only.'],
  ['Мини-карта — клавиша «M»', 'Minimap — M key'],
  ['Показывает карту текущего рейда с выходами и точками текущих квестов. Повторное нажатие скрывает.', 'Shows the current raid map with extracts and current task markers. Press again to hide.'],
  ['Позиция по скриншотам', 'Screenshot position tracking'],
  ['Скриншот EFT хранит координаты в имени файла. Нажимайте в рейде клавишу скриншота игры (по умолчанию PrtSc) или включите автоматические скриншоты. Снимки не удаляются.', 'EFT stores coordinates in screenshot filenames. Press the game’s screenshot key in a raid (PrtSc by default) or enable automatic screenshots. Your screenshots are never deleted.'],
  ['Автоматические скриншоты', 'Automatic screenshots'],
  ['Интервал', 'Interval'], ['с между снимками', 's between screenshots'], ['Состояние', 'Status'], ['Горячие клавиши', 'Hotkeys'], ['работают', 'ready'], ['ошибка:', 'error:'], ['Рейд', 'Raid'], ['в рейде', 'in raid'], ['в меню', 'in menu'], ['Отслеживание', 'Tracking'], ['включено', 'enabled'], ['выключено', 'disabled'], ['Последняя позиция', 'Last position'], ['с назад', 's ago'], ['ещё нет', 'not yet'], ['Папка скриншотов:', 'Screenshots folder:'], ['Показать / скрыть мини-карту', 'Show / hide minimap'],
  ['Все калибры', 'All calibers'], ['Боеприпас', 'Ammo'], ['Ключ', 'Key'], ['Рынок', 'Market'],
  ['Предметы, ключи и боеприпасы в одном разделе. Карточка предмета открывается здесь же.', 'Items, keys, and ammunition in one place. Select an item to view its details here.'],
  ['демо-данные', 'demo data'], ['обновлено', 'updated'], ['Источник цен временно недоступен — цены показаны только для демонстрации.', 'The price source is temporarily unavailable; prices are for demonstration only.'],
  ['Все предметы', 'All items'], ['Избранное', 'Favorites'], ['позиций', 'items'], ['Найти предмет…', 'Find item…'], ['Предмет', 'Item'], ['Категория', 'Category'], ['Урон', 'Damage'], ['Пробитие', 'Penetration'], ['Источник', 'Source'], ['Цена', 'Price'], ['Предметы не найдены.', 'No items found.'], ['Закрыть карточку', 'Close item details'], ['кг', 'kg'], ['Цены', 'Prices'], ['лучшее', 'best'], ['Нет данных для выбранного режима.', 'No data for the selected mode.'], ['В избранном', 'Favorited'], ['Добавить в избранное', 'Add to favorites'], ['В списке рейда', 'On raid list'], ['В список рейда', 'Add to raid list'],
  ['Папка Logs не найдена автоматически. Укажите её вручную.', 'The Logs folder was not found automatically. Please select it manually.'], ['Не удалось прочитать журналы', 'Unable to read logs'], ['Не удалось разобрать файлы', 'Unable to parse files'], ['Синхронизация по журналам', 'Log synchronization'],
  ['Задания читаются из журналов Escape from Tarkov. PvP, PvE и Сезон раскладываются отдельно — по режиму сессии, серверу и профилю.', 'Tasks are read from Escape from Tarkov logs. PvP, PvE, and Season are kept separate by session mode, server, and profile.'], ['Папка Logs ещё не найдена', 'Logs folder not found yet'], ['Файлы журналов', 'Log files'], ['Выбрать папку Logs', 'Choose Logs folder'], ['Выбрать файлы журналов', 'Choose log files'], ['Прочитано игровых сессий:', 'Game sessions read:'], ['Программа следит за журналами и обновляет задания сама, пока вы играете.', 'The app monitors logs and updates tasks automatically as you play.'], ['Текущих:', 'Current:'], ['выполнено:', 'completed:'], ['провалено:', 'failed:'], ['играли', 'last played'], ['Сброс профиля', 'Profile reset'], ['— учитываются события после него', '— only later events are included'], ['В журналах нет этого режима', 'This mode is missing from the logs'], ['Читаю журналы…', 'Reading logs…'], ['Задания из журналов', 'Tasks from logs'],
  ['«Принято» — задание текущее. «Выполнено» — сдано торговцу. Сюжетные главы игра в журналы не пишет: они подхватываются, когда в игре открыта вкладка сюжета.', 'Accepted tasks are current. Completed tasks have been handed in. Story chapters are not logged by the game; they are read when you open the story tab in-game.'],
  ['Неизвестное задание', 'Unknown task'], ['выполнено', 'completed'], ['провалено', 'failed'], ['принято', 'accepted'], ['В журналах режима', 'In the logs for'], ['нет событий заданий.', 'there are no task events.'], ['Все категории', 'All categories'], ['База снабжения', 'Supply database'], ['Характеристики, назначение, лучшие цены и связи с заданиями.', 'Specifications, uses, best prices, and related tasks.'], ['записей', 'entries'], ['Название или сокращение…', 'Name or abbreviation…'], ['Показано:', 'Showing:'], ['Класс', 'Class'],
  ['Выходы ЧВК', 'PMC extracts'], ['Совместные выходы', 'Co-op extracts'], ['Переходы', 'Transits'], ['Квесты', 'Tasks'], ['Спавны', 'Spawns'], ['Опасности', 'Hazards'], ['Ценный лут', 'Valuable loot'], ['Оружие/боеприпасы', 'Weapons / ammunition'], ['Медицина', 'Medical supplies'], ['Провизия', 'Provisions'], ['Технический лут', 'Technical loot'], ['Контейнеры/тайники', 'Containers / caches'], ['Ориентиры', 'Landmarks'], ['Рубильники', 'Power switches'], ['Рубильник', 'Power switch'], ['Рубильник выхода D-2', 'D-2 exit switch'], ['Опустите рубильник в бункере: откроется выход D-2. Затем нажмите кнопку у ворот выхода.', 'Pull the lever in the bunker to open the D-2 exit, then press the button by the exit gate.'], ['Рубильник гермозатвора', 'Hermetic door switch'], ['Опустите рубильник: откроется выход «Гермозатвор бункера».', 'Pull the lever to open the «Bunker Hermetic Door» exit.'], ['Рубильник электричества', 'Power switch'], ['Включает электричество на Таможне.', 'Turns on the power on Customs.'], ['Включает электричество в торговом центре: без него не открыть выход «Безопасная комната».', 'Turns on the power in the mall: the «Saferoom» exit does not open without it.'], ['Рубильник безопасной комнаты', 'Saferoom switch'], ['Открывает дверь выхода «Безопасная комната». Сначала включите электричество на электростанции.', 'Opens the «Saferoom» exit door. Turn on the power at the power station first.'], ['Рубильник питания', 'Power switch'], ['Включает питание лифтов и выходов Лаборатории.', 'Powers the Lab lifts and exits.'], ['Включает кнопку вызова лифта.', 'Powers the lift call button.'], ['Рубильник лифта медблока', 'Medical Block Elevator switch'], ['Включает лифт медблока. Затем вызовите лифт кнопкой у его дверей.', 'Powers the Medical Block Elevator. Then call the lift with the button by its doors.'], ['Рубильник центрального лифта', 'Main Elevator switch'], ['Включает центральный лифт. Затем вызовите лифт кнопкой у его дверей.', 'Powers the Main Elevator. Then call the lift with the button by its doors.'], ['Рубильник грузового лифта', 'Cargo Elevator switch'], ['Включает грузовой лифт. Затем вызовите лифт кнопкой у его дверей этажом выше.', 'Powers the Cargo Elevator. Then call the lift with the button by its doors one floor up.'], ['Пульт ворот ангара', 'Hangar Gate console'], ['Открывает выход «Ангар».', 'Opens the «Hangar Gate» exit.'], ['Пульт ворот парковки', 'Parking Gate console'], ['Открывает выход «Парковка».', 'Opens the «Parking Gate» exit.'], ['Кнопка насоса', 'Pump button'], ['Откачивает воду: откроется выход «Накопительный коллектор».', 'Pumps out the water to open the «Sewage Conduit» exit.'], ['Рубильник ловушек', 'Trap switch'], ['Отключает ловушки рядом.', 'Turns off the traps nearby.'], ['Выход ЧВК', 'PMC extract'], ['Выход Диких', 'Scav extract'], ['Совместный выход', 'Co-op extract'], ['Переход', 'Transit'], ['Квест', 'Task'], ['Квестовый предмет', 'Quest item'], ['Босс', 'Boss'], ['Спавн', 'Spawn'], ['Опасность', 'Hazard'], ['Контейнер', 'Container'], ['Ориентир', 'Landmark'], ['Выходы и переходы', 'Extracts and transits'], ['Дополнительно', 'Additional layers'], ['Тактические', 'Tactical'], ['Минимал', 'Minimal'], ['Классика', 'Classic'], ['ИКОНКИ', 'ICONS'], ['ЛОКАЦИИ', 'LOCATIONS'], ['ТОЧКИ НА КАРТЕ', 'MAP MARKERS'], ['Включены только выходы и текущие квесты. Остальное можно открыть здесь.', 'Only extracts and current tasks are enabled. Enable other layers here.'], ['МАРКЕРОВ', 'MARKERS'], ['Основной', 'Main'], ['Текущий этап', 'Current stage'], ['Точное место этапа неизвестно — метка стоит приблизительно.', 'The exact stage location is unknown; this marker is approximate.'], ['Открыть задание', 'Open task'], ['Примерное место', 'Approximate location'], ['Квесты на карте', 'Tasks on map'], ['Развернуть карту', 'Expand map'], ['Свернуть карту', 'Collapse map'], ['Карта на весь экран', 'Full-screen map'], ['Открыть на весь экран', 'Open full screen'], ['Взял', 'Taken'], ['Не взял', 'Not taken'], ['Показать панель', 'Show panel'], ['Скрыть панель', 'Hide panel'], ['Расположение панелей', 'Panel layout'], ['Слева и справа', 'Left and right'], ['Сверху и снизу', 'Top and bottom'], ['Выйти из полноэкранного режима (Esc)', 'Leave full screen (Esc)'], ['Найти точку…', 'Find marker…'], ['Актуальные квесты', 'Current tasks'], ['Нет текущих квестов', 'No current tasks'], ['На этой карте сейчас нет активных заданий.', 'There are no current tasks on this map.'], ['Закрыто', 'Locked'], ['Неизвестно', 'Unknown'], ['Сменить ник для', 'Change nickname for'], ['? Прогресс и привязка текущего режима будут сброшены. Остальные режимы не изменятся.', '? Progress and linking for this mode will be reset. Other modes will not change.'], ['автообновление 1 мин.', 'auto refresh every minute'],
  ['Глава и этап подхватываются сами, когда в игре открыта вкладка сюжета. Поправить можно в карточке главы.', 'The chapter and stage are read automatically while the story tab is open in-game.'], ['Принятые в игре задания этого режима по журналам EFT.', 'Tasks accepted in this game mode, as recorded in EFT logs.'], ['Капа: выполнено', 'Kappa: completed'], ['Глава', 'Chapter'], ['этапов', 'stages'], ['Показать', 'Show'], ['на карте', 'on map'], ['глава', 'chapter'], ['уровень', 'level'], ['. «Показать на карте» ведёт к карте этого этапа.', '. “Show on map” opens the map for this stage.'], ['В журналах этого режима нет принятых заданий. Примите задание у торговца в игре — оно появится здесь само.', 'No accepted tasks were found in the logs for this mode. Accept a task from a trader in-game; it will appear here automatically.'],
  ['Рыночная разведка', 'Market intelligence'], ['Экономика', 'Economy'], ['Сравнение источников продажи. Все цены показывают режим и время последнего обновления.', 'Compare sale sources. All prices show the game mode and last update time.'], ['демо-цены', 'demo prices'], ['Источник данных временно недоступен. Показаны встроенные демонстрационные значения — не используйте их для точного расчёта сделки.', 'The data source is temporarily unavailable. Built-in demo values are shown; do not use them for actual trade calculations.'], ['Рейтинг ценности', 'Value ranking'], ['Лучший источник', 'Best source'], ['Разница', 'Difference'], ['Доступ и маршруты', 'Access and routes'], ['Где применяется ключ, какое задание открывает и сколько он стоит.', 'Where to use each key, its related tasks, and its price.'], ['ключей', 'keys'], ['Номер комнаты или название…', 'Room number or name…'], ['Разные локации', 'Multiple locations'], ['Баллистика', 'Ballistics'], ['Сравнение урона, пробития и цены для быстрой подготовки боекомплекта.', 'Compare damage, penetration, and prices to prepare your ammunition.'], ['сортировка по пробитию', 'sorted by penetration'], ['Патрон', 'Round'], ['Калибр', 'Caliber'], ['Против брони', 'Against armor'], ['до класса', 'up to class'], ['Инфраструктура', 'Infrastructure'], ['Схематический вид сверху: модули, уровни и требования к постройке. Уровни пока указываются вручную — в журналах EFT нет надёжного снимка убежища.', 'Top-down schematic: modules, levels, and construction requirements. Levels are set manually for now; EFT logs do not provide a reliable hideout snapshot.'], ['модулей', 'modules'], ['Схема убежища', 'Hideout layout'], ['ВХОД ↓', 'ENTRANCE ↓'], ['Модуль', 'Module'], ['Указано игроком', 'Set by player'], ['Для уровня', 'For level'], ['Максимальный уровень', 'Maximum level'], ['Модули', 'Modules'], ['Предметы и условия', 'Items and requirements'], ['Предметные требования не указаны в источнике.', 'Item requirements are not provided by the source.'], ['Дальнейших улучшений нет.', 'No further upgrades.'], ['Время постройки: ~', 'Build time: ~'], ['ч', 'h'], ['Все уровни', 'All levels'], ['Ур.', 'Lvl.'], ['предметов', 'items'], ['карт', 'maps'], ['Последнее:', 'Last update:'], ['Сбросить этот аккаунт и создать заново: задания, избранное и привязки режимов', 'Reset this account and start again: tasks, favorites, and linked modes'], ['Сбросить аккаунт и создать локальный прогресс заново?', 'Reset this account and start local progress again?'], ['Карта «', 'Map “'], ['» не найдена', '” not found'], ['Карта определится, когда начнётся рейд', 'The map will be detected when a raid starts'], ['Точка приблизительная', 'Approximate marker'], ['шанс', 'chance'], ['зона', 'zone'], ['Состав:', 'Members:'], ['Примерное место на карте', 'Approximate map location'], ['сезонного режима', 'Season mode'], ['Введите ник Escape from Tarkov (минимум 3 символа)', 'Enter an Escape from Tarkov nickname (at least 3 characters)'], ['Профиль не найден', 'Profile not found'], ['Регистрация', 'Registration'], ['Введите ник именно из режима', 'Enter your nickname for'], ['. Программа ищет профиль игрока для этого режима и сверяет с журналами, если они есть.', '. The app searches the player profile for this mode and checks available game logs.'], ['Ник закрепляется отдельно за этим режимом. Изменить его можно позже в профиле.', 'The nickname is linked to this mode only. You can change it later in your profile.'], ['Наведите курсор на предмет, дождитесь подсказки с названием и нажмите «Ж» ещё раз.', 'Hover over an item, wait for its name tooltip, and press semicolon (;) again.'], ['квестов:', 'tasks:'], ['позиция: нет', 'position: unknown'],
  // Lightkeeper's quests the game does not log (report 300)
  ['Игра не записывает этот квест в логи — отметьте его вручную: «В текущие», когда взяли, и «Выполнено», когда сдали.', 'The game does not write this quest to its logs — mark it by hand: «Current» when you take it and «Completed» when you hand it in.'],
  ['Эти квесты отмечаются вручную', 'These quests are marked by hand'], ['Этот квест отмечается вручную', 'This quest is marked by hand'], ['Я его взял', 'I took it'],
  ['Игра не записывает этот квест в логи, поэтому приложение не видит, взяли вы его или нет. Отметьте его вручную: «В текущие», когда взяли, и «Выполнено», когда сдали.', 'The game does not write this quest to its logs, so the app cannot see whether you took it. Mark it by hand: «Current» when you take it and «Completed» when you hand it in.'],
  ['2 уровень', 'Second level'], ['Технический уровень', 'Technical level'], ['Подземный', 'Underground'], ['Бункеры', 'Bunkers'], ['Туннели', 'Tunnels'], ['Парковка', 'Parking'], ['Бартер', 'Barter'], ['Базовая цена', 'Base price'], ['Броня', 'Armor'], ['Оружие', 'Weapons'], ['Снаряжение', 'Equipment'], ['Провизия', 'Provisions'], ['Модификации', 'Modifications'], ['Прочее', 'Other'], ['Тур', 'Tour'],
]
const ORDERED = [...SUGGEST_POINT_PHRASES, ...EXTRA, ...REPORTS_TABLE_PHRASES, ...PHRASES, ...FEATURE_PHRASES, ...GOON_PHRASES, ...MAP_PHRASES, ...SERVER_PHRASES, ...SERVER_STATUS_PHRASES, ...THEME_PHRASES, ...MOBILE_PHRASES, ...SETTINGS_AREA_PHRASES, ...ACCOUNT_PHRASES, ...OWNER_SITE_PHRASES, ...OWNER_ADMIN_PHRASES, ...PAYMENT_PHRASES, ...PHONE_PHRASES, ...EMAIL_PHRASES, ...NO_OVERLAY_PHRASES, ...MINIMAP_PAGE_PHRASES, ...QUEST_PHRASES, ...BOSS_INFO_PHRASES, ...GAME_DATA_PHRASES, ...BOSS_SUPPLEMENT_PHRASES, ...ECONOMY_PHRASES, ...HIDEOUT_VIEW_PHRASES, ...ARSENAL_PHRASES, ...GUN_BUILDER_PHRASES, ...RAID_PREP_PHRASES, ...SQUAD_PHRASES, ...WORLD_MAP_PHRASES, ...ACCOUNT_GATE_PHRASES, ...PAYWALL_PHRASES, ...IOS_PHRASES, ...SERVER_UPDATE_PHRASES, ...SUPPORT_PHRASES, ...SUPPORT_CHAT_PHRASES, ...STICKER_PHRASES, ...OVERVIEW_PHRASES, ...GUNSMITH_PHRASES, ...LOG_SEARCH_PHRASES, ...CHARACTER_PHRASES, ...REQUESTS_KEY_PHRASES, ...NOTICE_PHRASES, ...QUEST_CONDITION_PHRASES, ...KEY_DOOR_PHRASES, ...QUEST_EDITOR_PHRASES, ...POINT_CONSTRUCTOR_PHRASES, ...EVENT_QUEST_PHRASES, ...ADMIN_PANEL_PHRASES, ...SCREEN_PHRASES, ...PLAYER_SCREEN_PHRASES, ...REPORT_FIX_PHRASES].sort((a, b) => b[0].length - a[0].length)
/**
 * Whole texts only: short words of one screen («от» before a price, «см», «Время, с») that must never replace part of
 * another sentence («от 1 до 5»). Never in ORDERED; the phrases above win over a word written here twice.
 */
const WHOLE_ONLY: ReadonlyArray<readonly [string, string]> = PLAYER_SCREEN_WORDS
const EXACT = new Map([...WHOLE_ONLY, ...ORDERED])
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const RULES: Array<[RegExp, string]> = [...MAP_RULES, ...QUEST_RULES, ...OWNER_ADMIN_RULES, ...QUEST_CONDITION_RULES, ...QUEST_EDITOR_RULES, ...POINT_CONSTRUCTOR_RULES, ...EVENT_QUEST_RULES, ...ADMIN_PANEL_RULES, ...SCREEN_RULES, ...ACCOUNT_RULES, ...CHARACTER_RULES, ...PLAYER_SCREEN_RULES]
/** After the phrases: numbers with the Russian words around them. */
const TAIL: Array<[RegExp, string]> = [
  [/(\d+)\s+задани(?:е|я|й)/gi, '$1 tasks'],
  [/(\d+)\s+на\s+/gi, '$1 on '],
  [/выполнено из/gi, 'completed of'],
  [/Выполнено\s+(\d+)\s+из/gi, 'Completed $1 of'],
  [/ур\.\s*(\d+)/gi, 'lvl. $1'],
  [/(\d+)\s+мин(?:ут[аы]?)?/gi, '$1 min'],
  [/(\d+)\s+игрок(?:а|ов)?/gi, '$1 players'],
  [/автообновление\s+1\s+мин\./gi, 'auto refresh every minute'],
  [/квестов:\s*(\d+)/gi, 'tasks: $1'],
  [/и ещё\s+(\d+)/gi, 'and $1 more'],
  [/(\d+)\s+этапов?/gi, '$1 stages'],
  [/глава\s+(\d+)/gi, 'chapter $1'],
  [/(\d+)\s*этаж/gi, 'Floor $1'],
]

/**
 * A compiled interface dictionary: Russian phrases with their text in one language, the templates (with `$1`) and the
 * number endings. English is the one written by hand; German, Japanese and Chinese are this one with every English
 * text put into that language (mappedUiDictionary, src/i18n/targetText.ts).
 */
export interface UiDictionary {
  exact: ReadonlyMap<string, string>
  ordered: ReadonlyArray<readonly [string, string]>
  rules: ReadonlyArray<readonly [RegExp, string]>
  tail: ReadonlyArray<readonly [RegExp, string]>
}
export const ENGLISH_UI: UiDictionary = { exact: EXACT, ordered: ORDERED, rules: RULES, tail: TAIL }

/** Every English text of the interface dictionary: the phrases, the templates and the number endings. */
export function englishUiTexts(): string[] {
  return [...new Set([...ORDERED.map(([, english]) => english), ...WHOLE_ONLY.map(([, english]) => english), ...RULES.map(([, english]) => english), ...TAIL.map(([, english]) => english)])]
}

/** The interface dictionary with each English text put through `map` (one call per distinct text). */
export function mappedUiDictionary(map: (english: string) => string): UiDictionary {
  const cache = new Map<string, string>()
  const put = (english: string) => {
    let value = cache.get(english)
    if (value === undefined) { value = map(english); cache.set(english, value) }
    return value
  }
  const ordered = ORDERED.map(([russian, english]) => [russian, put(english)] as const)
  return { exact: new Map([...WHOLE_ONLY.map(([russian, english]) => [russian, put(english)] as const), ...ordered]), ordered, rules: RULES.map(([pattern, english]) => [pattern, put(english)] as const), tail: TAIL.map(([pattern, english]) => [pattern, put(english)] as const) }
}

/**
 * English (or the dictionary's language) for a whole interface phrase, when the dictionary has it exactly. A label written
 * with its spaces («Купить · », before the mode) is found by them too and comes back trimmed: the caller puts the text in
 * place of the trimmed one, so the spaces stay.
 */
export function exactUiText(value: string, dictionary: UiDictionary = ENGLISH_UI) {
  return dictionary.exact.get(value.trim()) ?? dictionary.exact.get(value)?.trim()
}

/**
 * A text one of the templates matches, through the whole dictionary; undefined when none does. For a template with «, » in it
 * («Готово. Найдено ключей: 5, новых: 2.»): uiText cuts English texts at the commas, and no piece matches it.
 */
export function templateUiText(value: string, dictionary: UiDictionary = ENGLISH_UI) {
  return dictionary.rules.some(([pattern]) => value.search(pattern) >= 0) ? translateUiText(value, dictionary) : undefined
}

export function translateUiText(value: string, dictionary: UiDictionary = ENGLISH_UI) {
  if (!/[А-Яа-яЁё]/.test(value)) return value
  const exact = exactUiText(value, dictionary)
  if (exact) return value.replace(value.trim(), exact)
  let output = value
  // Templates first, while their Russian words are still intact.
  for (const [pattern, replacement] of dictionary.rules) output = output.replace(pattern, replacement)
  // Never replace part of a word (the old DOM translator turned Russian words into hybrids).
  for (const [source, target] of dictionary.ordered) output = output.replace(new RegExp(`(?<![А-Яа-яЁё])${escapeRegex(source)}(?![А-Яа-яЁё])`, 'gu'), () => target)
  for (const [pattern, replacement] of dictionary.tail) output = output.replace(pattern, replacement)
  return output
}
