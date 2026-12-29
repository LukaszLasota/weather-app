import { afterEach, describe, expect, it, vi } from 'vitest'
import { hasKey, isPushState, ownPage, pushToShow } from './push'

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
