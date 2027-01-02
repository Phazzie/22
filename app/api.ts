export type Job = {
  id: string
  scene: number
  minute: number
  state: string
  created: number
  cost: number
  reason?: string
}
export type Account = {
  admin: boolean
  holds?: Pick<Job, 'id' | 'cost' | 'created'>[]
  connected: boolean
  paused: boolean
  available: number
  price: number
  limit: number
  jobs: Job[]
  completedFriends: number[]
}
type ImageResponse = { id: string, data?: string, state?: string }

export class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

async function call<T>(scope: string, path: string, body?: object, timeout = 20_000): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const response = await fetch('/api/studio' + path, {
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      method: body ? 'POST' : 'GET',
      headers: {'Content-Type': 'application/json', 'x-studio': '22', 'x-studio-scope': scope},
      body: body && JSON.stringify(body),
      signal: controller.signal
    })
    if (response.status === 401) {
      window.dispatchEvent(new Event('studio-expired'))
      throw new RequestError('Please sign in again.', 401)
    }
    if (response.status === 204) return undefined as T
    const payload = await response.json().catch(() => null)
    if (!response.ok || !payload || payload.error) {
      throw new RequestError(payload?.error || 'Can’t reach the studio. Check Saved before trying again.', response.status)
    }
    return payload
  } catch (error) {
    if (error instanceof RequestError) throw error
    throw new RequestError('Connection interrupted. Check Saved before trying again.', 0)
  } finally {
    clearTimeout(timer)
  }
}

export const studioApi = (scope: string) => ({
  status: async () => {
    const account = await call<Account>(scope, '')
    if (!Array.isArray(account.jobs) || ![account.available, account.price, account.limit].every(Number.isSafeInteger)) {
      throw new Error('Can’t verify the studio budget. Try again shortly.')
    }
    // During a rolling deploy an older endpoint may still only send jobs.
    if (!Array.isArray(account.completedFriends)) {
      account.completedFriends = account.jobs.filter(j=>j.state==='done').map(j=>j.scene)
    }
    return account
  },
  generate: (id: string, scene: number, minute: number, photos: string[], candid: boolean) =>
    call<ImageResponse>(scope, '', {action:'generate', confirmed:true, scene, minute, photos, id, candid}, 200_000),
  retrieve: (id: string) => call<ImageResponse>(scope, '?id=' + encodeURIComponent(id)),
  update: (data: {action: 'remove' | 'resolve', id: string} | {action:'controls', paused: boolean, limit: number}) =>
    call<unknown>(scope, '', data)
})
