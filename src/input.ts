export interface Input {
  x: number
  y: number
  held: boolean
}

export function deadzone(value: number): number {
  return Math.abs(value) <= 0.18 ? 0 : Math.sign(value) * Math.min(1, (Math.abs(value) - 0.18) / 0.82)
}

export class InputManager {
  private keys = new Set<string>()
  private pointerHeld = false

  constructor() {
    window.addEventListener('keydown', (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault()
      this.keys.add(event.code)
    })
    window.addEventListener('keyup', (event) => this.keys.delete(event.code))
    window.addEventListener('blur', () => { this.keys.clear(); this.pointerHeld = false })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.keys.clear(); this.pointerHeld = false }
    })
  }

  setPointerHeld(held: boolean): void { this.pointerHeld = held }

  read(): Input {
    let x = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'))
    let y = Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')) - Number(this.keys.has('KeyW') || this.keys.has('ArrowUp'))
    const pad = navigator.getGamepads?.().find((gamepad) => gamepad?.connected)
    if (pad) {
      const px = deadzone(pad.axes[0] ?? 0)
      const py = deadzone(pad.axes[1] ?? 0)
      if (Math.hypot(px, py) > Math.hypot(x, y)) { x = px; y = py }
    }
    return { x, y, held: this.pointerHeld || this.keys.has('Space') || (pad?.buttons.some((button) => button.pressed) ?? false) }
  }
}
