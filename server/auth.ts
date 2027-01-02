import { createHash, timingSafeEqual } from 'node:crypto'
import {unlock} from './door.js'
import {openGuestCode} from './entry.js'
import access from './access.json' with { type: 'json' }

export type Session = { scope: string; admin: boolean }
const cookieName = '__Host-studio22'
const cookieFlags = '; Path=/; Secure; HttpOnly; SameSite=Strict'
const token = /^[A-Za-z0-9_-]{43}$/
const digest = /^[a-f0-9]{64}$/

// Provision each role independently:
// invite = randomBytes(32).toString('base64url')
// bearer = SHA256(UTF8(invite)).base64url
// access.json stores SHA256(UTF8(bearer)).hex only.
// The bearer is stateless. Replace the role's digest to revoke all its sessions.
const sha = (text: string) => createHash('sha256').update(text, 'utf8')

export function configured(): boolean {
  return typeof access?.owner === 'string' && typeof access?.guest === 'string' &&
    digest.test(access.owner) && digest.test(access.guest) && access.owner !== access.guest
}

function identify(bearer: string): Session | null {
  if (!configured() || !token.test(bearer)) return null
  const candidate = sha(bearer).digest()
  const admin = timingSafeEqual(candidate, Buffer.from(access.owner, 'hex'))
  const guest = timingSafeEqual(candidate, Buffer.from(access.guest, 'hex'))
  if (!admin && !guest) return null
  const scope = sha('22:22/gallery/v1/' + candidate.toString('hex')).digest('hex').slice(0,32)
  return {scope, admin}
}

export function readSession(request: Request): Session | null {
  const prefix = cookieName + '='
  const values = (request.headers.get('cookie') || '').split(';')
    .map(pair => pair.trim()).filter(pair => pair.startsWith(prefix))
  if (values.length !== 1) return null
  return identify(values[0].slice(prefix.length))
}

export function privateJSON(data: unknown, status = 200, cookie?: string): Response {
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  })
  if (cookie) headers.set('Set-Cookie', cookie)
  return Response.json(data, {status, headers})
}

export async function beginSession(invite: unknown): Promise<Response> {
  if (typeof invite === 'string' && invite.length <= 160) {
    const value=invite.trim()
    const legacy=token.test(value)
    let bearer=legacy?sha(value).digest('base64url'):openGuestCode(value)
    if(!bearer && /^[A-Za-z0-9]{8,19}$/.test(value)) {
      try {
        const reply=await unlock(value.toLowerCase())
        if(reply.code===429)return privateJSON({error:'Please wait one minute.'},429)
        bearer=reply.bearer||null
      } catch {return privateJSON({error:'Access temporarily unavailable.'},503)}
    }
    const session=bearer?identify(bearer):null
    if (session && (legacy || !session.admin)) return privateJSON(session, 200, cookieName + '=' + bearer + '; Max-Age=2592000' + cookieFlags)
  }
  return privateJSON({error:'That invitation is invalid.'}, 401)
}

export function endSession(): Response {
  return privateJSON({ok:true}, 200, cookieName + '=; Max-Age=0' + cookieFlags)
}

// A same-origin browser GET often omits Origin. Mutations always require it.
// Never trust a client-supplied forwarded host or a client-supplied role.
export function checkRequest(request: Request): Response | null {
  const {method, headers} = request
  if (method !== 'GET' && method !== 'POST') return privateJSON({error:'Method not allowed.'}, 405)
  const url = new URL(request.url)
  const origin = headers.get('origin')
  const site = headers.get('sec-fetch-site')
  const host = headers.get('host')
  if (headers.get('x-studio') !== '22' ||
      (host !== null && host.toLowerCase() !== url.host) ||
      ((method === 'POST' || origin !== null) && origin !== url.origin) ||
      (site !== null && site !== 'same-origin')) {
    return privateJSON({error:'Open the studio directly.'}, 403)
  }
  if (method === 'POST' && !/^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8))?$/i.test(headers.get('content-type') || '')) {
    return privateJSON({error:'Expected JSON.'}, 415)
  }
  return null
}

export function requireStudio(request: Request): Session | Response {
  const invalid = checkRequest(request)
  if (invalid) return invalid
  if (!configured()) return privateJSON({error:'Studio access is not configured.'}, 503)
  const session = readSession(request)
  if (!session || request.headers.get('x-studio-scope') !== session.scope) {
    return privateJSON({error:'Please sign in again.'}, 401)
  }
  return session
}
