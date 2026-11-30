import { useEffect, type ReactNode } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import { uiLabel } from '../i18n/renderText'
import { OwnerAnnouncementPanel } from '../announcement/OwnerAnnouncementPanel'
import { OwnerNoticeTools } from '../notices/OwnerNoticeTools'
import { AdminSurveyResults } from './AdminSurveyResults'
import { AdminFeaturesSection } from './AdminFeaturesSection'
import { AdminBlocksSection } from './AdminBlocksSection'
import { SheetPortal } from './SheetPortal'
import type { AdminRequest } from './ownerAccess'
import panelCss from './adminPanel.css?inline'
import announcementCss from '../announcement/announcement.css?inline'
import baseCss from './adminProgram.css?inline'

/**
 * The PC app's admin sections in the admin app (owner, 01.12.2026: «еще добавь сюда функции из админ приложения с самой
 * программой»), each in its own window from «Сводка»: «Объявления», «Опросы», «Баннер», «Функции», «Блоки» — the very
 * components of src/pages/AdminPanelPage.tsx, talking to the server through the admin app's own request.
 * «Квесты» and «Модули убежища» stay in the PC app: they need its game data and its map.
 */
export type ProgramSheetId = 'notices' | 'surveys' | 'banner' | 'features' | 'blocks'

export const PROGRAM_SHEET_TITLES: Record<ProgramSheetId, string> = {
  notices: 'Объявления',
  surveys: 'Опросы',
  banner: 'Баннер',
  features: 'Функции',
  blocks: 'Блоки',
}

// The PC panel's own styles, kept inside these windows: its `.admin-row` and others share names with the admin app's lists.
const SCOPED_CSS = `@scope (.admin-program-sheet) {\n${baseCss}\n${panelCss}\n${announcementCss}\n}`
function useProgramStyles() {
  useEffect(() => {
    if (document.querySelector('style[data-admin-program]')) return
    const style = document.createElement('style')
    style.dataset.adminProgram = ''
    style.textContent = SCOPED_CSS
    document.head.append(style)
  }, [])
}

function body(id: ProgramSheetId, request: AdminRequest): ReactNode {
  switch (id) {
    case 'notices':
      return <section className="panel admin-section owner-notices-panel"><div className="panel-body">
        <p className="dim owner-notices-intro">{uiLabel('Всем игрокам или по регионам (Россия, СНГ, Мир), с платной подпиской или без. Окно появится при входе или в течение минуты, если приложение открыто; во время рейда ждёт его конца. Текст переводится на английский автоматически.')}</p>
        <OwnerNoticeTools only="announcement" request={request} t={uiLabel} results={() => null} />
      </div></section>
    case 'surveys':
      return <section className="panel admin-section owner-notices-panel"><div className="panel-body">
        <p className="dim owner-notices-intro">{uiLabel('Опрос для всех или по регионам. Результаты — здесь, подробная таблица с почтами — на сайте.')}</p>
        <OwnerNoticeTools only="survey" request={request} t={uiLabel} results={(survey) => <AdminSurveyResults id={survey} request={request} />} />
      </div></section>
    case 'banner':
      return <OwnerAnnouncementPanel request={request} />
    case 'features':
      return <AdminFeaturesSection request={request} />
    case 'blocks':
      return <AdminBlocksSection request={request} />
  }
}

export default function AdminProgramSheet({ id, request, onClose }: { id: ProgramSheetId; request: AdminRequest; onClose: () => void }) {
  useProgramStyles()
  const title = uiLabel(PROGRAM_SHEET_TITLES[id])
  return <SheetPortal><div className="admin-sheet-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="panel admin-user-sheet admin-wide-sheet admin-program-sheet" role="dialog" aria-modal="true" aria-label={title}>
      <header className="admin-sheet-head">
        <button type="button" className="icon-button" onClick={onClose} aria-label={uiLabel('Назад')}><ArrowLeft size={18} /></button>
        <strong>{title}</strong>
        <button type="button" className="icon-button" onClick={onClose} aria-label={uiLabel('Закрыть')}><X size={18} /></button>
      </header>
      <div className="admin-sheet-scroll">{body(id, request)}</div>
    </section>
  </div></SheetPortal>
}
