// The window in a browser tab: with ?scene=<name>, sets the clock and the stand-in bridge, then
// runs the window's own main. A density= sets the density over the scene's own, for the design
// bench. With no scene named, the index: a card for each.

import { replayBridge } from './bridge'
import { densityFor } from './controls'
import { EMPTY, type Fixture, noonOf } from './fixture'
import { type Scene, type Stand, sceneNamed } from './scenes'
import { play } from './steps'

const asked = new URLSearchParams(location.search)
const scene = sceneNamed(asked.get('scene'))

if (scene === null) await index()
else await show(scene, asked.get('density'))

/** The index, loaded only here so a scene's page carries none of it. */
async function index() {
  const app = document.getElementById('app')
  if (app === null) throw new Error('index.html has no #app')
  const { drawIndex } = await import('./index-page')
  drawIndex(app)
}

/** The window over `scene`'s fixture, as if main had answered it; the window can't tell. */
async function show(scene: Scene, density: string | null) {
  const fixture =
    scene.fixture === 'empty'
      ? EMPTY
      : ((await import(`./fixtures/${scene.fixture}.json`)) as { default: Fixture }).default
  // The window reads the time only through Date.now, via todayIn: it is always noon of the
  // fixture's last day, so a shot doesn't move with the calendar.
  Date.now = () => noonOf(fixture.today)
  const bridge = replayBridge(fixture, { density: densityFor(scene, density), rates: scene.rates })
  window.haveFish = bridge
  if (scene.stand !== undefined) await standRates(scene.stand)
  else await import('../renderer/main')
  // A shot waits for the mark play sets, never for a timer.
  await play(scene.steps, bridge)
}

/** The rates popover alone, in the density and home currency the window would have. */
async function standRates(stand: Stand) {
  const target = document.getElementById('app')
  if (target === null) throw new Error('index.html has no #app')
  await import('../renderer/fonts.css')
  await import('../renderer/tokens.css')
  const [{ mount }, { showDensity }, { homeCurrency }, { default: RatesStand }] = await Promise.all(
    [
      import('svelte'),
      import('../renderer/density'),
      import('../renderer/home.svelte'),
      import('./RatesStand.svelte'),
    ],
  )
  const kept = await window.haveFish.invoke('settings.density.get', {})
  if (kept.ok) showDensity(kept.value.density)
  homeCurrency.code = 'CAD'
  mount(RatesStand, { target, props: { stand } })
  // A frame for the popover to ask whether lookup is on, before a step clicks its Fetch.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}
