// Inline (a data: address): the PC app's page is a file:// one, where fetch reads no file; nothing is fetched anywhere.
import mapLocationKey from './templates/map-location-key.jpg?inline'
import type { SupportImageUpload } from './supportChatClient'

/**
 * The owner's ready answers in a chat (owner, 30.11.2026: «кнопка „Отправить шаблон“, нажимаешь, и там шаблон.
 * Скриншот, как настроить местоположение на карте, чтобы я каждый раз не отсылал… Сообщение и скриншот с подробным
 * описанием»). One press sends the words and the picture as one message. The picture is the one the owner had been
 * sending by hand: the app's own «Местоположение на карте» card.
 */
export interface SupportTemplate {
  id: string
  /** What the owner sees in the list. */
  title: string
  text: string
  /** Pictures shipped with the app, sent with the words. */
  images: readonly string[]
}

export const SUPPORT_TEMPLATES: readonly SupportTemplate[] = [
  {
    id: 'map-location',
    title: 'Местоположение на карте',
    text: [
      'Как включить свою точку на карте Raid OS:',
      '',
      '1. В игре откройте «Настройки» → «Управление».',
      '2. Найдите строку «Сделать скриншот» и назначьте на неё любую удобную клавишу, кроме Print Screen (PrtSc) и F12: их может перехватить Windows или Steam, тогда снимок сделает не игра и координат в нём не будет.',
      '3. В рейде нажмите эту клавишу — ваша точка появится на карте Raid OS.',
      '',
      'Главное: делайте скриншот только этой клавишей из игры. Снимки Windows, Steam, NVIDIA и других программ не подойдут — в них нет координат.',
    ].join('\n'),
    images: [mapLocationKey],
  },
]

/** A shipped picture (a data: address) as the chat sends a screenshot: base64 without the `data:` prefix. */
function templateImage(dataUrl: string): SupportImageUpload {
  if (!dataUrl.startsWith('data:')) throw new Error('Картинка шаблона не загрузилась')
  return { data: dataUrl.slice(dataUrl.indexOf(',') + 1) }
}

/** The words and pictures of a template, ready for the chat's send. */
export async function templateMessage(template: SupportTemplate): Promise<{ text: string; images: SupportImageUpload[] }> {
  return { text: template.text, images: template.images.map(templateImage) }
}
