import { hashPassword } from 'better-auth/crypto'
import { describe, expect, it } from 'vitest'
import { Gate } from './gate.js'
import { passwordFlow, type PasswordFlow } from './password-flow.js'
import { isOutdated, passwordHashing } from './password-hashing.js'

const { hash, verify } = passwordHashing()
const PASSWORD = 'zażółć gęślą jaźń'

describe('passwordHashing', () => {
  it('hashes with its settings in front, and salt of its own each time', async () => {
    const [one, other] = await Promise.all([hash(PASSWORD), hash(PASSWORD)])
    expect(one).toMatch(/^scrypt:16384:8:5:[\w-]{22}:[\w-]{86}$/)
    expect(other).not.toBe(one)
    expect(isOutdated(one)).toBe(false)
    expect(await verify({ hash: one, password: PASSWORD })).toBe(true)
    expect(await verify({ hash: one, password: `${PASSWORD} ` })).toBe(false)
  })

  it('takes the same letters typed as other bytes', async () => {
    const stored = await hash(PASSWORD.normalize('NFD'))
    expect(await verify({ hash: stored, password: PASSWORD.normalize('NFC') })).toBe(true)
  })

  it('knows the hashes from before, which are outdated', async () => {
    const before = await hashPassword(PASSWORD)
    expect(isOutdated(before)).toBe(true)
    expect(await verify({ hash: before, password: PASSWORD })).toBe(true)
    expect(await verify({ hash: before, password: 'x' })).toBe(false)
  })

  it('checks with the settings a hash was made with', async () => {
    // Of "password" and "NaCl" with N=1024, r=8, p=16: RFC 7914, section 12.
    const key =
      'fdbabe1c9d3472007856e7190d01e9fe7c6ad7cbc8237830e77376634b3731622eaf30d92e22a3886ff109279d9830dac727afb94a83ee6d8360cbdfa2cc0640'
    const encoded = (value: Buffer) => value.toString('base64url')
    const stored = `scrypt:1024:8:16:${encoded(Buffer.from('NaCl'))}:${encoded(Buffer.from(key, 'hex'))}`
    expect(isOutdated(stored)).toBe(true)
    expect(await verify({ hash: stored, password: 'password' })).toBe(true)
    expect(await verify({ hash: stored, password: 'Password' })).toBe(false)
  })

  it('waits for its turn, and tells which hash was compared', async () => {
    let turns = 0
    const gate = new Gate(1, 1)
    const run = gate.run.bind(gate)
    gate.run = (task) => (turns++, run(task))
    const counted = passwordHashing(gate)
    const flow: PasswordFlow = {}
    const stored = await counted.hash(PASSWORD)
    await passwordFlow.run(flow, () => counted.verify({ hash: stored, password: PASSWORD }))
    expect(turns).toBe(2)
    expect(flow.hash).toBe(stored)
  })
})
