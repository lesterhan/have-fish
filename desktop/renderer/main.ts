import { mount } from 'svelte'
import { showDensity } from './density'
import { homeCurrency } from './home.svelte'
import App from './shell/App.svelte'
import './fonts.css'
import './tokens.css'

const target = document.getElementById('app')
if (target === null) throw new Error('index.html has no #app')

// Shown before the first frame: the lists measure the density they are already laid out in.
const kept = await window.haveFish.invoke('settings.density.get', {})
if (kept.ok) showDensity(kept.value.density)

/** The ledger's home currency, asked before the first frame so no amount reads as CAD by default. */
async function loadHome(): Promise<void> {
  const asked = await window.haveFish.invoke('home.get', {})
  if (asked.ok) homeCurrency.code = asked.value.currency
}

await loadHome()
// A choice, an undo or a redo: any change to a setting is the ledger's home to read again.
window.haveFish.onChanged((changed) => {
  if (changed.some((one) => one.type === 'setting')) void loadHome()
})

mount(App, { target })
