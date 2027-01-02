import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { ProviderError, renderPortrait, reserveCents, validateInputs } from '../lib/provider.ts'

// Solid gray baseline JPEG. A zero-valued DC code and EOB bit per 8x8 block
// keep the fixture compact and independent of a native image library.
const jpeg = 'data:image/jpeg;base64,'
const url = bytes => jpeg + bytes.toString('base64')
const header = 'ffd8ffe000104a46494600010100000100010000ffdb004300' +
  '030202020202030202020303030304060404040404080606050609080a0a090809090a0c0f0c0a0b0e0b09090d110d0e0f101011100a0c12131210130f101010'
const dc = 'ffc400140001' + '00'.repeat(16)
const ac = 'ffc400141001' + '00'.repeat(16)
function gray(width, height) {
  const size = Buffer.alloc(4)
  size.writeUInt16BE(height, 0)
  size.writeUInt16BE(width, 2)
  const pixels = Math.ceil(Math.ceil(width / 8) * Math.ceil(height / 8) / 4)
  return Buffer.from(header + 'ffc0000b08' + size.toString('hex') + '01011100' + dc + ac +
    'ffda0008010100003f00' + '00'.repeat(pixels) + 'ffd9', 'hex')
}
// Real 1024×640 progressive JPEG with six scans, also solid gray.
const progAC = 'ffc400141001' + '00'.repeat(15) + 'd0'
const progressive = url(Buffer.from(header + 'ffc2000b080280040001011100' + dc +
  'ffda0008010100000001' + '00'.repeat(1280) + progAC +
  'ffda00080101000105022003' + progAC + 'ffda0008010100063f022003' + progAC +
  'ffda0008010100013f212003ffda0008010100000010' + '00'.repeat(1280) + progAC +
  'ffda0008010100013f102003ffd9', 'hex'))
const raw = gray(768, 1024)
const reference = url(raw)
const portrait = gray(1024, 1024).toString('base64')
// Synthetic 64×64 solid-color WebP. Tests need no production keys or unsealed art.
const scene = Buffer.from('UklGRkYAAABXRUJQVlA4IDoAAACQAwCdASpAAEAAPpFIoEwlpCMiIggAsBIJaQAAGHupqAK8QtyAAP7xTa/VpNIvP960XTPdeIYQAAAA', 'base64')
const key = 'unused-mock-key'
const prompt = 'Place the adult guest from the reference photos into the final image.'
const render = () => renderPortrait(key, [reference], prompt, scene)
const usage = { input_tokens: 2400, input_tokens_details: { image_tokens: 2100, text_tokens: 300 }, output_tokens: 1000 }
const ok = usage => Response.json({ data: [{ b64_json: portrait }], usage })

test('accepts one or two original photos, including portrait, landscape and progressive JPEG', () => {
  assert.equal(validateInputs([reference]), true)
  assert.equal(validateInputs([progressive, reference]), true)
  assert.equal(validateInputs([url(gray(1024, 512)), jpeg + portrait]), true)
})

test('rejects bad counts, dimensions, mislabeled content, truncated files and malformed base64', () => {
  for (const photos of [
    null, reference, [], Array(1), [undefined], [reference, null], [reference, reference, reference],
    [url(gray(1025, 32))], [url(gray(32, 1025))], [url(gray(0, 512))],
    [url(scene)], [reference.replace('jpeg', 'png')], [reference + ' '], [reference + '='],
    [url(raw.subarray(0, -1))], [url(Buffer.concat([raw, raw]))], [jpeg + '////'],
    [url(Buffer.from('ffd8ffc0000b080001000101011100ffda0008010100003f0000ffd9', 'hex'))]
  ]) assert.equal(validateInputs(photos), false)
})

test('rejects EXIF, IPTC, user comments and arbitrary APP markers even after a scan', () => {
  for (const marker of [0xe1, 0xed, 0xfe, 0xe3]) {
    const segment = Buffer.from([0xff, marker, 0, 5, 0x47, 0x50, 0x53])
    for (const off of [2, raw.length - 2]) {
      const tagged = Buffer.concat([raw.subarray(0, off), segment, raw.subarray(off)])
      assert.equal(validateInputs([reference, url(tagged)]), false)
    }
  }
})

test('caps combined reference bytes even if each fits individually', () => {
  const big = url(Buffer.concat([raw.subarray(0, -2), Buffer.alloc(1_550_000), raw.subarray(-2)]))
  assert.equal(validateInputs([big]), true)
  assert.equal(validateInputs([big, big]), false)
})

test('rejects unusable local data before dispatch or charging', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected network request') })
  for (const args of [
    [' ', [reference], prompt, scene], [key, [], prompt, scene], [key, [reference], '', scene],
    [key, [reference], 'é'.repeat(1537), scene], [key, [reference], prompt, raw],
    [key, [reference], prompt, scene.subarray(0, -1)], [key, [reference], prompt, null]
  ]) await assert.rejects(renderPortrait(...args), {name: 'ProviderError', uncertain: false})
  assert.equal(fetch.mock.callCount(), 0)
})

test('posts unchanged original(s) first and the actual scene last in one JSON edit request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => ok(usage))
  for (const photos of [Object.freeze([reference]), Object.freeze([reference, progressive])]) {
    const result = await renderPortrait(key, photos, prompt, new Uint8Array(scene))
    const [endpoint, options] = fetch.mock.calls.at(-1).arguments
    assert.equal(endpoint, 'https://api.openai.com/v1/images/edits')
    assert.equal(options.method, 'POST')
    assert.equal(options.redirect, 'error')
    assert.ok(options.signal instanceof AbortSignal)
    assert.equal(options.headers.Authorization, 'Bearer ' + key)
    assert.equal(options.headers['Content-Type'], 'application/json')
    assert.deepEqual(JSON.parse(options.body), {
      images: [...photos, 'data:image/webp;base64,' + scene.toString('base64')].map(image_url => ({image_url})),
      prompt, n: 1, size: '1024x1024', model: 'gpt-image-2.6-sunburst', quality: 'medium',
      output_format: 'jpeg', output_compression: 94, store: false
    })
    assert.deepEqual(result, {data: jpeg + portrait, costCents: 5})
  }
  assert.equal(fetch.mock.callCount(), 2)
})

test('checks every bundled plate and never submits sealed bytes to the image provider', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected network request') })
  const plates = new URL('../plates/', import.meta.url)
  const names = readdirSync(plates).filter(name => name.endsWith('.bin')).sort()
  // Git keeps the encrypted legacy 30.bin. The active Friends scene is served by the vault.
  const files = Array.from({length:70},(_,i)=>i).flatMap(i=>[34,35,69].includes(i)?[]:i<36?[i+'.bin']:[i+'.bin','thumb-'+i+'.bin'])
  assert.deepEqual(names,files.sort())
  for (const name of names) {
    const bytes = readFileSync(new URL(name, plates))
    assert.ok(bytes.length > 28, name)
    assert.notEqual(bytes.toString('latin1', 0, 4), 'RIFF', name)
    await assert.rejects(renderPortrait(key, [reference], prompt, bytes),
      {name: 'ProviderError', uncertain: false}, name)
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('rounds charges up and holds the 40 cent reserve on missing or inconsistent usage', async t => {
  assert.equal(reserveCents, 40)
  let reported
  t.mock.method(globalThis, 'fetch', async () => ok(reported))
  for (const [u, expected] of [
    [usage, 5], [{...usage, output_tokens: 1100}, 6], [{...usage, output_tokens: 15000}, 47],
    [undefined, 40], [null, 40], [{}, 40], [{...usage, input_tokens: 900}, 40],
    [{...usage, output_tokens: -1}, 40], [{...usage, output_tokens: 0}, 40],
    [{...usage, output_tokens: Number.MAX_SAFE_INTEGER}, 40], [{...usage, output_tokens: '12'}, 40]
  ]) {
    reported = u
    assert.equal((await render()).costCents, expected)
  }
})

test('distinguishes confirmed rejections from uncertain failures without exposing provider diagnostics or retrying', async t => {
  let status
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(key, {status}))
  const statuses = [400, 401, 403, 404, 413, 415, 422, 429, 408, 500, 502, 503]
  for (status of statuses) {
    await assert.rejects(render(), err => {
      assert.ok(err instanceof ProviderError)
      assert.equal(err.uncertain, status === 408 || status >= 500)
      assert.ok(!err.message.includes(key))
      return true
    })
  }
  assert.equal(fetch.mock.callCount(), statuses.length)
})

test('retains a single spending hold for network failures, bad JSON, and incomplete or oversized photos', async t => {
  const failures = [
    () => {throw new Error(key)}, () => {throw new DOMException(key, 'AbortError')},
    () => new Response('invalid json'), () => Response.json(null),
    ...[null, [], [{}], [{b64_json: portrait}, {b64_json: portrait}], [{b64_json: raw.toString('base64')}],
      [{b64_json: 'bad'}], [{b64_json: gray(512,512).toString('base64')}],
      [{b64_json: Buffer.concat([gray(1024,1024).subarray(0,-2), Buffer.alloc(3_400_000), raw.subarray(-2)]).toString('base64')}]
    ].map(data => () => Response.json({data, usage}))
  ]
  let fail
  const fetch = t.mock.method(globalThis, 'fetch', async () => fail())
  for (fail of failures) {
    await assert.rejects(render(), err => {
      assert.ok(err instanceof ProviderError && err.uncertain)
      assert.doesNotMatch(err.message, /unused-mock-key|base64|data:image/)
      return true
    })
  }
  assert.equal(fetch.mock.callCount(), failures.length)
})
