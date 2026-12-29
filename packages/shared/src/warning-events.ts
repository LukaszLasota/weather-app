// No schemas here: the web app takes this function as a value.

/**
 * IMGW's names of what it warns about, from its tables of criteria, to
 * names of ours, which the English pages (`warnings.event.*`) and notifications
 * translate. In Polish IMGW's own name is shown; so is one that is not here.
 */
const EVENTS = {
  'silny wiatr': 'wind',
  burze: 'storms',
  'burze z gradem': 'hail',
  'silny deszcz z burzami': 'stormRain',
  'intensywne opady deszczu': 'rain',
  'intensywne opady śniegu': 'heavySnow',
  'opady śniegu': 'snow',
  'zawieje/zamiecie śnieżne': 'blowingSnow',
  'opady marznące': 'freezingRain',
  oblodzenie: 'ice',
  'gęsta mgła': 'fog',
  'silna mgła': 'fog',
  'mgła intensywnie osadzająca szadź': 'rimeFog',
  'gęsta mgła osadzająca szadź': 'rimeFog',
  upał: 'heat',
  'silny mróz': 'severeCold',
  przymrozki: 'frost',
  roztopy: 'thaw',
  'gwałtowne wzrosty stanów wody': 'rise',
  'wezbranie z przekroczeniem stanów ostrzegawczych': 'overWarning',
  'wezbranie z przekroczeniem stanów alarmowych': 'overAlarm',
  'susza hydrologiczna': 'drought'
} as const

export type WarningEvent = (typeof EVENTS)[keyof typeof EVENTS]

/** Our name of an event, or null for one we do not know. */
export function warningEvent(name: string): WarningEvent | null {
  const key = name
    .trim()
    .toLocaleLowerCase('pl')
    .replace(/\s+/g, ' ')
    // At most one space is left on each side: `\s*` would be slow on many.
    .replace(/ ?\/ ?/g, '/')
  // hasOwnProperty, not Object.hasOwn: the latter is missing before Safari 15.4.
  const known = Object.prototype.hasOwnProperty.call(EVENTS, key)
  return known ? EVENTS[key as keyof typeof EVENTS] : null
}
