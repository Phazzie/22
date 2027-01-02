import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'
import { registerHooks } from 'node:module'
import {guestFixture} from './guest-fixture.mjs'

// Exercise the production route with fresh secrets. Never read real invitations.
const hash = (input, encoding) => createHash('sha256').update(input, 'utf8').digest(encoding)
const invitation = () => randomBytes(32).toString('base64url')
const owner = invitation(), guest = invitation()
const bearer = code => hash(code, 'base64url')
const digests = {owner:hash(bearer(owner), 'hex'), guest:hash(bearer(guest), 'hex')}
const target = new URL('../.server-build/server/access.json', import.meta.url).href
const alias=guestFixture(guest)
const entryTarget=new URL('../.server-build/server/entry.json',import.meta.url).href
const hook = registerHooks({
  load(url, context, next) {
    if(url===entryTarget) return {format:'json',shortCircuit:true,source:JSON.stringify(alias.envelope)}
    if (url === target) return {format:'json', shortCircuit:true, source:JSON.stringify(digests)}
    return next(url, context)
  }
})
const {default: session} = await import('../.server-build/api/session.js')
const {requireStudio, readSession} = await import('../.server-build/server/auth.js')
hook.deregister()

const origin = 'https://private.example'
function request(path, body, extra = {}, method = body === undefined ? 'GET' : 'POST') {
  const headers = new Headers({'x-studio':'22', 'content-type':'application/json'})
  if (method === 'POST') headers.set('origin', origin)
  for (const [name, value] of Object.entries(extra)) {
    if (value === null) headers.delete(name)
    else headers.set(name, value)
  }
  return new Request(origin + path, {method, headers, body:typeof body === 'string' ? body : JSON.stringify(body)})
}
const auth = (body, extra, method) => session.fetch(request('/api/session', body, extra, method))
const login = async code => {
  const result = await auth({invite:code})
  assert.equal(result.status, 200)
  const cookie = result.headers.get('set-cookie')
  const data = await result.json()
  return {cookie:cookie.split(';')[0], data}
}

test('invitation exchanges for a derived host-only credential, returning only the role and stable scope', async () => {
  for (const code of [owner, guest]) {
    const response = await auth({invite:code}, {'content-type':'application/json; charset=UTF-8'})
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control'), /no-store/)
    assert.match(response.headers.get('content-type'), /application\/json/)
    const cookie = response.headers.get('set-cookie')
    assert.equal(cookie.split(';')[0], '__Host-studio22=' + bearer(code))
    assert.doesNotMatch(cookie, /Domain=/i)
    for (const flag of ['Path=/','Secure','HttpOnly','SameSite=Strict','Max-Age=2592000']) assert.ok(cookie.split('; ').includes(flag))
    assert.ok(!cookie.includes(code))
    const data = await response.json()
    assert.deepEqual(Object.keys(data).sort(), ['admin','scope'])
    assert.match(data.scope, /^[a-f0-9]{32}$/)
    assert.equal(data.admin, code === owner)
    const restored = await auth(undefined, {cookie:'other=abc; ' + cookie.split(';')[0]})
    assert.equal(restored.status, 200)
    assert.equal(restored.headers.get('set-cookie'), null)
    assert.deepEqual(await restored.json(), data)
    assert.deepEqual((await login(code)).data, data)
  }
})

test('new access code preserves guest scope and gallery key, accepts paste and formatting, and cannot grant owner access', async () => {
  const old=await login(guest)
  for(const code of [alias.formatted, alias.code, '  '+alias.formatted.toLowerCase()+'  ']) {
    assert.deepEqual(await login(code),old)
  }
  assert.notEqual(old.data.scope,(await login(owner)).data.scope)
  const wrong=(alias.code[0]==='A'?'B':'A')+alias.code.slice(1)
  for(const code of [wrong,'2222','wrong-code',alias.code+'Z']) {
    const res=await auth({invite:code})
    assert.equal(res.status,401)
    assert.equal(res.headers.get('set-cookie'),null)
  }
})

test('wrong credentials and duplicated cookies fail closed', async () => {
  const valid = (await login(owner)).cookie
  for (const value of ['', invitation(), null, owner + 'x', bearer(owner), digests.owner, [guest]]) {
    const res = await auth({invite:value})
    assert.equal(res.status, 401)
    assert.equal(res.headers.get('set-cookie'), null)
    assert.match(res.headers.get('cache-control'), /no-store/)
  }
  for (const cookie of ['', valid + '; ' + valid, '__Host-studio22=' + owner,
    '__Host-studio22=' + digests.owner, 'other=' + bearer(owner)]) {
    assert.equal((await auth(undefined, {cookie})).status, 401)
  }
})

test('studio requests require the correct scope for the authenticated role', async () => {
  const a = await login(owner), b = await login(guest)
  assert.notEqual(a.data.scope, b.data.scope)
  for (const body of [undefined, {action:'generate'}]) {
    const valid = request('/api/studio', body, {cookie:b.cookie, 'x-studio-scope':b.data.scope})
    assert.deepEqual(requireStudio(valid), b.data)
    assert.deepEqual(readSession(valid), b.data)
    for (const extra of [{}, {cookie:b.cookie}, {cookie:b.cookie,'x-studio-scope':a.data.scope}, {'x-studio-scope':b.data.scope}]) {
      assert.equal(requireStudio(request('/api/studio', body, extra)).status, 401)
    }
  }
})

test('foreign origins, missing CSRF markers, and wrong content types fail for both APIs', async () => {
  const {cookie, data} = await login(owner)
  for (const [extra, status] of [
    [{origin:'https://another.example'},403], [{origin:'null'},403], [{origin:null},403],
    [{'sec-fetch-site':'same-site'},403], [{host:'another.example'},403],
    [{'x-studio':null},403], [{'x-studio':'other'},403], [{'content-type':'text/plain'},415],
    [{'content-type':null},415], [{'content-type':'application/jsonx'},415]
  ]) {
    const headers = {...extra, cookie, 'x-studio-scope':data.scope}
    assert.equal((await auth({logout:true}, headers)).status,status)
    assert.equal(requireStudio(request('/api/studio', {action:'controls'}, headers)).status,status)
  }
  assert.equal((await auth(undefined, {cookie, origin:'https://another.example'})).status,403)
  assert.equal((await auth(undefined, {}, 'DELETE')).status,405)
  assert.equal(requireStudio(request('/api/studio', undefined, {}, 'OPTIONS')).status,405)
})

test('malformed, oversized and ambiguous requests never start a session', async () => {
  for (const input of ['{', '[]', {}, 'null', ' '.repeat(600)+JSON.stringify({invite:owner}),
    {invite:guest, admin:true}, {invite:guest, logout:true}, {logout:1}]) {
    const res = await auth(input)
    assert.equal(res.status, 400)
    assert.equal(res.headers.get('set-cookie'), null)
  }
  assert.equal((await session.fetch(request('/api/session?invite=unused'))).status,400)
})

test('explicit logout expires the host-only cookie even after a session ends', async () => {
  const {cookie} = await login(guest)
  for (const extra of [{cookie}, {}]) {
    const res = await auth({logout:true}, extra)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('set-cookie'), /^__Host-studio22=; Max-Age=0; Path=\/; Secure; HttpOnly; SameSite=Strict$/)
    assert.deepEqual(await res.json(), {ok:true})
  }
  assert.equal((await auth()).status, 401)
})
