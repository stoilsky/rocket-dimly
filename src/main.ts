import './style.css'
import { InputManager } from './input'
import type { GameEvent } from './gameplay'
import { PLANETS } from './planets'
import { Sound } from './audio/sound'
import { World } from './world'
import { loadGame, saveGame } from './save'

const app = document.querySelector<HTMLDivElement>('#app')
if (!app) throw new Error('Missing game container')
app.innerHTML = `
  <div id="view" aria-label="Игрови свят"></div>
  <header>
    <div class="brand"><span class="brand-icon">✦</span><div><strong>РАКЕТА ДИМЛИ</strong><small>МАЛКО ГОЛЯМО ПЪТЕШЕСТВИЕ</small></div></div>
    <button id="sound" class="sound-button" aria-label="Изключи звука">♫</button>
  </header>
  <div class="location"><span class="location-icon">✦</span><div><small id="location-caption">СЕГА СМЕ НА</small><strong id="planet-name">Земя</strong></div></div>
  <div id="letter-popup" class="letter-popup" hidden><span>ЧУДЕСНО!</span><strong id="letter-value"></strong></div>
  <div id="fuel-hud" class="fuel-hud" hidden aria-label="Ракетно гориво"><span class="fuel-icon">🚀</span><div id="fuel-segments" class="fuel-segments"></div></div>
  <div id="planet-picker" class="planet-picker" hidden aria-label="Планети"></div>
  <div id="status" class="status" aria-live="polite">
    <div id="status-eyebrow" class="eyebrow">ГОТОВИ ЗА ПРИКЛЮЧЕНИЕ?</div>
    <div id="status-title" class="status-title">Започни изтрелване</div>
    <div id="status-help" class="status-help">Задръж бутон на контролера</div>
    <button id="launch-button" class="launch-button">ЗАДРЪЖ ЗА СТАРТ <span>↗</span><b class="fuel-button-icon" aria-hidden="true">✕</b></button>
    <div class="keyboard-hint">или задръж интервал</div>
  </div>
  <div id="flight-hint" class="flight-hint" hidden>ДВИЖИ С ДЖОЙСТИКА <span>✦</span> ОТКРИЙ ПЛАНЕТА</div>
  <div id="explore-hint" class="explore-hint" hidden><span>✦</span> Открий буквите · Върни се при ракетата</div>
`

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector)
  if (!found) throw new Error(`Missing element ${selector}`)
  return found
}

const input = new InputManager()
const game = loadGame()
const sound = new Sound(PLANETS[game.planet])
const world = new World(element('#view'))
const status = element('#status')
const title = element('#status-title')
const eyebrow = element('#status-eyebrow')
const help = element('#status-help')
const launchButton = element<HTMLButtonElement>('#launch-button')
const soundButton = element<HTMLButtonElement>('#sound')
const popup = element('#letter-popup')
const letterValue = element('#letter-value')
const planetName = element('#planet-name')
const location = element('.location')
const locationCaption = element('#location-caption')
const flightHint = element('#flight-hint')
const exploreHint = element('#explore-hint')
const keyboardHint = element('.keyboard-hint')
const fuelHud = element('#fuel-hud')
const fuelSegments = element('#fuel-segments')
const picker = element('#planet-picker')

let audioStarted = false
let audioStarting = false
let popupUntil = 0
let lastActivity = 0
let lastHint = 0
let fuelSignature = ''
let pickerSignature = ''
let lastSave = 0
let suggestedPlanet = game.phase === 'space' ? game.fuel.visited.findIndex((visited) => !visited) : -1
function unlock(): void {
  if (audioStarted || audioStarting) return
  audioStarting = true
  void sound.unlock().then(() => {
    if (!audioStarted) {
      audioStarted = true
      if (game.phase === 'ready' && game.fuel.canLaunch(game.planet)) sound.speak('phrases/zapochni-iztrelvane')
    }
  }).catch((error: unknown) => console.error('Unable to start audio:', error))
    .finally(() => { audioStarting = false })
}
window.addEventListener('keydown', unlock, { once: true })
window.addEventListener('keydown', (event) => {
  if (import.meta.env.DEV && event.code === 'KeyM' && !event.repeat) sound.previewThemes(PLANETS)
  if (import.meta.env.DEV && event.code === 'KeyF' && !event.repeat) {
    game.fuel.required.forEach((_, index) => game.fuel.collect(index))
    saveGame(game)
  }
})
window.addEventListener('pointerdown', unlock, { once: true })
launchButton.addEventListener('pointerdown', (event) => {
  event.preventDefault()
  launchButton.setPointerCapture(event.pointerId)
  input.setPointerHeld(true)
})
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  launchButton.addEventListener(name, () => input.setPointerHeld(false))
}
soundButton.addEventListener('click', () => {
  const muted = sound.toggleMute()
  soundButton.textContent = muted ? '♪̸' : '♫'
  soundButton.setAttribute('aria-label', muted ? 'Включи звука' : 'Изключи звука')
})
function suspendCountdown(): void {
  if (game.cancelCountdown()) sound.stopVoice()
}
window.addEventListener('blur', suspendCountdown)
document.addEventListener('visibilitychange', () => { if (document.hidden) suspendCountdown() })
window.addEventListener('pagehide', () => saveGame(game))

function handleEvent(event: GameEvent): void {
  switch (event.type) {
    case 'number':
      sound.cancelFuelSpeech()
      sound.speak(`numbers/${event.value}`)
      break
    case 'launch':
      saveGame(game)
      sound.speak('phrases/iztrelvane')
      break
    case 'abort':
      sound.stopVoice()
      break
    case 'land':
      saveGame(game)
      sound.setPlanet(PLANETS[game.planet])
      sound.speak(`phrases/planet-arrival-${PLANETS[game.planet].id}`)
      break
    case 'ready':
      if (game.fuel.required.length === 0 && game.fuel.canLaunch(game.planet)) sound.speak('phrases/zapochni-iztrelvane')
      saveGame(game)
      break
    case 'fuel-needed':
      world.wiggle(elapsed)
      if (game.fuel.next) sound.hintFuel(game.fuel.next, true)
      fuelHud.classList.remove('hint')
      void fuelHud.offsetWidth
      fuelHud.classList.add('hint')
      lastHint = elapsed
      break
  }
}

function updateUI(): void {
  const phase = game.phase
  status.hidden = !['ready', 'countdown', 'takeoff', 'landing', 'deploy'].includes(phase)
  flightHint.hidden = phase !== 'space'
  exploreHint.hidden = phase !== 'explore'
  launchButton.hidden = phase !== 'ready' && phase !== 'countdown'
  keyboardHint.hidden = phase !== 'ready' && phase !== 'countdown'
  const displayedPlanet = PLANETS[phase === 'space' ? world.nearestPlanetIndex : game.planet].name
  if (planetName.textContent !== displayedPlanet) planetName.textContent = displayedPlanet
  locationCaption.textContent = phase === 'space' ? 'НАЙ-БЛИЗКА ПЛАНЕТА' : 'СЕГА СМЕ НА'
  location.classList.toggle('is-space', phase === 'space')
  fuelHud.hidden = !['ready', 'explore'].includes(phase) || game.fuel.required.length === 0
  const signature = `${game.fuel.required.join('')}:${game.fuel.filled.map(Number).join('')}`
  if (fuelSignature !== signature) {
    fuelSignature = signature
    fuelSegments.replaceChildren(...game.fuel.required.map((letter, index) => {
      const segment = document.createElement('span')
      segment.className = `fuel-segment${game.fuel.filled[index] ? ' filled' : ''}${!game.fuel.filled[index] && game.fuel.next === letter && game.fuel.filled.findIndex((value) => !value) === index ? ' next' : ''}`
      segment.textContent = letter
      return segment
    }))
  }
  launchButton.classList.toggle('fuel-ready', game.fuel.full && phase === 'ready')
  picker.hidden = phase !== 'space'
  if (phase === 'space') {
    const pickerKey = `${game.fuel.visited.map(Number).join('')}:${suggestedPlanet}`
    if (pickerSignature !== pickerKey) {
      pickerSignature = pickerKey
      picker.replaceChildren(...PLANETS.map((planet, index) => {
        const mark = document.createElement('button')
        mark.type = 'button'
        mark.className = `planet-choice${game.fuel.visited[index] ? ' visited' : ' unvisited'}${index === suggestedPlanet ? ' suggested' : ''}`
        mark.style.backgroundColor = planet.color
        mark.title = planet.name
        mark.setAttribute('aria-label', planet.name)
        mark.textContent = game.fuel.visited[index] ? '★' : '✦'
        mark.addEventListener('click', () => { suggestedPlanet = index; sound.planetChime() })
        return mark
      }))
    }
  }
  if (phase === 'ready') {
    eyebrow.textContent = 'ГОТОВИ ЗА ПРИКЛЮЧЕНИЕ?'
    title.textContent = 'Започни изтрелване'
    help.textContent = 'Задръж бутон на контролера'
  } else if (phase === 'countdown') {
    eyebrow.textContent = 'ПРОДЪЛЖАВАЙ ДА ДЪРЖИШ!'
    title.textContent = String(game.count)
    help.textContent = 'Приготви се за полет'
  } else if (phase === 'takeoff') {
    eyebrow.textContent = 'КЪМ ЗВЕЗДИТЕ'
    title.textContent = 'Изтрелване!'
    help.textContent = 'Полетяхме!'
  } else if (phase === 'landing') {
    eyebrow.textContent = 'НОВО ПРИКЛЮЧЕНИЕ'
    title.textContent = `Кацаме на ${PLANETS[game.planet].name}`
    help.textContent = 'Дръж се здраво!'
  } else if (phase === 'deploy') {
    eyebrow.textContent = 'ГОТОВИ ЗА ИЗСЛЕДВАНЕ'
    title.textContent = 'Здравей, плането!'
    help.textContent = 'Луноходът излиза'
  }
}

let last = performance.now()
let elapsed = 0
function frame(now: number): void {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
  last = now
  elapsed += dt
  const controls = input.read()
  if (!audioStarted && (controls.held || Math.hypot(controls.x, controls.y) > 0)) unlock()
  if (controls.held || Math.hypot(controls.x, controls.y) > 0.1) lastActivity = elapsed
  const previousPhase = game.phase
  for (const event of game.update(controls, dt)) handleEvent(event)
  if (previousPhase !== 'space' && game.phase === 'space') {
    suggestedPlanet = game.fuel.visited.findIndex((visited) => !visited)
    if (suggestedPlanet >= 0) sound.planetChime()
    saveGame(game)
  }
  sound.update(game.phase, game.timer)
  world.suggestedPlanetIndex = suggestedPlanet
  const index = world.update(game, elapsed)
  if (index !== undefined) {
    const result = game.fuel.collect(index)
    if (result) {
      letterValue.textContent = result.letter
      popupUntil = elapsed + 2.4
      sound.collectFuel(result.letter, game.fuel.filled.filter(Boolean).length - 1, result.repeated, result.full)
      const pad = navigator.getGamepads?.().find((item) => item?.connected)
      if (pad?.vibrationActuator) void pad.vibrationActuator.playEffect('dual-rumble', { duration: 100, strongMagnitude: 0.12, weakMagnitude: 0.2 }).catch((error: unknown) => console.warn('Controller rumble unavailable:', error))
      lastActivity = elapsed
      lastHint = elapsed
      saveGame(game)
    }
  }
  if (game.fuel.next && (game.phase === 'explore' || game.phase === 'ready') && elapsed - lastActivity >= 10 && elapsed - lastHint >= 10) {
    sound.hintFuel(game.fuel.next, false)
    world.pulseGuide(elapsed)
    lastHint = elapsed
  }
  if (elapsed - lastSave >= 2) { saveGame(game); lastSave = elapsed }
  popup.hidden = elapsed > popupUntil || (game.phase !== 'ready' && game.phase !== 'explore')
  updateUI()
  world.render()
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
