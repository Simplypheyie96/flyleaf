import Dexie from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import db, { type Book, type Entry, type EntryType } from './db'

/** Every book kept, newest first — the order a shelf actually fills.

    `undefined` while Dexie is opening, which is deliberately not the same
    value as an empty shelf: showing "nothing here yet" for the two frames
    before the database answers would make a full library flicker through its
    own empty state on every cold load. */
export function useLibrary(): Book[] | undefined {
  return useLiveQuery(() => db.books.orderBy('addedAt').reverse().toArray(), [])
}

/** The most recent keep from each of the given books, by book id.

    One `.last()` per book on the `[bookId+createdAt]` index rather than one
    sweep of the whole table, because a sweep would have to materialise every
    row to sort it — and the rows carry the recordings and the pictures. A
    reader with a year of voice notes would be loading all of them to render a
    list of five lines. This reads exactly one row per book instead.

    `undefined` while Dexie is opening, on the same reasoning as above: a feed
    that rendered "nothing kept yet" for two frames would say something false
    about every book on the shelf. */
export function useLatestKeeps(
  bookIds: number[],
): Record<number, Entry | undefined> | undefined {
  /* The ids themselves are the dependency, not the array holding them — a
     fresh array of the same five books arrives on every render of the shelf,
     and depending on the array would re-run this query each time. */
  const key = bookIds.join(',')

  return useLiveQuery(async () => {
    const pairs = await Promise.all(
      bookIds.map(
        async (id) =>
          [
            id,
            await db.entries
              .where('[bookId+createdAt]')
              .between([id, Dexie.minKey], [id, Dexie.maxKey])
              .last(),
          ] as const,
      ),
    )
    return Object.fromEntries(pairs)
  }, [key])
}

/** The last few things kept, across every book — Home's timeline.

    Ordered by the primary key rather than `createdAt`: `++id` is an
    autoincrement, so descending id *is* newest-first, and it is an index
    Dexie can walk backwards from the end. Sorting on `createdAt` would need
    an index that does not exist, or a full read of the table — including
    every recording — to sort a list of five.

    `limit` before `toArray` matters: only the rows that are actually shown
    are materialised, so the blobs of the other four hundred stay on disk. */
export function useRecentKeeps(count = 6): Entry[] | undefined {
  return useLiveQuery(
    () => db.entries.orderBy('id').reverse().limit(count).toArray(),
    [count],
  )
}

/** Every kept QUOTE's id — the pool Home's draw pulls one out of.

    A shuffle whose pool is the last six entries is a feed with extra steps:
    the whole point is that the line you kept in March, out of a book you
    finished, can surface. So the pool is the whole table, back to the
    beginning — but quotes only, and that restriction is the point of the
    hook rather than an optimisation.

    QUOTES ONLY, BECAUSE AN UNANNOUNCED RETURN IS NOT NEUTRAL.

    A quote is someone else's sentence, chosen because it was worth keeping,
    and a reader who meets it again on a Tuesday morning meets a good line
    twice. A note is not that. A note is the reader's own voice, often written
    in the middle of a book that was upsetting them — a grief, a diagnosis, an
    argument they were having with the author or with themselves. Resurfacing
    that unbidden, on the home screen, with a moth flying in beside it, is the
    app cheerfully handing someone their own bad afternoon back. The reader
    asked for it once, when they wrote it. They did not ask for it today.

    So the other seven types stay where they were put, reachable from the book
    they belong to, in the order and context the reader chose. Only quotes
    volunteer themselves.

    Affordable because it never touches a row: `primaryKeys()` walks the
    `type` index and returns numbers. A reader with two thousand memories —
    recordings and all — costs a few kilobytes of integers here, and not one
    blob is read until a card is actually drawn. */
export function useQuoteIds(): number[] | undefined {
  return useLiveQuery(
    () => db.entries.where('type').equals('quote').primaryKeys() as Promise<number[]>,
    [],
  )
}

/** The one keep a draw landed on. Keyed by id, so a re-render that did not
    change the draw does not re-read the row. */
export function useKeep(id: number | undefined): Entry | undefined {
  return useLiveQuery(() => (id === undefined ? undefined : db.entries.get(id)), [id])
}

/** How many memories the whole shelf is carrying. A count on the table, so no
    row — and no voice-memo blob — is read to produce it. */
export function useKeepTotal(): number | undefined {
  return useLiveQuery(() => db.entries.count(), [])
}

/** How many memories a single book is carrying. Counted on the compound
    index, so nothing is read to produce the number. */
export function useKeepCount(bookId: number | undefined): number | undefined {
  return useLiveQuery(
    () => (bookId === undefined ? 0 : db.entries.where('bookId').equals(bookId).count()),
    [bookId],
  )
}

/** How much has been kept from each of the given books, by book id.

    The same one-index trick as `useLatestKeeps`, with `.count()` instead of
    `.last()` — Dexie counts inside the index without materialising a single
    row, so no recording or picture is ever loaded to find out that a book has
    nine memories. Powers the shelf's "most memories" sort and its
    "has memories" filter. */
export function useKeepCounts(bookIds: number[]): Record<number, number> | undefined {
  const key = bookIds.join(',')

  return useLiveQuery(async () => {
    const pairs = await Promise.all(
      bookIds.map(
        async (id) =>
          [
            id,
            await db.entries
              .where('[bookId+createdAt]')
              .between([id, Dexie.minKey], [id, Dexie.maxKey])
              .count(),
          ] as const,
      ),
    )
    return Object.fromEntries(pairs)
  }, [key])
}

/** How much of each kind has been kept, across every book, biggest first —
    Home's "What you have been keeping". Kinds with nothing kept are left out.

    One `.count()` per kind on the `type` index, so the portrait of a reader
    with a year of voice memos is eight integers and not one recording. */
export function useKindTally(
  kinds: readonly EntryType[],
): { kind: EntryType; count: number }[] | undefined {
  const key = kinds.join(',')

  return useLiveQuery(async () => {
    const counts = await Promise.all(
      kinds.map(async (kind) => ({
        kind,
        count: await db.entries.where('type').equals(kind).count(),
      })),
    )
    return counts.filter(({ count }) => count > 0).sort((a, b) => b.count - a.count)
  }, [key])
}

/** Every word the reader has caught, newest first — the drawer's word tile.

    Materialising these is safe where it would not be for the whole table: a
    vocabulary row is a name and a sense, and never carries a blob. */
export function useWords(): Entry[] | undefined {
  return useLiveQuery(
    () =>
      db.entries
        .where('type')
        .equals('vocabulary')
        .toArray()
        .then((rows) => rows.sort((a, b) => b.createdAt - a.createdAt)),
    [],
  )
}

/** The furthest page anything was kept from, per book, for the given books.

    Walks the `type` index for the text kinds ONLY. Voice and image rows can
    carry a page too, but they carry a recording or a picture with it, and
    loading every one of those to read a single number off it is the cost this
    file exists to avoid. A page kept only as a voice memo is the rare case;
    a Home that stalls on a year of recordings is not. */
const PAGED: EntryType[] = ['quote', 'vocabulary', 'note', 'character', 'place', 'thread']

export function useFurthestPages(bookIds: number[]): Record<number, number> | undefined {
  const key = bookIds.join(',')

  return useLiveQuery(async () => {
    const wanted = new Set(bookIds)
    const far: Record<number, number> = {}
    await db.entries
      .where('type')
      .anyOf(PAGED)
      .each((keep) => {
        if (!wanted.has(keep.bookId) || !keep.page) return
        far[keep.bookId] = Math.max(far[keep.bookId] ?? 0, keep.page)
      })
    return far
  }, [key])
}

/** Which kinds have been kept in each book — the flags standing out of its
    pages on the cover wall. One pass over the table; a Blob read back out of
    IndexedDB is a handle to the file, not its bytes, so a library of voice
    memos costs no more here than a library of quotes. */
export function useKindsByBook(): Record<number, Set<EntryType>> | undefined {
  return useLiveQuery(async () => {
    const kinds: Record<number, Set<EntryType>> = {}
    await db.entries.each((keep) => {
      ;(kinds[keep.bookId] ??= new Set()).add(keep.type)
    })
    return kinds
  }, [])
}
