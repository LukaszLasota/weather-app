import { afterEach, expect, it, vi } from 'vitest'
import { fetchAvatar } from './fetch-avatar.js'

afterEach(() => vi.unstubAllGlobals())

const download = (start: Buffer) => {
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(new Uint8Array(start))))
  return fetchAvatar('github', 'https://avatars.githubusercontent.com/u/7')
}

it.each([
  ['image/jpeg', Buffer.from('ffd8ffe0', 'hex')],
  ['image/png', Buffer.from('89504e470d0a1a0a', 'hex')],
  ['image/gif', Buffer.from('GIF89a')],
  ['image/webp', Buffer.from('RIFF\x01\x02\x03\x04WEBP')]
])('knows an %s by its first bytes', async (type, start) => {
  expect(await download(start)).toEqual({ type, content: start })
})

it.each(['', '<svg xmlns="http://www.w3.org/2000/svg">', 'RIFF\x01\x02\x03\x04WAVE'])(
  'refuses anything else: %j',
  async (text) => {
    await expect(download(Buffer.from(text))).rejects.toThrow('no image')
  }
)
