import './style.css'
import { InputManager } from './input'
import { GameState, type GameEvent } from './gameplay'
import { PLANETS } from './planets'
import { Sound } from './audio/sound'
import { World } from './world'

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
  <div id="fuel-hud" class="fuel-hud" hidden aria-label="Ракетно гориво">
    <svg class="fuel-icon" viewBox="0 0 40 52" aria-hidden="true">
      <path class="fuel-flame" d="M15 38 Q14 46 20 51 Q26 46 25 38 Z" fill="#ffae4c" stroke="#ffe488" stroke-width="2"/>
      <path d="M13 26 L6 34 L7 40 L15 36 M27 26 L34 34 L33 40 L25 36" fill="#df785a" stroke="#fff9e8" stroke-width="2" stroke-linejoin="round"/>
      <path d="M20 3 C11 10 11 22 13 37 L27 37 C29 22 29 10 20 3 Z" fill="#fff9e8" stroke="#d7e7e2" stroke-width="2"/>
      <circle cx="20" cy="21" r="4" fill="#62cfc7" stroke="#35576b" stroke-width="1.5"/>
    </svg>
    <div class="fuel-gauge">
      <div id="fuel-tube" class="fuel-tube" role="progressbar" aria-label="Събрано гориво" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div id="fuel-level" class="fuel-level"></div></div>
      <div id="fuel-segments" class="fuel-segments"></div>
    </div>
  </div>
  <div id="status" class="status" aria-live="polite">
    <div id="status-eyebrow" class="eyebrow">ГОТОВИ ЗА ПРИКЛЮЧЕНИЕ?</div>
    <div id="status-title" class="status-title">Започни изтрелване</div>
    <div id="status-help" class="status-help">Задръж бутон на контролера</div>
    <button id="launch-button" class="launch-button">ЗАДРЪЖ ЗА СТАРТ <span>↗</span><b class="fuel-button-icon" aria-hidden="true">✕</b></button>
    <div class="keyboard-hint">или задръж интервал</div>
  </div>
  <div id="flight-hint" class="flight-hint" hidden>ДВИЖИ С ДЖОЙСТИКА <span>✦</span> ОТКРИЙ ПЛАНЕТА</div>
  <div id="explore-hint" class="explore-hint" hidden><span>✦</span> Открий буквите и сричките · Върни се при ракетата</div>
  <button id="preview-ending" class="preview-ending" hidden>ПУСНИ ФИНАЛА</button>
  <div id="end-screen" class="end-screen" hidden aria-live="polite">КРАЙ</div>
`

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector)
  if (!found) throw new Error(`Missing element ${selector}`)
  return found
}

const input = new InputManager()
const parameters = new URLSearchParams(window.location.search)
const planetParameter = parameters.get('p')
const planetNumber = planetParameter !== null && /^[1-9]\d*$/.test(planetParameter) ? Number(planetParameter) : NaN
const startPlanet = planetNumber <= PLANETS.length ? planetNumber - 1 : undefined
if (planetParameter !== null && startPlanet === undefined) console.warn(`Invalid planet parameter: ${planetParameter}`)
const game = new GameState(startPlanet, parameters.get('ready') === 'true')
let previewWaiting = parameters.get('end') === 'true'
if (previewWaiting) game.phase = 'ending-flight'
const sound = new Sound(PLANETS[game.planet])
const world = new World(element('#view'))
world.onSnowStep = () => { if (!document.hidden) sound.snowStep() }
world.onLightning = () => { if (!document.hidden) sound.lightningCrackle() }
world.onImpactFall = () => { if (!document.hidden) sound.asteroidWhistle() }
world.onImpact = () => { if (!document.hidden) sound.asteroidBoom() }
world.onImpactCancel = () => sound.stopAsteroidWhistle()
const status = element('#status')
const title = element('#status-title')
const eyebrow = element('#status-eyebrow')
const help = element('#status-help')
const launchButton = element<HTMLButtonElement>('#launch-button')
const soundButton = element<HTMLButtonElement>('#sound')
const header = element<HTMLElement>('header')
const endScreen = element('#end-screen')
const previewEnding = element<HTMLButtonElement>('#preview-ending')
const popup = element('#letter-popup')
const letterValue = element('#letter-value')
const planetName = element('#planet-name')
const location = element('.location')
const flightHint = element('#flight-hint')
const exploreHint = element('#explore-hint')
const keyboardHint = element('.keyboard-hint')
const fuelHud = element('#fuel-hud')
const fuelSegments = element('#fuel-segments')
const fuelTube = element('#fuel-tube')
const fuelLevel = element('#fuel-level')

let audioStarted = false
let audioStarting = false
let popupUntil = 0
let lastActivity = 0
let lastHint = 0
let fuelSignature = ''
let endingNarrationFinished = false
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
  }
  if (import.meta.env.DEV && event.code === 'KeyI' && !event.repeat) world.debugImpact(game, input.read())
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
previewEnding.addEventListener('click', () => {
  if (!previewWaiting) return
  previewWaiting = false
  unlock()
  handleEvent({ type: 'ending' })
})
function suspendCountdown(): void {
  if (game.cancelCountdown()) sound.stopVoice()
}
window.addEventListener('blur', suspendCountdown)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    suspendCountdown()
    sound.stopHinges()
    sound.stopAsteroidWhistle()
    sound.cancelAsteroidSpeech()
  }
})

function handleEvent(event: GameEvent): void {
  switch (event.type) {
    case 'number':
      sound.cancelFuelSpeech()
      sound.speak(`numbers/${event.value}`)
      break
    case 'launch':
      sound.speak('phrases/iztrelvane')
      break
    case 'ending':
      endingNarrationFinished = false
      sound.speak('phrases/final-journey', () => { endingNarrationFinished = true })
      break
    case 'abort':
      sound.stopVoice()
      break
    case 'land':
      sound.setPlanet(PLANETS[game.planet])
      sound.speak(`phrases/planet-arrival-${PLANETS[game.planet].id}`)
      break
    case 'ready':
      if (game.fuel.required.length === 0 && game.fuel.canLaunch(game.planet)) sound.speak('phrases/zapochni-iztrelvane')
      break
    case 'fuel-needed':
      world.wiggle(elapsed)
      if (game.fuel.next) sound.hintFuel(game.fuel.next, true)
      fuelHud.classList.remove('hint')
      void fuelHud.offsetWidth
      fuelHud.classList.add('hint')
      lastHint = elapsed
      break
    case 'wave-impact':
      if (!document.hidden) sound.waveImpact()
      break
  }
}

function updateUI(): void {
  const phase = game.phase
  const ended = phase === 'ended'
  endScreen.hidden = !ended
  header.hidden = ended || phase === 'ending-flight'
  previewEnding.hidden = !previewWaiting
  status.hidden = !['ready', 'countdown', 'takeoff', 'landing', 'deploy'].includes(phase)
  flightHint.hidden = phase !== 'space'
  exploreHint.hidden = phase !== 'explore'
  launchButton.hidden = phase !== 'ready' && phase !== 'countdown'
  keyboardHint.hidden = phase !== 'ready' && phase !== 'countdown'
  const displayedPlanet = PLANETS[game.planet].name
  if (planetName.textContent !== displayedPlanet) planetName.textContent = displayedPlanet
  location.hidden = phase === 'space' || phase === 'ending-flight' || ended
  fuelHud.hidden = !['ready', 'explore'].includes(phase) || game.fuel.required.length === 0
  const signature = `${game.planet}:${JSON.stringify(game.fuel.required)}`
  if (fuelSignature !== signature) {
    fuelSignature = signature
    fuelSegments.replaceChildren(...game.fuel.required.map((letter) => {
      const segment = document.createElement('span')
      segment.className = 'fuel-segment'
      segment.textContent = letter.toUpperCase()
      return segment
    }))
  }
  const collected = game.fuel.filled.filter(Boolean).length
  const progress = game.fuel.required.length ? collected / game.fuel.required.length : 0
  fuelLevel.style.transform = `scaleY(${progress})`
  fuelTube.setAttribute('aria-valuenow', String(Math.round(progress * 100)))
  fuelHud.classList.toggle('full', game.fuel.full)
  const nextIndex = game.fuel.filled.findIndex((value) => !value)
  Array.from(fuelSegments.children).forEach((segment, index) => {
    segment.classList.toggle('filled', game.fuel.filled[index])
    segment.classList.toggle('next', index === nextIndex)
  })
  launchButton.classList.toggle('fuel-ready', game.fuel.full && phase === 'ready')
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
  const [controls, secondControls] = input.readPlayers()
  const magnitude = Math.max(Math.hypot(controls.x, controls.y), secondControls ? Math.hypot(secondControls.x, secondControls.y) : 0)
  const held = controls.held || !!secondControls?.held
  if (!audioStarted && (held || magnitude > 0)) unlock()
  if (held || magnitude > 0.1) lastActivity = elapsed
  const hitStop = world.updateImpacts(game, dt, !document.hidden, controls)
  for (const event of game.updatePlayers(controls, secondControls, hitStop || previewWaiting ? 0 : dt)) handleEvent(event)
  if (game.phase === 'ending-flight' && endingNarrationFinished && game.timer >= 5.4) game.finishEnding()
  const deploymentTimer = game.arrivalDeploymentTimer
  const soundPhase = deploymentTimer !== undefined && (game.phase === 'deploy' || game.phase === 'explore' || game.phase === 'ready')
    ? 'deploy' : game.phase
  sound.update(soundPhase, soundPhase === 'deploy' ? deploymentTimer ?? game.timer : game.timer)
  const index = world.update(game, elapsed, controls)
  if (!document.hidden) sound.updateHinges(world.hingePositions, elapsed, world.rocketDistance)
  if (index !== undefined) {
    const result = game.fuel.collect(index)
    if (result) {
      letterValue.textContent = result.value.toUpperCase()
      popupUntil = elapsed + 2.4
      sound.collectFuel(result.value, game.fuel.filled.filter(Boolean).length - 1, result.repeated, result.full, result.type)
      const pad = input.gamepad(world.lastCollector)
      if (pad?.vibrationActuator) void pad.vibrationActuator.playEffect('dual-rumble', { duration: 100, strongMagnitude: 0.12, weakMagnitude: 0.2 }).catch((error: unknown) => console.warn('Controller rumble unavailable:', error))
      lastActivity = elapsed
      lastHint = elapsed
    }
  }
  if (game.fuel.next && (game.phase === 'explore' || game.phase === 'ready') && elapsed - lastActivity >= 10 && elapsed - lastHint >= 10) {
    sound.hintFuel(game.fuel.next, false)
    world.pulseGuide(elapsed)
    lastHint = elapsed
  }
  popup.hidden = elapsed > popupUntil || (game.phase !== 'ready' && game.phase !== 'explore')
  updateUI()
  world.render()
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
