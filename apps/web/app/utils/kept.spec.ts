import { describe, expect, it } from 'vitest'
import { isKeptAnswer, isKeptFile, isWorthKeeping } from './kept'

describe('what the browser keeps for the time without a connection', () => {
  it.each([
    '/api/forecast',
    '/api/climate',
    '/api/climate/archive/3094802',
    '/api/air',
    '/api/rivers/nearest',
    '/api/places/3094802',
    '/api/places/nearest'
  ])('keeps what %s says of a place', (path) => {
    expect(isKeptAnswer(path)).toBe(true)
  })

  it.each([
    '/api/account',
    '/api/account/data',
    '/api/account/export',
    '/api/account/image',
    '/api/auth/get-session',
    '/api/auth/callback/google',
    '/api/warnings',
    '/api/warnings/counties',
    '/api/places/search',
    '/api/map/cities',
    '/api/air/stations',
    '/api/rivers/stations',
    '/api/climate/archive',
    '/api/health',
    '/api/forecast/',
    '/x/api/forecast'
  ])('keeps nothing of %s', (path) => {
    expect(isKeptAnswer(path)).toBe(false)
  })

  it.each([
    [true, 200, 'application/json; charset=utf-8'],
    [false, 503, 'application/json; charset=utf-8'],
    [false, 206, 'application/json'],
    [false, 200, 'text/html']
  ])('says %s for %i with %s', (worth, status, type) => {
    const answer = new Response('{}', { status, headers: { 'content-type': type } })
    expect(isWorthKeeping(answer)).toBe(worth)
  })

  it('keeps the code of the pages, not what says which build is the newest', () => {
    expect(isKeptFile('/_nuxt/abc.js')).toBe(true)
    expect(isKeptFile('/_nuxt/builds/latest.json')).toBe(false)
    expect(isKeptFile('/storybook/assets/abc.js')).toBe(false)
  })
})
