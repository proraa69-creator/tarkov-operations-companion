import { afterEach, describe, expect, it } from 'vitest'
import { installNoMouseHistory } from './noMouseHistory'

// Report 277: Alt + a mouse side button switched the app's tab besides bringing it forward
describe('the mouse side buttons in the app', () => {
  let remove = () => {}
  afterEach(() => remove())

  it('never page back or forward; the other buttons are left alone', () => {
    remove = installNoMouseHistory()
    for (const type of ['mousedown', 'mouseup', 'auxclick']) {
      for (const button of [3, 4]) {
        const event = new MouseEvent(type, { button, cancelable: true, bubbles: true })
        document.body.dispatchEvent(event)
        expect(event.defaultPrevented, `${type} ${button}`).toBe(true)
      }
    }
    const left = new MouseEvent('mouseup', { button: 0, cancelable: true, bubbles: true })
    document.body.dispatchEvent(left)
    expect(left.defaultPrevented).toBe(false)
  })
})
