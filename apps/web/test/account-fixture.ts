import type { Account } from '@weatherhub/shared'

export const accountFixture = (more: Partial<Account> = {}): Account => ({
  id: 'account-1',
  name: 'Jan Kowalski',
  email: 'jan@example.com',
  image: null,
  createdAt: '2026-12-24T12:00:00.000Z',
  ...more
})

/** An error as our API sends it. */
export const apiError = (status: number, error: string) =>
  Response.json({ statusCode: status, error, message: error }, { status })

/** The account a request to a test endpoint names in its address. */
export const askedFor = (event: { path?: string }): string | null =>
  new URLSearchParams(event.path?.split('?')[1]).get('accountId')

/** The body sent to a test endpoint: its events have no public way to read it. */
export const sentTo = (event: object): Promise<string> =>
  new Response((event as { _requestBody?: BodyInit })._requestBody).text()
