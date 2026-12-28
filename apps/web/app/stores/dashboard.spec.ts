import { type DashboardTile, MAX_TILES, tileKey } from '@weatherhub/shared'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { tileFixture as tile } from '../../test/dashboard-fixture'
import { DASHBOARD_KEY, readDashboard, useDashboardStore } from './dashboard'

const stored = () => JSON.parse(localStorage.getItem(DASHBOARD_KEY) ?? 'null') as unknown
const store = (value: object) => localStorage.setItem(DASHBOARD_KEY, JSON.stringify(value))
const keys = (tiles: DashboardTile[] | null) => tiles?.map(tileKey)
const full = Array.from({ length: MAX_TILES }, (_, index) => tile('now', index + 1))

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

/** The dashboard of a guest with these tiles, in this order. */
function withTiles(...tiles: DashboardTile[]) {
  store({ owner: null, tiles, shared: null })
  return useDashboardStore()
}

describe('the tiles', () => {
  it('are not there until the first one, which is not the same as none', () => {
    const dashboard = useDashboardStore()
    expect(dashboard.tiles).toBeNull()
    expect(stored()).toBeNull()
    expect(dashboard.add(tile('now'))).toBe('added')
    expect(stored()).toEqual({ owner: null, tiles: [tile('now')], shared: null })
    dashboard.remove('now:1')
    expect(dashboard.tiles).toEqual([])
  })

  it('are added at the end, each kind once for a place, up to 12', () => {
    const dashboard = withTiles(...full.slice(1))
    expect(dashboard.add(tile('now', 2, 'wide'))).toBe('exists')
    expect(dashboard.add(tile('air', 2))).toBe('added')
    expect(keys(dashboard.tiles)?.at(-1)).toBe('air:2')
    expect(dashboard.add(tile('now', 1))).toBe('full')
    expect(dashboard.add(tile('air', 2))).toBe('exists')
    expect(dashboard.tiles).toHaveLength(MAX_TILES)
  })

  it('are changed where they are, but not into one that is there', () => {
    const dashboard = withTiles(tile('now'), tile('air'), tile('days'))
    expect(dashboard.change('air:1', tile('river', 2, 'wide'))).toBe('changed')
    expect(dashboard.tiles).toEqual([tile('now'), tile('river', 2, 'wide'), tile('days')])
    expect(dashboard.change('now:1', tile('days'))).toBe('exists')
    expect(dashboard.change('now:1', tile('now', 1, 'wide'))).toBe('changed')
    expect(dashboard.change('air:1', tile('hours'))).toBe('missing')
    expect(keys(dashboard.tiles)).toEqual(['now:1', 'river:2', 'days:1'])
  })

  it('of a place all know what one of them does', () => {
    const dashboard = withTiles(tile('now', 1, 'small', { pl: 'Miejsce 1', en: 'Place 1' }))
    dashboard.add(tile('air', 1, 'small', { en: 'Place One' }))
    dashboard.add(tile('days', 2, 'small', { pl: 'Miejsce 2' }))
    dashboard.change('now:1', tile('now', 2, 'small', { en: 'Place 2' }))
    expect(dashboard.tiles?.map(({ place }) => place.names)).toEqual([
      { pl: 'Miejsce 2', en: 'Place 2' },
      { pl: 'Miejsce 1', en: 'Place 1' },
      { pl: 'Miejsce 2', en: 'Place 2' }
    ])
  })

  it.each([
    ['later', 0, 1, ['air:1', 'now:1', 'days:1']],
    ['earlier', 2, 0, ['days:1', 'now:1', 'air:1']],
    ['past the end', 0, 9, ['air:1', 'days:1', 'now:1']],
    ['before the start', 1, -1, ['air:1', 'now:1', 'days:1']]
  ])('move %s', (_, from, to, after) => {
    const tiles = [tile('now'), tile('air'), tile('days')]
    const dashboard = withTiles(...tiles)
    dashboard.move(tileKey(tiles[from]!), to)
    expect(keys(dashboard.tiles)).toEqual(after)
    dashboard.move('river:1', 0)
    expect(keys(dashboard.tiles)).toEqual(after)
  })

  it('change their size', () => {
    const dashboard = withTiles(tile('now'), tile('air'))
    dashboard.resize('air:1', 'wide')
    dashboard.resize('river:1', 'wide')
    expect(dashboard.tiles).toEqual([tile('now'), tile('air', 1, 'wide')])
  })

  it('come back where they were after being removed', () => {
    const dashboard = withTiles(tile('now'), tile('air'), tile('days'))
    const removed = dashboard.remove('air:1')!
    expect(removed).toEqual({ tile: tile('air'), index: 1 })
    expect(dashboard.remove('air:1')).toBeNull()
    expect(dashboard.restore(removed)).toBe(true)
    expect(keys(dashboard.tiles)).toEqual(['now:1', 'air:1', 'days:1'])
    expect(dashboard.restore(removed)).toBe(false)
  })

  it('do not come back as the thirteenth, nor to a dashboard that has gone', () => {
    const dashboard = withTiles(...full)
    const removed = dashboard.remove('now:1')!
    dashboard.add(tile('air'))
    expect(dashboard.restore(removed)).toBe(false)
    expect(dashboard.tiles).toHaveLength(MAX_TILES)
    dashboard.clear()
    expect(dashboard.restore(removed)).toBe(false)
    expect(dashboard.tiles).toBeNull()
  })

  it('are read again before each change: another tab may have changed them', () => {
    const dashboard = withTiles(tile('now'), tile('air'))
    const other = (...tiles: DashboardTile[]) => store({ owner: null, tiles, shared: null })
    other(tile('now'))
    expect(dashboard.add(tile('days'))).toBe('added')
    expect(keys(dashboard.tiles)).toEqual(['now:1', 'days:1'])
    other(tile('air'), tile('now'), tile('days'))
    dashboard.move('days:1', 0)
    expect(keys(dashboard.tiles)).toEqual(['days:1', 'air:1', 'now:1'])
    other(tile('air'))
    expect(dashboard.remove('days:1')).toBeNull()
    dashboard.resize('air:1', 'wide')
    expect(dashboard.tiles).toEqual([tile('air', 1, 'wide')])
  })

  it('begin with the ready layout only where no other tab has just made one', () => {
    const dashboard = useDashboardStore()
    store({ owner: null, tiles: [tile('air')], shared: null })
    dashboard.begin([tile('now'), tile('days')])
    expect(keys(dashboard.tiles)).toEqual(['air:1'])
    dashboard.remove('air:1')
    dashboard.begin([tile('now'), tile('days')])
    expect(keys(dashboard.tiles)).toEqual(['now:1', 'days:1'])
  })

  it('learn the name and the position of their place, all at once', () => {
    const dashboard = withTiles(tile('now'), tile('now', 2), tile('air'))
    dashboard.learn(1, { names: { en: 'Place 1' } })
    dashboard.learn(1, { latitude: 51 })
    const learnt = { names: { pl: 'Miejsce 1', en: 'Place 1' }, latitude: 51, longitude: 20 }
    expect(dashboard.placeOf(1)).toMatchObject(learnt)
    expect(dashboard.tiles?.[2]?.place).toMatchObject(learnt)
    expect(dashboard.tiles?.[1]).toEqual(tile('now', 2))
    dashboard.learn(9, { latitude: 1 })
    expect(dashboard.placeOf(9)).toBeNull()
    expect(dashboard.tiles).toHaveLength(3)
  })
})

describe('whose layout it is', () => {
  const ofJan = { owner: 'jan', tiles: [tile('now')], shared: [tile('air')] }

  it("a guest's belongs to whoever signs in", () => {
    const dashboard = withTiles(tile('now'))
    dashboard.user = 'jan'
    expect(dashboard.tiles).toEqual([tile('now')])
    dashboard.claim()
    expect(stored()).toEqual({ ...ofJan, shared: null })
    // Left by a tab that knows nothing of dashboards.
    dashboard.user = null
    expect(dashboard.tiles).toBeNull()
  })

  it.each([null, 'ola'])("someone else's is not shown, and goes away (now: %s)", (user) => {
    store(ofJan)
    const dashboard = useDashboardStore()
    dashboard.user = user
    expect(dashboard.tiles).toBeNull()
    expect(dashboard.shared).toBeNull()
    expect(dashboard.placeOf(1)).toBeNull()
    dashboard.claim()
    expect(stored()).toBeNull()
  })

  it("nothing of someone else's gets into a new one", () => {
    store(ofJan)
    const dashboard = useDashboardStore()
    dashboard.user = 'ola'
    dashboard.add(tile('days'))
    expect(stored()).toEqual({ owner: 'ola', tiles: [tile('days')], shared: null })
  })

  it('their own stays, with what is common with the account', () => {
    store(ofJan)
    const dashboard = useDashboardStore()
    dashboard.user = 'jan'
    dashboard.claim()
    dashboard.add(tile('days'))
    expect(stored()).toEqual({ ...ofJan, tiles: [tile('now'), tile('days')] })
  })

  it('writes nothing for someone without a dashboard', () => {
    const dashboard = useDashboardStore()
    dashboard.user = 'jan'
    dashboard.claim()
    dashboard.setShared(null)
    dashboard.learn(1, { latitude: 1 })
    expect(localStorage.getItem(DASHBOARD_KEY)).toBeNull()
  })
})

describe('readDashboard', () => {
  it('skips bad tiles and repeats, and keeps the rest, up to 12', () => {
    const bad = [
      { ...tile('now'), kind: 'radar' },
      { ...tile('now'), size: 'huge' },
      { ...tile('now'), place: { ...tile('now').place, id: null } },
      { kind: 'now', size: 'small' },
      null,
      'now'
    ]
    const more = { ...tile('air'), note: 'x' }
    expect(readDashboard([...bad, more, tile('air', 1, 'wide'), tile('now')])).toEqual([
      tile('air'),
      tile('now')
    ])
    expect(readDashboard([...full, tile('air')])).toEqual(full)
  })

  it('tells no dashboard from one with no tiles', () => {
    expect(readDashboard([])).toEqual([])
    for (const value of [null, undefined, {}, '[]', 7]) expect(readDashboard(value)).toBeNull()
  })

  it.each(['{', '7', '[]', '{"owner":7,"tiles":[]}', '{"owner":null}'])(
    'takes a broken store for none: %s',
    (value) => {
      localStorage.setItem(DASHBOARD_KEY, value)
      const dashboard = useDashboardStore()
      expect(dashboard.tiles).toBeNull()
      expect(dashboard.add(tile('now'))).toBe('added')
    }
  )
})
