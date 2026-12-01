/**
 * «Переход в приложение» (report 271): what one press of the key does (owner, 01.12.2026: «если запущена не игра, а браузер или
 * приложение RaidOS, то я нажимаю на кнопку, и у меня должна открываться игра. Если я в игре, у меня должно открываться
 * приложение… без разницы, кнопкой ты вышел в приложение или сам»):
 * - the game in front: the app comes forward;
 * - any other window in front (the app, a browser) while the game runs: the game comes forward, minimised or not;
 * - no game: the app comes forward, and from the app back to the window the key came from, when there is one.
 */
export type FocusKeyStep = 'to-app' | 'to-game' | 'back' | 'none'

export function focusKeyStep(state: { appInFront: boolean; gameInFront: boolean; gameRunning: boolean; canGoBack: boolean }): FocusKeyStep {
  if (state.gameInFront) return 'to-app'
  if (state.gameRunning) return 'to-game'
  if (!state.appInFront) return 'to-app'
  return state.canGoBack ? 'back' : 'none'
}
