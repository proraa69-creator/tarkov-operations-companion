/**
 * English for the quest and item corrections players send (owner, 01.12.2026): the topics of «Квесты и карта», the forms of
 * src/components/QuestReportSection.tsx and ItemReportSection.tsx, the owner's «Добавить» / «Скорректировать»
 * (src/reports/ReportsTable.tsx, ReportFixDialog.tsx, src/components/ReportFixMap.tsx) and the server's answers
 * (server/src/routes/bugReports.ts).
 */
export const REPORT_FIX_PHRASES: Array<[string, string]> = [
  // The topics
  ['Изменилось местоположение квеста', 'The task location has changed'],
  ['Неверное описание', 'Wrong description'],
  ['Изменились требования рейда', 'Raid requirements have changed'],
  // The forms
  ['Выберите квест — затем найдите предмет, которого не хватает.', 'Choose the task, then find the missing item.'],
  ['Выберите квест — затем цель и как она должна звучать.', 'Choose the task, then the objective and how it should read.'],
  ['Поставить по скриншоту', 'Place from the screenshot'],
  ['Как должно быть: текст из игры', 'How it should read: the text from the game'],
  ['Как должно быть', 'How it should read'],
  ['Сколько', 'How many'],
  ['Выбрать другой предмет', 'Choose another item'],
  ['Найдите предмет по названию…', 'Find an item by name…'],
  ['Найти предмет', 'Find an item'],
  ['Предмет не найден', 'Item not found'],
  ['Уже в требованиях', 'Already in the requirements'],
  ['Приложите скриншот из игры, сделанный там, где лежит предмет: по его координатам встанет точка.', 'Attach a game screenshot taken where the item lies: the point goes on the map by its coordinates.'],
  // The draft of the report window (report 281)
  ['Стереть черновик и начать заново', 'Erase the draft and start again'],
  ['Черновик сохранён', 'Draft saved'],
  // The owner's table
  ['Точка на карту', 'Point on the map'],
  ['Новая точка квеста', 'New task point'],
  ['Перенести точку квеста', 'Move the task point'],
  ['В требования рейда', 'Into the raid requirements'],
  ['Новое описание', 'New description'],
  ['Скорректировать', 'Adjust'],
  ['Добавлено', 'Added'],
  ['Как прислал игрок', 'As the player sent it'],
  ['Категория на карте', 'Map category'],
  ['Заменить предмет: название…', 'Replace the item: name…'],
  ['Заменить предмет', 'Replace the item'],
  ['Точка сейчас', 'The point now'],
  // The server's answers
  ['В отчёте нечего добавить: правьте вручную', 'Nothing to add from this report: correct it by hand'],
  ['Правка уже добавлена', 'The correction is already added'],
  ['Здесь можно отметить только место предмета', 'Only an item’s place can be marked here'],
  ['Такого предмета нет в каталоге', 'There is no such item in the catalog'],
  ['Правки квестов на этом сервере недоступны', 'Task corrections are not available on this server'],
  ['Требования квестов на этом сервере недоступны', 'Task requirements are not available on this server'],
  ['Тексты квестов на этом сервере недоступны', 'Task texts are not available on this server'],
  ['Слишком много требований у квеста. Удалите лишние.', 'The task has too many requirements. Remove the extra ones.'],
  ['Требование не удалось добавить', 'The requirement could not be added'],
  ['Слишком много правок текстов. Удалите лишние.', 'Too many text corrections. Remove the extra ones.'],
  ['Некорректная правка', 'Invalid correction'],
]
