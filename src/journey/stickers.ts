import type { EntryType } from '../data/db'

/* The kinds as a sheet of die-cut 3D stickers (2026-11-23), in the keep
   sheet's tab order. A sticker is a kind and nothing else: it never stands in
   for an icon anywhere a control needs one. */

export const STICKER_ORDER: readonly EntryType[] = [
  'note',
  'quote',
  'vocabulary',
  'character',
  'place',
  'voice',
  'image',
  'thread',
]

const FILE: Record<EntryType, string> = {
  note: 'memo',
  quote: 'speech_balloon',
  vocabulary: 'input_latin_letters',
  character: 'performing_arts',
  place: 'round_pushpin',
  voice: 'studio_microphone',
  image: 'camera',
  thread: 'thread',
}

export const sticker = (kind: EntryType) => `/stickers/${FILE[kind]}.png`
