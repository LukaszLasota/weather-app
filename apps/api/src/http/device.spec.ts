import { describe, expect, it } from 'vitest'
import { deviceOf } from './device.js'

const WEBKIT = 'AppleWebKit/537.36 (KHTML, like Gecko)'
const CHROME = 'Chrome/143.0.0.0'
const IOS = 'CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'

describe('deviceOf', () => {
  it.each([
    [
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${WEBKIT} ${CHROME} Safari/537.36`,
      'Chrome, Windows'
    ],
    [
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${WEBKIT} ${CHROME} Safari/537.36 Edg/143.0.0.0`,
      'Edge, Windows'
    ],
    [
      `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} ${CHROME} Safari/537.36 OPR/125.0.0.0`,
      'Opera, macOS'
    ],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0', 'Firefox, Linux'],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15',
      'Safari, macOS'
    ],
    [`Mozilla/5.0 (iPhone; ${IOS} Version/19.1 Mobile/15E148 Safari/604.1`, 'Safari, iPhone'],
    [`Mozilla/5.0 (iPhone; ${IOS} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, 'Chrome, iPhone'],
    [`Mozilla/5.0 (iPhone; ${IOS} FxiOS/146.0 Mobile/15E148 Safari/605.1.15`, 'Firefox, iPhone'],
    [
      `Mozilla/5.0 (Linux; Android 10; K) ${WEBKIT} ${CHROME} Mobile Safari/537.36`,
      'Chrome, Android'
    ],
    [
      `Mozilla/5.0 (Linux; Android 10; K) ${WEBKIT} SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36`,
      'Samsung Internet, Android'
    ],
    [
      `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${WEBKIT} ${CHROME} Safari/537.36`,
      'Chrome, ChromeOS'
    ]
  ])('names %s', (userAgent, name) => {
    expect(deviceOf(userAgent)).toBe(name)
  })

  it('reads no more of a long header than a browser would send', () => {
    expect(deviceOf(`${'x'.repeat(480)} Firefox/146.0`)).toBe('Firefox')
    expect(deviceOf(`${'x'.repeat(512)} Firefox/146.0`)).toBeNull()
  })

  it('names the half it knows, and nothing it does not', () => {
    expect(deviceOf('Something/1.0 (Windows NT 10.0)')).toBe('Windows')
    expect(deviceOf('Firefox/146.0')).toBe('Firefox')
    for (const unknown of [undefined, '', 'curl/8.5.0', '<b>me</b>'])
      expect(deviceOf(unknown)).toBeNull()
  })
})
