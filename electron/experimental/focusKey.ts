/**
 * «Переход в приложение» (report 271): what one press of the key does. The app not in front: the app comes forward (the window
 * in front is remembered). The app in front: back to that window, when there is one — a press in the app opened by other means
 * leaves it where it is.
 */
export type FocusKeyStep = 'to-app' | 'back' | 'none'

export function focusKeyStep(state: { appInFront: boolean; canGoBack: boolean }): FocusKeyStep {
  if (!state.appInFront) return 'to-app'
  return state.canGoBack ? 'back' : 'none'
}
