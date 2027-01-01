export type Session = { scope: string; admin: boolean }
export type Offer = Event & { prompt(): Promise<unknown> }

declare global {
  interface Window {
    studioInvite?: string
    studioOffer?: Offer
    studioInstalled?: boolean
  }
}

export async function session(body?: {invite: string} | {logout: true}): Promise<Session | null> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 18000)
  try {
    const res = await fetch('/api/session', {
      method: body ? 'POST' : 'GET',
      credentials: 'same-origin',
      headers: {'Content-Type':'application/json', 'x-studio':'22'},
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
      body: body && JSON.stringify(body)
    })
    if (res.status === 401) return null
    if (res.status === 429) throw Error('Too many attempts. Wait a few minutes and try again.')
    if (res.status === 503) throw Error('The private studio is not configured yet. Contact the owner.')
    if (!res.ok) throw Error('The studio is unavailable. Please try again shortly.')
    if (body && 'logout' in body) return null
    const value = await res.json()
    if (typeof value?.scope !== 'string' || !value.scope.trim() || typeof value.admin !== 'boolean') {
      throw Error('The studio could not verify your session. Please try again.')
    }
    return { scope: value.scope, admin: value.admin }
  } catch (error) {
    if (error instanceof TypeError || error instanceof DOMException || error instanceof SyntaxError) {
      throw Error('Couldn’t reach the studio. Check your connection and try again.')
    }
    throw error
  } finally {
    window.clearTimeout(timer)
  }
}
