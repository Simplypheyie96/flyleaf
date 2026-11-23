/* The reader's own pages (2026-11-23). Two parts of the journal come in two
   styles each, and the reader picks in Settings → Pages:

   - filters: folder `tabs` along the shelf (default), or one torn `sheet`
     holding what to show, the order and the layout.
   - journal: a book's keeps as days on a `thread` (default), or a ruled
     `notebook` with a divider tab per kind.

   Saved on this device, like the keep sheet's style. */

export type FilterStyle = 'tabs' | 'sheet'
export type JournalStyle = 'thread' | 'notebook'

const FILTER_KEY = 'flyleaf-filter-style'
const JOURNAL_KEY = 'flyleaf-journal-style'
export const PAGES_EVENT = 'flyleaf-pages'

function read<T extends string>(key: string, other: T, fallback: T): T {
  try {
    return localStorage.getItem(key) === other ? other : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* A private window keeps nothing; the default stands. */
  }
  window.dispatchEvent(new Event(PAGES_EVENT))
}

export const getFilterStyle = () => read<FilterStyle>(FILTER_KEY, 'sheet', 'tabs')
export const setFilterStyle = (style: FilterStyle) => write(FILTER_KEY, style)
export const getJournalStyle = () => read<JournalStyle>(JOURNAL_KEY, 'notebook', 'thread')
export const setJournalStyle = (style: JournalStyle) => write(JOURNAL_KEY, style)
