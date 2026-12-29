import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasKey, insist, isPushState, movedAddress, ownPage, pushToShow } from './push'

const ORIGIN = 'https://weather.example'
const message = (value: unknown) => ({ json: () => value })

describe('pushToShow', () => {
  it('shows what the message says, with a page of this site to open', () => {
    const notification = {
      title: 'Powiadomienia działają',
      body: 'To próba.',
      lang: 'pl',
      navigate: `${ORIGIN}/pl/account/`
    }
    expect(pushToShow(message({ web_push: 8030, notification }), ORIGIN)).toEqual({
      title: 'Powiadomienia działają',
      options: {
        body: 'To próba.',
        lang: 'pl',
        icon: '/icons/icon-192.png',
        data: { url: `${ORIGIN}/pl/account/` }
      }
    })
  })

  it.each([
    ['nothing', null],
    ['no JSON', { json: () => JSON.parse('{') as unknown }],
    ['null', message(null)],
    ['something else', message({ hello: 1 })],
    ['no title', message({ notification: { title: '' } })]
  ])('shows something also for %s: silence costs the permission', (_, data) => {
    const { title, options } = pushToShow(data, ORIGIN)
    expect(title).toBe('WeatherHub')
    expect(options.data.url).toBe(`${ORIGIN}/`)
  })
})

describe('ownPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('works in Safari 16, which has notifications and no URL.canParse', () => {
    const Older = class extends URL {}
    Object.defineProperty(Older, 'canParse', { value: undefined })
    vi.stubGlobal('URL', Older)
    expect(ownPage(`${ORIGIN}/en/account/`, ORIGIN)).toBe(`${ORIGIN}/en/account/`)
  })

  it.each([
    [`${ORIGIN}/en/account/`, `${ORIGIN}/en/account/`],
    ['https://evil.example/pl/', `${ORIGIN}/`],
    [`${ORIGIN}.evil.example/`, `${ORIGIN}/`],
    ['javascript:alert(1)', `${ORIGIN}/`],
    ['/pl/', `${ORIGIN}/`],
    [undefined, `${ORIGIN}/`]
  ])('for %s opens %s', (address, page) => {
    expect(ownPage(address, ORIGIN)).toBe(page)
  })
})

describe('isPushState', () => {
  it('knows the answer of the API', () => {
    const state = {
      publicKey: 'BA',
      on: true,
      elsewhere: false,
      settings: { places: [1], warnings: 2, weather: [] }
    }
    expect(isPushState(state)).toBe(true)
    const none = { publicKey: null, on: false, settings: null }
    expect(isPushState({ ...state, ...none })).toBe(true)
    expect(isPushState({ ...state, settings: { places: [], warnings: null, weather: [] } })).toBe(
      true
    )
    const wrong = [
      { publicKey: 7 },
      { on: undefined },
      { elsewhere: undefined },
      { settings: undefined },
      { settings: { places: [1] } },
      { settings: { places: [1], warnings: 1 } },
      { settings: { places: ['1'], warnings: 1, weather: [] } }
    ]
    for (const other of [null, {}, ...wrong.map((one) => ({ ...state, ...one }))])
      expect(isPushState(other)).toBe(false)
  })
})

describe('hasKey', () => {
  const withKey = (applicationServerKey: ArrayBuffer | null) =>
    ({ options: { applicationServerKey, userVisibleOnly: true } }) as PushSubscription
  const bytes = new Uint8Array([251, 255, 190, 1])

  it('compares the key with its base64url', () => {
    expect(hasKey(withKey(bytes.buffer), '-_--AQ')).toBe(true)
    expect(hasKey(withKey(bytes.buffer), 'BAAA')).toBe(false)
  })

  it('takes a key the browser does not tell for ours', () => {
    expect(hasKey(withKey(null), 'BAAA')).toBe(true)
  })
})

describe('insist', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('tries again after a while, until it works', async () => {
    const attempt = vi.fn(() => Promise.resolve(attempt.mock.calls.length === 2))
    const done = insist(attempt)
    await vi.advanceTimersByTimeAsync(2_900)
    expect(attempt).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await done).toBe(true)
    expect(attempt).toHaveBeenCalledTimes(2)
  })

  it('gives up after three times', async () => {
    const attempt = vi.fn(() => Promise.resolve(false))
    const done = insist(attempt)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await done).toBe(false)
    expect(attempt).toHaveBeenCalledTimes(3)
  })
})

describe('movedAddress', () => {
  const subscription = (endpoint: string) => {
    const options = { applicationServerKey: new ArrayBuffer(1), userVisibleOnly: true }
    return { endpoint, options, toJSON: () => ({ endpoint, keys: {} }) } as PushSubscription
  }
  const [before, now] = [
    subscription('https://push.example/1'),
    subscription('https://push.example/2')
  ]
  const moved = { before: before.endpoint, target: { endpoint: now.endpoint, keys: {} } }
  const subscribe = vi.fn(() => Promise.resolve(now))
  afterEach(() => subscribe.mockClear())

  it('tells the address before and the new one', async () => {
    const event = { oldSubscription: before, newSubscription: now }
    expect(await movedAddress(event, subscribe)).toEqual(moved)
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('asks for a new one, with the same key, when the browser only took the old one', async () => {
    const event = { oldSubscription: before, newSubscription: null }
    expect(await movedAddress(event, subscribe)).toEqual(moved)
    expect(subscribe).toHaveBeenCalledExactlyOnceWith(before.options)
  })

  it('has nothing to tell without the old one, or when nothing has changed', async () => {
    expect(await movedAddress({ newSubscription: now }, subscribe)).toBeNull()
    expect(await movedAddress({}, subscribe)).toBeNull()
    const same = { oldSubscription: before, newSubscription: subscription(before.endpoint) }
    expect(await movedAddress(same, subscribe)).toBeNull()
    expect(subscribe).not.toHaveBeenCalled()
  })
})
