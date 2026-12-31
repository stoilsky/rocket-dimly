# Ракета Димли

A gentle Bulgarian alphabet adventure for a young player. Fly to any of eight planets, collect letters with an astronaut, and return to the rocket to travel again. There are no fail states or timers in exploration.

## Play

Install Node.js 20.19+ or 22.12+, then run:

```sh
npm install
npm run dev
```

Open the address printed by Vite. Audio may require a keyboard press or click first, depending on browser autoplay rules.

- **Gamepad:** hold any button to count down; releasing it cancels the launch. Use the left stick to fly or drive in the direction shown on screen.
- Connect a second gamepad to join exploration as the red-helmet astronaut. Both players can collect the same fuel; the shared camera zooms out and limits their separation. Player one controls the rocket and returns to it to board. Disconnecting the second gamepad removes the second astronaut until it reconnects.
- **Keyboard:** hold Space to launch and use WASD or the arrow keys to fly and drive. The on-screen launch button can also be held with a pointer.
- The space view shows the whole solar system as smooth, procedurally textured planets slowly orbit the Sun; sizes, distances and speeds are exaggerated for play. The camera zooms in as the rocket approaches a planet. Fly near a planet to land automatically. Walk over the floating letters to hear them. Once the explorer has moved away from the rocket, walk back to it to launch again.
- After touchdown, the nose cargo hatch opens and a four-segment robotic arm unfolds from its side bay to load rocks. The hatch stays open until launch preparation, when the arm folds back into its housing.
- Every planet has a smooth, procedurally colored globe that can be explored all the way around, with a planet-specific sky. The camera follows the explorers and the controls remain screen-relative; letters are scattered across the globe.
- Collect the letters and syllables shown in the fuel tank, then drive back to the rocket when the tank is full. If you return early, move the stick to go back out and collect the missing items.
- Collect all the fuel on a planet to mark it with a flag in the space view. Flagged planets cannot be landed on again. Refreshing starts a new journey; progress is not saved.
- Add `?p=1` through `?p=8` to the URL to start exploring Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus or Neptune respectively (for example, `http://localhost:5173/?p=1`). Without a valid planet parameter, the journey starts in the center of the solar system.
- Add `&ready=true` to a planet link (for example, `?p=1&ready=true`) to start at the rocket with a full tank, ready for the launch countdown.
- Add `?end=true` to preview the finale. Press the on-screen button to start the scene and narration; the interaction allows audio playback in browsers that block autoplay.
- The music button mutes music, speech and sound effects. In the development server, press **F** to fill the current tank, **M** to cycle through planet music previews, or **I** to try a Mercury impact while safely exploring. Landing on a planet restores its music.

The gas and ice giants have imagined exploration surfaces for play, rather than scientifically accurate landings. On Mercury, occasional asteroids fall without a ground warning and aim near the explorer's predicted path, then gently bounce them; there is no damage or lost progress. Uranus has icy peaks, deep ravines, scattered ice chunks and falling snow; the explorer leaves lasting footprints with soft snow crunches. Neptune is a shallow sea with ambient splashes: currents gently carry the explorer, and occasional large waves splash and knock them down before they automatically get back up. Space and planet music and impact, snow step, landing, deployment and hinge motor sound effects are generated locally. Existing Bulgarian speech is prerecorded using `bg-BG-KalinaNeural` and `bg-BG-BorislavNeural`; check applicable Microsoft service terms before distributing those recordings. The ready-for-flight and finale phrases use the local MIT-licensed bgmtts2 `woman3` voice. Speech playback does not use browser text-to-speech.

All letters currently used by fuel and the ready-for-flight phrase have recordings. **Ъ, Ь and Ю** have no recordings and are not currently in the game's alphabet; if they are added later, provide recordings before configuring them as fuel letters. Failed recordings are reported in the browser console.

Fuel letters are configured in `PLANET_FUEL_LETTERS` in `src/planets.ts`; list three entries per planet, including duplicates if desired.

## Development

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

`src/gameplay.ts` contains the phase state machine and screen-relative driving, `src/world.ts` creates the scenes, `src/rocket.ts` builds the textured rocket, landing gear and mining arm, `src/mercury.ts` defines Mercury's terrain and spherical coordinates, `src/planet-surface.ts` and `src/planet-sky.ts` define the other surfaces and skies, and `src/planets.ts` defines destinations and music themes. Speech recordings can be generated with `npm run speech -- --help`.

For experimenting with the separate bgmtts2 `woman3` voice, create a Python virtual environment and run:

```sh
python3 -m venv ~/.venvs/rocket-dimly-bgmtts2
~/.venvs/rocket-dimly-bgmtts2/bin/pip install 'bgmtts2 @ https://huggingface.co/monydochev/bgmtts2/resolve/main/bgmtts2-0.4.9-py3-none-any.whl'
~/.venvs/rocket-dimly-bgmtts2/bin/python scripts/generate-speech-bgmtts2.py --output-dir /tmp/bgmtts2-speech 'Здравей' 'Добър ден'
```

The model downloads on first use. Each argument becomes a numbered WAV file; existing files are not overwritten. These experimental recordings do not replace the game's existing speech.
