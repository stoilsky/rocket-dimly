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
  private readonly gamepadSlots: (number | undefined)[] = [undefined, undefined]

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

  private gamepads(): (Gamepad | undefined)[] {
    const pads = Array.from(navigator.getGamepads?.() ?? []).filter((pad): pad is Gamepad => !!pad?.connected)
    for (let i = 0; i < this.gamepadSlots.length; i++) {
      if (!pads.some((pad) => pad.index === this.gamepadSlots[i])) this.gamepadSlots[i] = undefined
    }
    for (const pad of pads) {
      if (this.gamepadSlots.includes(pad.index)) continue
      const slot = this.gamepadSlots.indexOf(undefined)
      if (slot !== -1) this.gamepadSlots[slot] = pad.index
    }
    return this.gamepadSlots.map((index) => pads.find((pad) => pad.index === index))
  }

  readPlayers(): [Input, Input | undefined] {
    let x = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'))
    let y = Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')) - Number(this.keys.has('KeyW') || this.keys.has('ArrowUp'))
    const [pad, secondPad] = this.gamepads()
    if (pad) {
      const px = deadzone(pad.axes[0] ?? 0)
      const py = deadzone(pad.axes[1] ?? 0)
      if (Math.hypot(px, py) > Math.hypot(x, y)) { x = px; y = py }
    }
    const first = { x, y, held: this.pointerHeld || this.keys.has('Space') || (pad?.buttons.some((button) => button.pressed) ?? false) }
    const second = secondPad ? {
      x: deadzone(secondPad.axes[0] ?? 0),
      y: deadzone(secondPad.axes[1] ?? 0),
      held: secondPad.buttons.some((button) => button.pressed),
    } : undefined
    return [first, second]
  }

  read(): Input { return this.readPlayers()[0] }

  gamepad(player: number): Gamepad | undefined { return this.gamepads()[player] }
}
