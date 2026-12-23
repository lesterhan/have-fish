// An import's rows left to sort: its ids from main, then the rows a page of ids at a time.
import { type ListedTransaction, MAX_IDS, type Wire } from '../../../shared/commands'
import type { Ask } from '../../ledger/query'

type RowsLeft = { id: string; rows: ListedTransaction[] }

export async function rowsLeft(
  ask: Ask<'import.rows' | 'transaction.get'>,
  id: string,
): Promise<Wire<RowsLeft>> {
  const ids = await ask('import.rows', { id })
  if (!ids.ok) return ids
  if (ids.value.length === 0) return { ok: true, value: { id, rows: [] } }

  const pages: Promise<Wire<ListedTransaction[]>>[] = []
  for (let at = 0; at < ids.value.length; at += MAX_IDS) {
    pages.push(ask('transaction.get', { ids: ids.value.slice(at, at + MAX_IDS) }))
  }
  const rows: ListedTransaction[] = []
  for (const answer of await Promise.all(pages)) {
    if (!answer.ok) return answer
    rows.push(...answer.value)
  }
  return { ok: true, value: { id, rows } }
}
