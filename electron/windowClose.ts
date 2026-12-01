import { readFileSync, writeFileSync } from 'node:fs'

/**
 * Report 261 (player, 29.11.2026: «при нажатии на кнопку закрытия окна сворачивать приложение в значок на панели задач… автозапуск
 * приложения при запуске системы»), owner 30.11.2026: «При нажатии крестика он предложит свернуть в панель задач, либо закрыть
 * приложение. И галочка больше не спрашивает. А в панели задач можно правой кнопкой… открыть Raid OS и кнопка закрыть. И в
 * настройках добавишь автозапуск… если убрать галочку автозапуск, то программа сама убирает автозапуск». Pure parts, tested in
 * windowClose.test.ts; electron/main.ts wires the window, the tray and Windows' login items.
 */

/** What the window's cross does: ask each time, hide the window in the tray, or end the app. */
export type CloseAction = 'ask' | 'tray' | 'quit'

export interface WindowPrefs {
  close: CloseAction
  /** Raid OS starts with Windows (the login item follows this, electron/main.ts). */
  autostart: boolean
  /** «Анимации» (report 273, src/app/motionPreference.ts): on unless the player turned them off. */
  motion: boolean
}

export const DEFAULT_WINDOW_PREFS: WindowPrefs = { close: 'ask', autostart: false, motion: true }

const CLOSE_ACTIONS: readonly CloseAction[] = ['ask', 'tray', 'quit']

export function readWindowPrefs(file: string): WindowPrefs {
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as Partial<WindowPrefs>
    return {
      close: CLOSE_ACTIONS.includes(saved.close as CloseAction) ? saved.close as CloseAction : DEFAULT_WINDOW_PREFS.close,
      autostart: saved.autostart === true,
      motion: saved.motion !== false,
    }
  } catch {
    return { ...DEFAULT_WINDOW_PREFS }
  }
}

/** A change from the page: only known fields of the right kind are taken. */
export function mergeWindowPrefs(current: WindowPrefs, patch: unknown): WindowPrefs {
  const change = (patch && typeof patch === 'object' ? patch : {}) as Record<string, unknown>
  return {
    close: CLOSE_ACTIONS.includes(change.close as CloseAction) ? change.close as CloseAction : current.close,
    autostart: typeof change.autostart === 'boolean' ? change.autostart : current.autostart,
    motion: typeof change.motion === 'boolean' ? change.motion : current.motion,
  }
}

export function writeWindowPrefs(file: string, prefs: WindowPrefs) {
  try { writeFileSync(file, JSON.stringify(prefs)) } catch { /* the choice holds until the app closes */ }
}

/**
 * What a press on the cross leads to. `quitting`: the app is already ending (the tray's «Закрыть», an update, Windows shutting
 * down) — the window just closes. `pageAnswers`: the page is there to ask in the app's own window; a page that never loaded
 * cannot, and the app closes as it always did.
 */
export function closeDecision(prefs: WindowPrefs, quitting: boolean, pageAnswers: boolean): 'close' | 'tray' | 'ask' {
  if (quitting || prefs.close === 'quit') return 'close'
  if (prefs.close === 'tray') return 'tray'
  return pageAnswers ? 'ask' : 'close'
}

/** The page's answer to «Свернуть или закрыть?»: what to do now and, with the box ticked, from now on. */
export function closeAnswer(answer: unknown): { action: 'tray' | 'quit'; remember: boolean } | null {
  const value = (answer && typeof answer === 'object' ? answer : {}) as Record<string, unknown>
  if (value.action !== 'tray' && value.action !== 'quit') return null
  return { action: value.action, remember: value.remember === true }
}

/** The tray menu's two lines in the page's language (the page sends them, electron/main.ts); Russian until it does. */
export interface TrayLabels { open: string; quit: string }
export const DEFAULT_TRAY_LABELS: TrayLabels = { open: 'Открыть Raid OS', quit: 'Закрыть' }

export function trayLabels(value: unknown): TrayLabels {
  const labels = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const text = (entry: unknown, fallback: string) => typeof entry === 'string' && entry.trim() ? entry.trim().slice(0, 60) : fallback
  return { open: text(labels.open, DEFAULT_TRAY_LABELS.open), quit: text(labels.quit, DEFAULT_TRAY_LABELS.quit) }
}
