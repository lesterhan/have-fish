import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { type Draft, type Opened, openFile } from './importing'
import { DRAFT } from './importing.fixtures'
import { previewOf } from './preview'

const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)
const openedOf = (text: string): Opened => openFile('mixed.csv', bytesOf(text))

const JULY = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'
const SIGNED = 'Date,Amount,Description\n2026-07-14,12.50,Coffee\n2026-07-15,40.00,Gift'
const BELOW = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,-3.00,Tea'
const TYPED = 'Date,Amount,Description,Type\n2026-07-14,12.50,Coffee,OUT\n2026-07-15,40.00,Gift,IN'
const SWAP = `${TYPED}\n2026-07-16,5.00,Swap,NEUTRAL`
const TYPE: Draft = { ...DRAFT, direction: 'Type', outWord: 'OUT', inWord: 'IN' }
const STATE: Draft = {
  ...DRAFT,
  status: 'State',
  sorts: [
    { word: 'DONE', went: true },
    { word: 'HELD', went: false },
  ],
}
const CARD_BELOW =
  'Date,Amount,Description\n2026-07-13,40.00,Payment\n2026-07-14,-12.50,Coffee\n2026-07-15,-3.00,Tea'
const CARD_ABOVE =
  'Date,Amount,Description\n2026-07-13,-40.00,Payment\n2026-07-14,12.50,Coffee\n2026-07-15,3.00,Tea'
const TIE = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,40.00,Payment'
const STOPPED =
  'Date,Amount,Description,Spent,Spent in\n2026-07-13,40.00,Payment,,\n2026-07-14,-12.50,Coffee,,\n2026-07-15,-15.00,Museum,10.00,EUR\n2026-07-16,5.00,Bus,,'
const EACH_ROWS = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-13,100.00,CAD,Gift,IN,,,',
  '2026-07-14,250.00,CZK,Bakery,OUT,,,',
  '2026-07-15,20.00,CAD,Museum,OUT,15.00,EUR,0.50',
  '2026-07-16,1000.00,CZK,Salary,IN,,,',
  '2026-07-17,12.00,EUR,Tram,OUT,,,',
  '2026-07-18,50.00,EUR,Prize,IN,,,',
].join('\n')

const sideWait = (out: boolean, rows: number, amount = 'Amount') => ({
  words: copy.imports.waits.side(out, rows),
  answer: { label: copy.imports.yes, given: { kind: 'side', amount, out } },
})
const wordWait = (word: string, rows: number, more: number) => ({
  words: copy.imports.waits.word(word, rows, more),
  answer: { label: copy.imports.waits.noMoney(word, rows), given: { kind: 'noMoney', word } },
})
const mostlyInAsk = (
  rows: number,
  of: number,
  description: string,
  amount: string,
  column = 'Amount',
  liability = true,
) => ({
  words: copy.imports.waits.mostlyIn(rows, of, description, amount),
  answer: { label: copy.imports.yes, given: { kind: 'mostlyIn', amount: column, liability } },
})

describe('the waits previewOf asks', () => {
  test('asks the yes when every row would be money in', () => {
    expect(previewOf(openedOf(SIGNED), DRAFT, false, 'CZK')?.waits).toEqual([sideWait(false, 2)])
  })

  test('asks the yes when every row would be money out and the switch is on', () => {
    expect(previewOf(openedOf(SIGNED), DRAFT, true, 'CZK')?.waits).toEqual([sideWait(true, 2)])
  })

  test('asks nothing when the rows would be money in and money out', () => {
    expect(previewOf(openedOf(JULY), DRAFT, false, 'CZK')?.waits).toEqual([])
  })

  test('asks nothing when the switch is off and every row would be money out', () => {
    const file = 'Date,Amount,Description\n2026-07-14,-3.00,Coffee\n2026-07-15,-4.00,Tea'
    expect(previewOf(openedOf(file), DRAFT, false, 'CZK')?.waits).toEqual([])
  })

  test('asks the yes when a card file written below zero would be money in', () => {
    expect(previewOf(openedOf(BELOW), DRAFT, true, 'CZK')?.waits).toEqual([sideWait(false, 2)])
  })

  test('asks nothing for a card file written below zero with the switch off', () => {
    expect(previewOf(openedOf(BELOW), DRAFT, false, 'CZK')?.waits).toEqual([])
  })

  test('keeps the yes to one side through a flip that leaves it true, and asks again when the side changes', () => {
    const draft: Draft = { ...DRAFT, oneSide: { amount: 'Amount', out: false } }
    expect(previewOf(openedOf(BELOW), draft, true, 'CZK')?.waits).toEqual([])
    expect(previewOf(openedOf(BELOW), draft, false, 'CZK')?.waits).toEqual([])
    expect(previewOf(openedOf(SIGNED), draft, true, 'CZK')?.waits).toEqual([sideWait(true, 2)])
  })

  test('says the one row for a file with one row', () => {
    const file = 'Date,Amount,Description\n2026-07-15,1500,Salary'
    expect(previewOf(openedOf(file), DRAFT, false, 'CZK')?.waits).toEqual([sideWait(false, 1)])
  })

  test('says the one row for a card file with one charge above zero', () => {
    const file = 'Date,Amount,Description\n2026-07-14,12.50,Coffee'
    expect(previewOf(openedOf(file), DRAFT, true, 'CZK', true)?.waits).toEqual([sideWait(true, 1)])
  })

  test('counts only the rows that are not 0.00', () => {
    const file =
      'Date,Amount,Description\n2026-07-14,0.00,Coffee\n2026-07-15,5.00,Tea\n2026-07-16,6.00,Gift'
    expect(previewOf(openedOf(file), DRAFT, false, 'CZK')?.waits).toEqual([sideWait(false, 2)])
  })

  test('asks nothing when every row is 0.00', () => {
    const file = 'Date,Amount,Description\n2026-07-14,0.00,Coffee'
    expect(previewOf(openedOf(file), DRAFT, false, 'CZK')?.waits).toEqual([])
  })

  test('counts only the rows the status says went through', () => {
    const file =
      'Date,Amount,Description,State\n2026-07-14,-40.00,Coffee,HELD\n2026-07-15,12.50,Gift,DONE\n2026-07-16,8.00,Tea,DONE'
    expect(previewOf(openedOf(file), STATE, false, 'CZK')?.waits).toEqual([sideWait(false, 2)])
  })

  test('asks nothing when the yes names this Amount column and side', () => {
    const draft: Draft = { ...DRAFT, oneSide: { amount: 'Amount', out: false } }
    expect(previewOf(openedOf(SIGNED), draft, false, 'CZK')?.waits).toEqual([])
  })

  test('asks again when another column is picked as Amount, naming it in the yes', () => {
    const file =
      'Date,Amount,Total,Description\n2026-07-14,12.50,13.50,Coffee\n2026-07-15,40.00,41.00,Gift'
    const draft: Draft = {
      ...DRAFT,
      amount: 'Total',
      oneSide: { amount: 'Amount', out: false },
    }
    expect(previewOf(openedOf(file), draft, false, 'CZK')?.waits).toEqual([
      sideWait(false, 2, 'Total'),
    ])
  })

  test('asks again when the switch changes the side the rows read as', () => {
    const draft: Draft = { ...DRAFT, oneSide: { amount: 'Amount', out: false } }
    expect(previewOf(openedOf(SIGNED), draft, true, 'CZK')?.waits).toEqual([sideWait(true, 2)])
  })

  test('asks nothing when In or out gives each amount its side', () => {
    expect(previewOf(openedOf(TYPED), TYPE, false, 'CZK')?.waits).toEqual([])
  })

  test('asks the yes and the accounts line in that order', () => {
    const draft: Draft = { ...DRAFT, currency: 'Currency' }
    expect(previewOf(openedOf(EACH_ROWS), draft, false, 'CZK')?.waits).toEqual([
      sideWait(false, 6),
      { words: copy.imports.waits.accounts(['CAD', 'EUR']), answer: null },
    ])
  })

  test('asks about the first word with no meaning with its row count', () => {
    expect(previewOf(openedOf(SWAP), TYPE, false, 'CZK')?.waits).toEqual([
      wordWait('NEUTRAL', 1, 0),
    ])
  })

  test('asks about a blank word as its own word', () => {
    const file = `${TYPED}\n2026-07-16,5.00,Swap,`
    expect(previewOf(openedOf(file), TYPE, false, 'CZK')?.waits).toEqual([wordWait('', 1, 0)])
  })

  test('counts the words after the first and skips the words said to have moved no money', () => {
    const file = [
      'Date,Amount,Description,Type',
      '2026-07-14,12.50,Coffee,OUT',
      '2026-07-15,40.00,Gift,IN',
      '2026-07-16,5.00,Swap,NEUTRAL',
      '2026-07-17,6.00,Hold,HOLD',
      '2026-07-18,7.00,Swap again,NEUTRAL',
    ].join('\n')
    expect(previewOf(openedOf(file), TYPE, false, 'CZK')?.waits).toEqual([
      wordWait('NEUTRAL', 2, 1),
    ])
    expect(
      previewOf(openedOf(file), { ...TYPE, noMoney: ['NEUTRAL'] }, false, 'CZK')?.waits,
    ).toEqual([wordWait('HOLD', 1, 0)])
  })

  test('groups words without case, spelled as first met', () => {
    const file =
      'Date,Amount,Description,Type\n2026-07-14,5.00,Swap,Neutral\n2026-07-15,6.00,Swap again,NEUTRAL'
    expect(previewOf(openedOf(file), TYPE, false, 'CZK')?.waits).toEqual([
      wordWait('Neutral', 2, 0),
    ])
  })

  test('skips a word said to have moved no money without case', () => {
    expect(
      previewOf(openedOf(SWAP), { ...TYPE, noMoney: ['neutral'] }, false, 'CZK')?.waits,
    ).toEqual([])
  })

  test('does not ask about a word on a row the status left out', () => {
    const file = [
      'Date,Amount,Description,State,Type',
      '2026-07-14,12.50,Coffee,DONE,OUT',
      '2026-07-15,40.00,Gift,DONE,IN',
      '2026-07-16,5.00,Swap,HELD,NEUTRAL',
    ].join('\n')
    expect(previewOf(openedOf(file), { ...TYPE, ...STATE }, false, 'CZK')?.waits).toEqual([])
  })

  test('asks no word when the move word reads the row', () => {
    expect(
      previewOf(openedOf(SWAP), { ...TYPE, moveWord: 'NEUTRAL' }, false, 'CZK')?.waits,
    ).toEqual([])
  })

  test('asks the word wait before the accounts line, and no account for a currency only a left-out row names', () => {
    const file = `${EACH_ROWS}\n2026-07-19,30.00,USD,Souvenirs,NEUTRAL,,,`
    const draft: Draft = { ...DRAFT, currency: 'Currency', ...TYPE, direction: 'Direction' }
    expect(previewOf(openedOf(file), draft, false, 'CZK')?.waits).toEqual([
      wordWait('NEUTRAL', 1, 0),
      { words: copy.imports.waits.accounts(['CAD', 'EUR']), answer: null },
    ])
  })

  test('asks how many rows would be money in when a card file reads mostly as money in', () => {
    expect(previewOf(openedOf(CARD_BELOW), DRAFT, true, 'CZK', true)?.waits).toEqual([
      mostlyInAsk(2, 3, 'Coffee', '12.50 CZK'),
    ])
  })

  test('asks nothing when a card file reads mostly as money out', () => {
    expect(previewOf(openedOf(CARD_ABOVE), DRAFT, true, 'CZK', true)?.waits).toEqual([])
  })

  test('asks when as many rows would be money in as out', () => {
    expect(previewOf(openedOf(TIE), DRAFT, true, 'CZK', true)?.waits).toEqual([
      mostlyInAsk(1, 2, 'Coffee', '12.50 CZK'),
    ])
  })

  test('asks nothing when fewer rows would be money in than out', () => {
    const file =
      'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,40.00,Payment\n2026-07-16,5.00,Refund'
    expect(previewOf(openedOf(file), DRAFT, true, 'CZK', true)?.waits).toEqual([])
  })

  test('asks how many rows would be money in when a card file read with the switch off reads mostly as money in', () => {
    expect(previewOf(openedOf(CARD_ABOVE), DRAFT, false, 'CZK', true)?.waits).toEqual([
      mostlyInAsk(2, 3, 'Coffee', '12.50 CZK', 'Amount', false),
    ])
  })

  test('asks nothing when a card file read with the switch off reads mostly as money out', () => {
    expect(previewOf(openedOf(CARD_BELOW), DRAFT, false, 'CZK', true)?.waits).toEqual([])
  })

  test('asks nothing about mostly money in for an account I don’t owe, the switch on', () => {
    expect(previewOf(openedOf(CARD_BELOW), DRAFT, true, 'CZK')?.waits).toEqual([])
  })

  test('asks nothing about mostly money in for an account I don’t owe, the switch off', () => {
    expect(previewOf(openedOf(CARD_ABOVE), DRAFT, false, 'CZK')?.waits).toEqual([])
  })

  test('counts no 0.00 row on either side of the card question', () => {
    const file = `${CARD_BELOW}\n2026-07-16,0.00,Card check`
    expect(previewOf(openedOf(file), DRAFT, true, 'CZK', true)?.waits).toEqual([
      mostlyInAsk(2, 3, 'Coffee', '12.50 CZK'),
    ])
  })

  test('counts only the rows the status says went through for the card question', () => {
    const file = [
      'Date,Amount,Description,State',
      '2026-07-13,40.00,Payment,DONE',
      '2026-07-14,-12.50,Coffee,DONE',
      '2026-07-15,-50.00,Hotel,HELD',
      '2026-07-16,60.00,Deposit,HELD',
      '2026-07-17,70.00,Car,HELD',
    ].join('\n')
    expect(previewOf(openedOf(file), STATE, true, 'CZK', true)?.waits).toEqual([
      mostlyInAsk(1, 2, 'Coffee', '12.50 CZK'),
    ])
  })

  test('counts a waiting currency’s rows in the card question, before the accounts line', () => {
    const file =
      'Date,Amount,Description,Currency\n2026-07-13,40.00,Payment,CZK\n2026-07-14,-12.50,Coffee,CZK\n2026-07-15,-3.00,Tea,EUR'
    expect(
      previewOf(openedOf(file), { ...DRAFT, currency: 'Currency' }, true, 'CZK', true)?.waits,
    ).toEqual([
      mostlyInAsk(2, 3, 'Coffee', '12.50 CZK'),
      { words: copy.imports.waits.accounts(['EUR']), answer: null },
    ])
  })

  test('asks nothing about sides when In or out reads the rows, the switch on', () => {
    const file =
      'Date,Amount,Description,Type\n2026-07-13,40.00,Payment,OUT\n2026-07-14,12.50,Coffee,IN\n2026-07-15,3.00,Tea,IN'
    expect(previewOf(openedOf(file), TYPE, true, 'CZK', true)?.waits).toEqual([])
  })

  test('asks nothing when the card question’s yes names this Amount column', () => {
    expect(
      previewOf(
        openedOf(CARD_BELOW),
        { ...DRAFT, mostlyIn: { amount: 'Amount', liability: true } },
        true,
        'CZK',
        true,
      )?.waits,
    ).toEqual([])
  })

  test('asks the card question with the switch on though its yes was given with it off', () => {
    expect(
      previewOf(
        openedOf(TIE),
        { ...DRAFT, mostlyIn: { amount: 'Amount', liability: false } },
        true,
        'CZK',
        true,
      )?.waits,
    ).toEqual([mostlyInAsk(1, 2, 'Coffee', '12.50 CZK')])
  })

  test('asks the card question with the switch off though its yes was given with it on', () => {
    expect(
      previewOf(
        openedOf(TIE),
        { ...DRAFT, mostlyIn: { amount: 'Amount', liability: true } },
        false,
        'CZK',
        true,
      )?.waits,
    ).toEqual([mostlyInAsk(1, 2, 'Payment', '40.00 CZK', 'Amount', false)])
  })

  test('asks the card question again for another Amount column, naming it in the yes', () => {
    const file = [
      'Date,Amount,Total,Description',
      '2026-07-13,40.00,41.00,Payment',
      '2026-07-14,-12.50,-13.50,Coffee',
      '2026-07-15,-3.00,-4.00,Tea',
    ].join('\n')
    expect(
      previewOf(
        openedOf(file),
        { ...DRAFT, amount: 'Total', mostlyIn: { amount: 'Amount', liability: true } },
        true,
        'CZK',
        true,
      )?.waits,
    ).toEqual([mostlyInAsk(2, 3, 'Coffee', '13.50 CZK', 'Total')])
  })

  test('asks the card question though every-row’s yes was given for this column', () => {
    expect(
      previewOf(
        openedOf(CARD_BELOW),
        { ...DRAFT, oneSide: { amount: 'Amount', out: false } },
        true,
        'CZK',
        true,
      )?.waits,
    ).toEqual([mostlyInAsk(2, 3, 'Coffee', '12.50 CZK')])
  })

  test('asks every-row’s question though the card question’s yes was given', () => {
    expect(
      previewOf(
        openedOf(BELOW),
        { ...DRAFT, mostlyIn: { amount: 'Amount', liability: true } },
        true,
        'CZK',
        true,
      )?.waits,
    ).toEqual([sideWait(false, 2)])
  })

  test('asks a card file’s every-row question alone when every row would be money in', () => {
    expect(previewOf(openedOf(BELOW), DRAFT, true, 'CZK', true)?.waits).toEqual([
      sideWait(false, 2),
    ])
  })

  test('asks nothing of a card file all money in once every-row’s yes is given', () => {
    expect(
      previewOf(
        openedOf(BELOW),
        { ...DRAFT, oneSide: { amount: 'Amount', out: false } },
        true,
        'CZK',
        true,
      )?.waits,
    ).toEqual([])
  })

  test('says the code of a CAD example amount', () => {
    expect(previewOf(openedOf(CARD_BELOW), DRAFT, true, 'CAD', true)?.waits).toEqual([
      mostlyInAsk(2, 3, 'Coffee', '12.50 CAD'),
    ])
  })

  test('counts no row that stops the import in the card question', () => {
    expect(
      previewOf(
        openedOf(STOPPED),
        { ...DRAFT, paid: 'Spent', paidIn: 'Spent in' },
        true,
        'CZK',
        true,
      )?.waits,
    ).toEqual([{ words: copy.imports.stops([[4]]), answer: null, inFile: true }])
  })

  test('asks the card question before the stop line', () => {
    const file = `${STOPPED}\n2026-07-17,-3.00,Tea,,`
    expect(
      previewOf(openedOf(file), { ...DRAFT, paid: 'Spent', paidIn: 'Spent in' }, true, 'CZK', true)
        ?.waits,
    ).toEqual([
      mostlyInAsk(2, 4, 'Coffee', '12.50 CZK'),
      { words: copy.imports.stops([[4]]), answer: null, inFile: true },
    ])
  })
})
