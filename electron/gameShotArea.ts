/** A screen area in physical pixels, as GDI copies it. */
export interface ShotArea { x: number; y: number; width: number; height: number }

/**
 * Where the quest scanner copies the game's picture from: the game's own window (electron/experimental/win32.ts
 * visibleGameRect), wherever the pointer is. The display under the pointer only when the window was not found.
 *
 * A player with two monitors (support, 02.12.2026: «квесты не появляются», the game in «Без рамки») keeps the app on the
 * other screen: in a borderless game the pointer leaves the game's display while the game stays in front, and the copy
 * of the pointer's display was of this app, never of «Задания». The exits reader had the same trouble (owner, 19.11.2026)
 * and reads the game's window since (electron/extractsReader.ts listArea).
 */
export function gameShotArea(game: ShotArea | null, pointerDisplay: ShotArea): ShotArea {
  return game && game.width > 0 && game.height > 0 ? game : pointerDisplay
}
