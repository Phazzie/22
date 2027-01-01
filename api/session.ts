import {
  beginSession, checkRequest, configured, endSession, privateJSON, readSession
} from '../server/auth.ts'

// Only a short access code or a sign-out flag belongs on this route.
async function parseBody(request: Request): Promise<Record<string, unknown> | null> {
  const max = 512
  if (!request.body || Number(request.headers.get('content-length')) > max) return null
  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', {fatal:true})
  let length = 0
  let text = ''
  try {
    while (true) {
      const {done, value} = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > max) {
        await reader.cancel()
        return null
      }
      text += decoder.decode(value, {stream:true})
    }
    const body = JSON.parse(text + decoder.decode())
    if (body && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length === 1) return body
    return null
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }
}

export default {
  async fetch(request: Request): Promise<Response> {
    const invalid = checkRequest(request)
    if (invalid) return invalid
    if (new URL(request.url).search) return privateJSON({error:'Unexpected query.'}, 400)
    const body = request.method === 'POST' ? await parseBody(request) : null
    if (body?.logout === true) return endSession()
    if (!configured()) return privateJSON({error:'Studio access is not configured.'}, 503)
    if (request.method === 'POST') {
      if (!body || !Object.hasOwn(body, 'invite')) return privateJSON({error:'Invalid request.'}, 400)
      return beginSession(body.invite)
    }
    const current = readSession(request)
    return current ? privateJSON(current) : privateJSON({error:'Please sign in.'}, 401)
  }
}
