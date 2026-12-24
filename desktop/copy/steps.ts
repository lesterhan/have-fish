// The Edit menu's Undo and Redo, naming the step each would take back or put back.

import type { StepName } from '../shared/steps'

/** Words for every action a step takes, so a new action fails `bun run check` until it has some. */
type Words = { [A in StepName['action']]: (step: Extract<StepName, { action: A }>) => string }

const undo: Words = {
  write: ({ description }) => (description ? `Undo write ${description}` : 'Undo write a spend'),
  edit: ({ description }) => (description ? `Undo edit ${description}` : 'Undo edit a spend'),
  remove: ({ description }) => (description ? `Undo remove ${description}` : 'Undo remove a spend'),
  checkBalance: ({ name, date }) => `Undo check of ${name} for ${date}`,
  removeCheck: ({ name, date }) => `Undo remove check of ${name} for ${date}`,
  meetCheck: ({ name, date }) => `Undo start of ${name} to meet the check of ${date}`,
  addAccount: ({ name }) => `Undo add account ${name}`,
  start: ({ name }) => `Undo starting balance of ${name}`,
  cost: ({ name }) => `Undo cost of ${name}`,
  writeRate: ({ currency, date }) => `Undo ${currency} rate for ${date}`,
  writeAllRates: ({ count }) => (count === 1 ? 'Undo 1 rate' : `Undo ${count} rates`),
  fetchRates: ({ count }) => (count === 1 ? 'Undo 1 fetched rate' : `Undo ${count} fetched rates`),
  removeRate: ({ currency, date }) => `Undo remove ${currency} rate for ${date}`,
  chooseHome: () => 'Undo home currency',
  importFile: ({ file }) => `Undo import ${file}`,
  removeImport: ({ file }) => `Undo remove import ${file}`,
}

const redo: Words = {
  write: ({ description }) => (description ? `Redo write ${description}` : 'Redo write a spend'),
  edit: ({ description }) => (description ? `Redo edit ${description}` : 'Redo edit a spend'),
  remove: ({ description }) => (description ? `Redo remove ${description}` : 'Redo remove a spend'),
  checkBalance: ({ name, date }) => `Redo check of ${name} for ${date}`,
  removeCheck: ({ name, date }) => `Redo remove check of ${name} for ${date}`,
  meetCheck: ({ name, date }) => `Redo start of ${name} to meet the check of ${date}`,
  addAccount: ({ name }) => `Redo add account ${name}`,
  start: ({ name }) => `Redo starting balance of ${name}`,
  cost: ({ name }) => `Redo cost of ${name}`,
  writeRate: ({ currency, date }) => `Redo ${currency} rate for ${date}`,
  writeAllRates: ({ count }) => (count === 1 ? 'Redo 1 rate' : `Redo ${count} rates`),
  fetchRates: ({ count }) => (count === 1 ? 'Redo 1 fetched rate' : `Redo ${count} fetched rates`),
  removeRate: ({ currency, date }) => `Redo remove ${currency} rate for ${date}`,
  chooseHome: () => 'Redo home currency',
  importFile: ({ file }) => `Redo import ${file}`,
  removeImport: ({ file }) => `Redo remove import ${file}`,
}

/** What Undo or Redo says it would do with `name`: the menu's words, and the palette's. */
function said(way: 'undo' | 'redo', name: StepName): string {
  const words = way === 'undo' ? undo : redo
  switch (name.action) {
    case 'write':
      return words.write(name)
    case 'edit':
      return words.edit(name)
    case 'remove':
      return words.remove(name)
    case 'checkBalance':
      return words.checkBalance(name)
    case 'removeCheck':
      return words.removeCheck(name)
    case 'meetCheck':
      return words.meetCheck(name)
    case 'addAccount':
      return words.addAccount(name)
    case 'start':
      return words.start(name)
    case 'cost':
      return words.cost(name)
    case 'writeRate':
      return words.writeRate(name)
    case 'writeAllRates':
      return words.writeAllRates(name)
    case 'fetchRates':
      return words.fetchRates(name)
    case 'removeRate':
      return words.removeRate(name)
    case 'chooseHome':
      return words.chooseHome(name)
    case 'importFile':
      return words.importFile(name)
    case 'removeImport':
      return words.removeImport(name)
  }
}

export const steps = { undo, redo, said }
