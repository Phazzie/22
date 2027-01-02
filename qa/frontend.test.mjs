// Run with Node 24, Playwright and local Chromium. No test server binds externally.
// Test fixtures exist only in this process. No production credentials or photos.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { randomBytes, createHash } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { build } from 'vite'
import {guestFixture} from './guest-fixture.mjs'
import {browseOrder, friendsScenes, friendsTitle, reactionScenes, scenes as catalog} from '../lib/scenes.ts'

let chromium
try { chromium = createRequire(import.meta.url)('playwright').chromium } catch {}
const executablePath = process.env.CHROMIUM_PATH ||
  (existsSync('/usr/lib/chromium/chromium') ? '/usr/bin/chromium' : chromium?.executablePath())
const skip = !chromium || !executablePath || !existsSync(executablePath) ? 'Requires Playwright and Chromium' : false
if(skip && process.env.REQUIRE_FRONTEND==='1') throw new Error(skip)
const key = () => randomBytes(32).toString('base64url')
const hash = (s, enc) => createHash('sha256').update(s).digest(enc)
const digest = code => hash(hash(code,'base64url'),'hex')

// Node caches the imported authentication modules. Keep their synthetic
// credentials stable within this process, with fresh state and browser per test.
const guest = key(), owner = key(), alias = guestFixture(guest)
async function runLocal(t, guestProgress = []) {
  const fixture = {guest:digest(guest), owner:digest(owner)}
  const entry=new URL('../.server-build/server/entry.json',import.meta.url).href
  const access = new URL('../.server-build/server/access.json', import.meta.url).href
  const hooks = registerHooks({
    load(url, context, next) {
      if(url===entry) return {format:'json',shortCircuit:true,source:JSON.stringify(alias.envelope)}
      if (url === access) return {format:'json', shortCircuit:true, source:JSON.stringify(fixture)}
      return next(url, context)
    }
  })
  const {default:session} = await import('../.server-build/api/session.js')
  const {requireStudio, readSession, privateJSON} = await import('../.server-build/server/auth.js')
  hooks.deregister()
  const app = await build({logLevel:'error',build:{write:false,copyPublicDir:false}})
  const files = new Map(app.output.map(file => ['/'+file.fileName, file.code || file.source]))
  const mime = {html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml',
    webp:'image/webp',woff2:'font/woff2',webmanifest:'application/manifest+json'}
  for (const file of ['sw.js','boot.js','favicon.svg','icon-192.png','icon-512.png','apple-touch-icon.png','clock.woff2','manifest.webmanifest','entrance-v1.webp']) {
    files.set('/'+file,readFileSync(new URL('../public/'+file,import.meta.url)))
  }
  const state = {guest,owner,alias:alias.formatted, connected:true, available:200, paused:false, expire:false, calls:[], jobs:[], mode:'done'}
  const progress = {guest:new Set(guestProgress), owner:new Set()}
  const errors = []
  async function handle(req) {
    const url = new URL(req.url)
    const path = url.pathname === '/' ? '/index.html' : url.pathname
    if (files.has(path)) return new Response(files.get(path), {headers:{'Content-Type':mime[path.split('.').pop()]}})
    if (path === '/api/cover' && /^[012]$/.test(url.searchParams.get('frame'))) return new Response(files.get('/entrance-v1.webp'),{headers:{'Content-Type':'image/webp'}})
    if (path === '/api/session') return session.fetch(req)
    if (path.startsWith('/sets/')||path==='/api/scene') {
      if (!readSession(req)) return privateJSON({},401)
      return new Response(state.scene, {headers:{'Content-Type':'image/webp','Cache-Control':'private, no-store'}})
    }
    if (path !== '/api/studio') return new Response('', {status:404})
    const profile = requireStudio(req)
    if (profile instanceof Response) return profile
    if (state.expire) return privateJSON({},401)
    const jobs = state.jobs.filter(j=>j.scope===profile.scope)
    const completed = profile.admin ? progress.owner : progress.guest
    for (const job of jobs) {
      if (job.state==='done' && friendsScenes.includes(job.scene)) completed.add(job.scene)
    }
    if (req.method === 'GET') {
      if (url.searchParams.has('id')) {
        if (state.failOneRetrieval) {
          state.failOneRetrieval=false
          return privateJSON({error:'Temporary portrait download failure.'},503)
        }
        const item = jobs.find(j=>j.id === url.searchParams.get('id') && j.state==='done')
        return item ? privateJSON({id:item.id,data:state.result}) : privateJSON({},404)
      }
      return privateJSON({jobs,completedFriends:[...completed],admin:profile.admin,connected:state.connected,paused:state.paused,
        price:40,limit:200,available:state.available})
    }
    const body = await req.json()
    if (body.action === 'remove') {
      state.jobs = state.jobs.filter(j=>j.id!==body.id || j.scope!==profile.scope)
      return privateJSON({ok:true})
    }
    if (body.action==='controls' && profile.admin) {
      state.paused=body.paused
      return privateJSON({ok:true})
    }
    if (body.action!=='generate') return privateJSON({},400)
    const prior=jobs.find(j=>j.id===body.id)
    if (prior) {
      t.diagnostic('Duplicate delivery with original UUID, reservation refused.')
      return privateJSON({error:'Duplicate reservation.'},409)
    }
    state.calls.push(body)
    const job = {id:body.id, scene:body.scene, minute:body.minute, cost:40, created:Date.now(),
      scope:profile.scope, state:state.mode === 'dropped' ? 'pending' : state.mode === 'accepted' ? 'done' : state.mode}
    state.jobs.push(job)
    if (state.mode==='failed') return privateJSON({error:'Photo service declined.'},422)
    if (state.mode==='dropped') return null
    return state.mode==='done' ? privateJSON({id:job.id,data:state.result}) : privateJSON({id:job.id,state:'pending'},202)
  }
  const server = createServer(async (req,res)=>{
    try {
      const chunks=[]
      for await(const data of req) chunks.push(data)
      const request = new Request(state.base+req.url, {method:req.method,headers:req.headers,
        body:chunks.length ? Buffer.concat(chunks) : undefined})
      const reply = await handle(request)
      if (!reply) return res.destroy()
      res.writeHead(reply.status, Object.fromEntries(reply.headers))
      res.end(Buffer.from(await reply.arrayBuffer()))
    } catch (error) { errors.push(error); res.destroy() }
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  state.base = 'http://127.0.0.1:'+server.address().port
  const browser = await chromium.launch({executablePath, headless:true, args:['--disable-background-networking','--disable-component-update']})
  t.after(()=>browser.close())
  const context = await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:320,height:568},
    reducedMotion:'reduce',deviceScaleFactor:1})
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  page.on('pageerror',e=>errors.push(e))
  page.on('request',r=>{if(!r.url().startsWith(state.base+'/') && !/^(data|blob):/.test(r.url())) errors.push('Unexpected URL')})
  const data = await page.evaluate(() => {
    const make=(w,h,color,type='image/jpeg')=>{
      const canvas=document.createElement('canvas')
      canvas.width=w; canvas.height=h
      const ctx=canvas.getContext('2d')
      ctx.fillStyle=color;ctx.fillRect(0,0,w,h)
      ctx.fillStyle='#ffc175';ctx.fillRect(w/4,h/4,w/2,h/2)
      return canvas.toDataURL(type)
    }
    return {first:make(1100,2200,'#953454'),second:make(420,310,'#125548'),
      scene:make(800,800,'#145099','image/webp'), result:make(1024,1024,'#5d2c91')}
  })
  const bytes = s=>Buffer.from(s.split(',')[1],'base64')
  state.result=data.result
  state.scene=bytes(data.scene)
  const upload=async (locator,second=false)=>{
    const waiting=page.waitForEvent('filechooser')
    await locator.click()
    const chooser=await waiting
    await chooser.setFiles({name:'test.jpg',mimeType:'image/jpeg',buffer:bytes(second?data.second:data.first)})
    return chooser.element().getAttribute('capture')
  }
  return {state,context,page,errors,upload}
}

test('private Android workflow in Chromium with synthetic camera, scene and studio replies', {skip,timeout:120000}, async t=>{
  const {state,context,page,errors,upload}=await runLocal(t, friendsScenes)
  // Exercise Android native capture fallback when inline media is unavailable.
  await page.addInitScript(()=>Object.defineProperty(navigator,'mediaDevices',{value:undefined,configurable:true}))
  const btn=(name,root=page)=>root.getByRole('button',{name,exact:true})
  const dialog=page.getByRole('dialog')
  const tap=name=>btn(name).click()
  const close=()=>tap('Close')
  const fit=async label=>{
    const overflow=await page.evaluate(()=>{
      const el=document.querySelector('dialog[open]')||document.documentElement
      return el.scrollWidth-el.clientWidth
    })
    assert.ok(overflow<=1,label+' horizontal overflow '+overflow)
  }
  const shot=async name=>{if(process.env.FRONTEND_PROOF==='1')await page.screenshot({path:'qa/frontend-'+name+'.png'})}
  await page.goto(state.base+'/')
  const field=page.getByLabel('Access code',{exact:true})
  await field.waitFor()
  await page.waitForFunction(()=>!document.querySelector('#entry-code').disabled)
  await page.waitForFunction(()=>document.querySelector('.entrance-globe img')?.naturalWidth>0)
  await fit('Entrance')
  await page.locator('.km-photo.km-current').waitFor()
  assert.match(await page.locator('.byKari').innerText(),/Kari MFing Morrison/i)
  const firstPhoto=await page.locator('.km-current').getAttribute('src')
  await page.locator('.entrance-globe').click()
  await page.waitForFunction(old=>document.querySelector('.km-current')?.getAttribute('src')!==old,firstPhoto)
  const enterBox=await btn('Open studio').boundingBox()
  assert.ok(enterBox.y+enterBox.height<=568)
  await shot('entrance-320')
  await page.setViewportSize({width:393,height:852})
  await shot('entrance-393')
  await page.setViewportSize({width:320,height:568})
  await field.fill('wrong-code')
  await field.press('Enter')
  await page.getByRole('alert').waitFor()
  assert.equal(await field.inputValue(),'wrong-code')
  await field.fill(state.alias)
  await tap('Show access code')
  assert.equal(await field.getAttribute('type'),'text')
  await tap('Hide access code')
  await field.press('Enter')
  await btn('Add photo').waitFor()
  assert.equal(page.url(),state.base+'/')
  await page.evaluate(async()=>navigator.serviceWorker.ready.then(()=>true))
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null)
  assert.equal(await page.locator('.sceneName').innerText(),'Moonlit meadow')
  assert.equal(await page.locator('.clock').innerText(),'22:22')
  await page.waitForFunction(()=>document.querySelector('canvas').style.opacity==='1')
  for (const [width,height] of [[320,568],[360,640],[393,852],[412,915],[640,360],[852,393]]) {
    await page.setViewportSize({width,height})
    await fit('Home '+width)
    const box=await page.locator('footer').boundingBox()
    t.diagnostic('Viewport '+width+'x'+height+' footer bottom '+Math.round(box.y+box.height))
    assert.ok(box.y+box.height<=height)
    await shot('home-'+width)
  }
  await page.setViewportSize({width:320,height:568})
  const cdp=await context.newCDPSession(page)
  const m=await cdp.send('Page.getAppManifest')
  assert.deepEqual(m.errors,[])
  const manifest=JSON.parse(m.data)
  assert.equal(manifest.name,'Studio 22')
  assert.equal(manifest.short_name,'Studio 22')
  assert.equal(manifest.id,'/')
  assert.ok((await page.title()).includes('Studio 22'))
  assert.equal(manifest.display,'standalone')
  assert.equal(manifest.start_url,'/')
  assert.equal(manifest.scope,'/')
  const sizes=await page.evaluate(async icons=>Promise.all(icons.map(async info=>{
    const im=new Image();im.src=info.src;await im.decode()
    return im.naturalWidth+'x'+im.naturalHeight
  })),manifest.icons)
  assert.deepEqual(sizes,manifest.icons.map(i=>i.sizes))
  const installation=await cdp.send('Page.getInstallabilityErrors')
  t.diagnostic('Chrome installability '+JSON.stringify(installation))
  assert.deepEqual(installation.installabilityErrors,[])
  await page.evaluate(()=>{
    const event=new Event('beforeinstallprompt',{cancelable:true})
    event.prompt=async()=>{window.dispatchEvent(new Event('appinstalled'))}
    window.dispatchEvent(event)
  })
  await tap('Studio settings')
  await fit('Install')
  await tap('Install Studio 22')
  await page.getByText('Studio 22 is installed').waitFor()
  assert.equal(await page.getByText('Owner controls').count(),0)
  await close()
  await tap('Browse scenes')
  await fit('Scenes')
  const cards=dialog.locator('.scenes button')
  assert.equal(await cards.count(),62)
  await tap('Friends scenes')
  assert.equal(await cards.count(),10)
  const reactSearch=page.getByRole('searchbox')
  await reactSearch.fill('wedding')
  const vows=['Friends · The wrong name','Friends · The bouquet','Friends · Vegas vows']
  assert.deepEqual(await cards.evaluateAll(items=>items.map(el=>el.getAttribute('aria-label'))),vows)
  for (const name of vows) {
    await tap(name)
    await btn('Upload photo',dialog).waitFor()
    assert.equal(await page.locator('.sceneName').innerText(),name)
    await tap('Back to scenes')
    assert.equal(await reactSearch.inputValue(),'wedding')
  }
  assert.equal(state.calls.length,0)
  await tap('Clear search')
  await tap('Reactions')
  assert.equal(await cards.count(),15)
  await reactSearch.fill('Rachel')
  assert.equal(await cards.count(),7)
  await reactSearch.fill('Alaia')
  assert.equal(await cards.count(),1)
  await tap('Clear search')
  await tap('One Tree Hill scenes')
  assert.equal(await cards.count(),7)
  await btn('Surprise me',dialog).click()
  assert.match(await page.locator('.lookTitle h3').innerText(),/^One Tree Hill/)
  await tap('Back to scenes')
  await tap('New')
  assert.equal(await cards.count(),34)
  await tap('Pop culture')
  assert.equal(await cards.count(),42)
  await tap('All')
  await reactSearch.fill('pearl harbor')
  assert.equal(await cards.count(),2)
  await tap('Clear search')
  assert.equal(await btn(catalog[66][0],dialog).locator('.sceneLine').count(),0)
  for(const [name,id] of [['The Mighty Ducks',35],['One Tree Hill · TRIC',36],['One Tree Hill',34],['Friends',30],['Mean Girls · Talent show',51],...reactionScenes.map(id=>[catalog[id][0],id])]){

    const tile=btn(name,dialog)
    await tile.scrollIntoViewIfNeeded()
    await tile.locator('img').waitFor()
    assert.equal(await tile.locator('img').getAttribute('src'),id===35?'/api/scene?feature=hawks':'/api/scene?thumb='+id)
    await tile.click()
    await page.waitForFunction(()=>document.querySelector('.orb canvas')?.style.opacity==='1')
    assert.equal(await page.locator('.sceneName').innerText(),name)
    assert.equal(await page.locator('.orb canvas').getAttribute('aria-label'),name+' scene')
    assert.equal(await page.getByAltText('Selected scene').getAttribute('src'),'/sets/'+id+'.webp')
    await btn('Upload photo',dialog).waitFor()
    await tap('Back to scenes')
    assert.equal(await btn(name,dialog).getAttribute('aria-pressed'),'true')
  }
  const search=page.getByRole('searchbox')
  await search.fill('Fifth member')
  assert.equal(await cards.count(),0)
  await search.fill('OTH')
  assert.equal(await cards.count(),7)
  await search.fill('Chutney')
  assert.equal(await cards.count(),1)
  await search.fill('Joey')
  assert.equal(await cards.count(),2)
  await btn('Friends',dialog).waitFor()
  await tap('Clear search')
  await tap('Mean Girls')
  await close()
  await tap('Sunset')
  assert.equal(await page.locator('.clock').innerText(),'18:00')
  for(const [bytes,warning] of [[Buffer.alloc(0),/photo is empty/],[Buffer.from('bad image'),/can’t open that photo/]]) {
    const waiting=page.waitForEvent('filechooser')
    await tap('Camera')
    await (await waiting).setFiles({name:'bad.jpg',mimeType:'image/jpeg',buffer:bytes})
    await page.getByText(warning).waitFor()
    await tap('Dismiss')
    assert.equal(state.calls.length,0)
  }
  assert.equal(await upload(btn('Camera')),'user')
  await btn('Generate photo').waitFor()
  await fit('Review')
  await shot('review')
  const action=await btn('Generate photo').boundingBox()
  assert.ok(action.y+action.height<=568, 'First review action should fit a 320x568 screen')
  const first=await page.getByAltText('Original photo').getAttribute('src')
  assert.deepEqual(await page.getByAltText('Original photo').evaluate(img=>[img.naturalWidth,img.naturalHeight]),[512,1024])
  await tap('Change scene')
  await tap('Friends')
  await btn('Generate photo').waitFor()
  assert.equal(await page.getByAltText('Scene reference').getAttribute('src'),'/sets/30.webp')
  assert.equal(await page.getByAltText('Original photo').getAttribute('src'),first)
  await tap('Change scene')
  await tap('Mean Girls')
  await btn('Generate photo').waitFor()
  assert.equal(state.calls.length,0)
  await tap('Save for reuse')
  await btn('Saved',dialog).waitFor()
  await page.locator('button.primary:enabled').waitFor()
  await context.setOffline(true)
  await page.getByText(/offline/i).waitFor()
  assert.ok(await btn('Generate photo').isDisabled())
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('22:22.pending.'))),false)
  await context.setOffline(false)
  await page.getByText(/reserved per photo/).waitFor()
  assert.ok(await btn('Generate photo').isEnabled())
  assert.equal(state.calls.length,0)
  await tap('Second photo · optional')
  assert.equal(await upload(btn('Upload photo',dialog),true),null)
  await tap('Candid')
  const second=await page.getByAltText('Second photo').getAttribute('src')
  assert.equal(state.calls.length,0)
  await btn('Generate photo').dblclick()
  const portrait=page.getByAltText('Mean Girls AI portrait')
  await page.getByAltText('Selected photo').waitFor()
  assert.equal(state.calls.length,1)
  const request=state.calls[0]
  assert.equal(request.confirmed,true)
  assert.equal(request.minute,1080)
  assert.equal(request.scene,26)
  assert.equal(request.candid,true)
  assert.deepEqual(request.photos,[first,second])
  await fit('Detail')
  await page.locator('.motionLaunch:enabled').waitFor()
  assert.equal(await btn('Poster').getAttribute('aria-pressed'),'true')
  const captioned=await page.locator('.hero').getAttribute('src')
  assert.notEqual(captioned,state.result)
  const printDownload=page.waitForEvent('download')
  await tap('Download')
  assert.equal((await printDownload).suggestedFilename(),'studio-22-poster.jpg')
  await tap('Clean')
  assert.equal(await page.locator('.hero').getAttribute('src'),state.result)
  await tap('Poster')
  assert.equal(await page.locator('.hero').getAttribute('src'),captioned)
  assert.equal(state.calls.length,1)
  // Effects use the completed portrait by default. Rip can opt into the original locally.
  await tap('Make it move')
  const stage=dialog.locator('.motionStage canvas')
  const scrub=page.getByRole('slider',{name:'Video position'})
  await stage.waitFor()
  const frames=new Set()
  for(const name of ['Heist','Slot 22','Rain','Tape','Contact','Rip','Orbit','Marker','Kari cash','Nova']){
    if(name!=='Heist')await tap(name)
    await dialog.locator('.motionTransport button:enabled').waitFor()
    assert.equal(await btn(name).getAttribute('aria-pressed'),'true')
    assert.equal(await btn('Play').count(),1,'Reduced motion keeps the preview paused')
    await scrub.focus()
    await scrub.press('ArrowRight')
    frames.add(hash(await stage.evaluate(canvas=>canvas.toDataURL()),'hex'))
    await fit(name)
    const include=dialog.getByRole('checkbox',{name:'Include my original photo in Rip'})
    if(name==='Rip'){
      assert.equal(await include.isChecked(),false)
      const frame=async()=>hash(await stage.evaluate(canvas=>canvas.toDataURL()),'hex')
      const after=await frame()
      await include.check()
      await dialog.locator('.motionTransport button:enabled').waitFor()
      await scrub.press('ArrowRight')
      assert.notEqual(await frame(),after)
      await tap('Tape')
      await tap('Rip')
      await dialog.locator('.motionTransport button:enabled').waitFor()
      assert.equal(await include.isChecked(),false)
      await scrub.press('ArrowRight')
      assert.equal(await frame(),after)
    }else assert.equal(await include.count(),0)
  }
  assert.equal(frames.size,10)
  const frameDownload=page.waitForEvent('download')
  await tap('Save frame')
  assert.match((await frameDownload).suggestedFilename(),/^studio-22-Nova-.*[.]png$/)
  await tap('Play')
  await tap('Pause')
  await tap('Back to photo')
  assert.equal(await page.locator('.hero').getAttribute('src'),captioned)
  assert.equal(state.calls.length,1)
  await tap('Original')
  assert.equal(await page.locator('.hero').getAttribute('src'),first)
  await tap('Clean')
  assert.equal(await page.locator('.hero').getAttribute('src'),state.result)
  await tap('Favorite')
  await tap('Globe')
  await page.locator('button.tray:enabled').filter({hasText:'Download'}).waitFor()
  assert.notEqual(await page.locator('.hero').getAttribute('src'),state.result)
  const download=page.waitForEvent('download')
  await tap('Download')
  assert.equal((await download).suggestedFilename(),'studio-22-globe.jpg')
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'canShare',{value:()=>true})
    Object.defineProperty(navigator,'share',{value:async data=>{window.shared=data.files[0].name}})
  })
  await tap('Share')
  assert.equal(await page.evaluate(()=>window.shared),'studio-22.jpg')
  await btn('Saved',dialog).click()
  await tap('Favorites')
  await portrait.waitFor()
  await page.reload()
  await btn('Mean Girls').waitFor()
  assert.equal(await page.locator('.clock').innerText(),'18:00')
  await tap('Saved')
  await tap('Favorites')
  await portrait.click()
  await tap('Delete')
  await tap('Delete permanently')
  await page.getByText(/Tap the heart/).waitFor()
  assert.equal(state.jobs.length,0)
  await close()
  await tap('Your photo')
  state.connected=false
  await page.getByAltText('Use saved photo').click()
  await page.getByText(/isn’t connected/).waitFor()
  assert.ok(await btn('Generate photo').isDisabled())
  state.connected=true
  state.available=0
  await tap('Check again')
  await page.getByText(/enough left/).waitFor()
  assert.ok(await btn('Generate photo').isDisabled())
  state.available=200
  state.mode='failed'
  await tap('Check again')
  await tap('Generate photo')
  await page.getByText('Photo service declined.').waitFor()
  assert.equal(await portrait.count(),0)
  await close()
  state.mode='dropped'
  await tap('Review photo')
  await tap('Generate photo')
  await page.getByText(/Creating portrait/).waitFor()
  assert.equal(state.calls.length,3)
  assert.deepEqual(state.calls[2].photos,[first])
  await page.reload()
  await btn('Check progress').waitFor()
  state.failOneRetrieval=true
  state.jobs.at(-1).state='done'
  await tap('Check progress')
  await page.getByAltText('Selected photo').waitFor({timeout:22000})
  assert.equal(state.failOneRetrieval,false)
  await tap('Original')
  assert.equal(await page.locator('.hero').getAttribute('src'),first)
  assert.equal(state.calls.length,3)
  const caches=await page.evaluate(async()=>Promise.all((await window.caches.keys()).map(async key=>(await (await window.caches.open(key)).keys()).map(req=>new URL(req.url).pathname))))
  assert.ok(caches.flat().includes('/icon-192.png'))
  assert.ok(!caches.flat().some(path=>path.startsWith('/api')||path.startsWith('/sets')))
  await close()
  state.mode='pending'
  await tap('Review photo')
  await tap('Generate photo')
  await page.getByText(/Creating portrait/).waitFor()
  state.jobs.at(-1).state='done'
  await page.getByAltText('Selected photo').waitFor({timeout:15000})
  await btn('Saved',dialog).click()
  await fit('Saved')
  assert.equal(await portrait.count(),2)
  assert.equal(state.calls.length,4)
  await close()
  state.expire=true
  await tap('Studio settings')
  await page.getByLabel('Access code',{exact:true}).waitFor()
  state.expire=false
  await page.getByLabel('Access code',{exact:true}).fill(state.owner)
  await tap('Open studio')
  await tap('Saved')
  assert.equal(await dialog.locator('.thumbs img').count(),0)
  await close()
  await tap('Studio settings')
  await page.getByText('Owner controls').waitFor()
  await page.getByText('Pause paid requests').click()
  await tap('Save controls')
  await page.getByText('Spending controls saved.').waitFor()
  assert.equal(state.paused,true)
  await tap('Sign out')
  await tap('Clear this gallery and sign out')
  await page.getByLabel('Access code',{exact:true}).waitFor()
  await page.reload()
  await page.getByLabel('Access code',{exact:true}).waitFor()
  await context.setOffline(true)
  await page.reload()
  await page.getByText('Reconnect to open your studio.').waitFor()
  await context.setOffline(false)
  await page.getByText('Try again').click()
  await page.getByLabel('Access code',{exact:true}).waitFor()
  await page.addInitScript(()=>{
    const query=window.matchMedia.bind(window)
    window.matchMedia=media=>media==='(display-mode: standalone)' ? {matches:true} : query(media)
  })
  await page.goto(state.base+'/?launch=1#invite='+state.guest)
  await btn('Mean Girls').waitFor()
  await tap('Studio settings')
  await page.getByText('Studio 22 is installed').waitFor()
  await close()
  await tap('Saved')
  await page.getByAltText('Saved photo').waitFor()
  assert.equal(await portrait.count(),2)
  assert.deepEqual(errors,[])
})

test('Friends starts with the London wedding and unlocks one scene per successful portrait', {skip,timeout:120000}, async t=>{
  const {state,page,errors,upload}=await runLocal(t)
  const btn=name=>page.getByRole('button',{name,exact:true})
  const tap=name=>btn(name).click()
  const card=id=>page.getByRole('dialog').getByRole('button',{name:friendsTitle(id),exact:true})
  const search=page.getByRole('searchbox')
  const cards=page.locator('.scenes button')
  const checkShelf=async completed=>{
    await tap('Friends scenes')
    const orderExpected=friendsScenes.map((id,i)=>i<completed ? catalog[id][0] :
      i===completed ? friendsTitle(id) : 'Friends · Episode '+String(i+1).padStart(2,'0'))
    await btn(orderExpected.at(Math.min(completed,friendsScenes.length-1))).and(page.locator('.scenes button:enabled')).waitFor()
    const order=await cards.evaluateAll(tiles=>tiles.map(tile=>tile.getAttribute('aria-label')))
    assert.deepEqual(order,orderExpected)
    for(const [i,id] of friendsScenes.entries()) assert.equal(await cards.nth(i).isEnabled(),i<=completed,catalog[id][0])
    assert.equal(await page.locator('.scenes button:disabled :is(img,.sceneLine)').count(),0)
    if (completed===0) {
      assert.match(await card(53).innerText(),/PICK ME!!!/)
      assert.doesNotMatch(await page.locator('.sceneBrowser').textContent(),/Kari MFing Morrison\.|Emily was aiming|RAY\. CHEL\./)
    }
  }
  const generate=async()=>{
    // Wait out the studio's 350 ms double-tap protection. A short screen
    // can place Generate directly under the previously tapped control.
    await page.waitForTimeout(400)
    await tap('Generate photo')
  }
  assert.deepEqual(friendsScenes.slice(0,3),[53,59,60])
  assert.equal(friendsTitle(53),'Friends · London wedding')
  await page.goto(state.base+'/')
  await page.getByLabel('Access code',{exact:true}).fill(state.alias)
  await tap('Open studio')
  await tap('Browse scenes')
  assert.equal(await cards.count(),62-(friendsScenes.length-1))
  await search.fill('wedding')
  assert.equal(await card(53).isEnabled(),true)
  assert.equal(await cards.filter({hasText:/Friends/}).count(),1)
  await tap('Reactions')
  assert.equal(await cards.count(),1)
  await search.fill('Emily was aiming')
  assert.equal(await cards.count(),0)
  await tap('Clear search')
  await checkShelf(0)
  await card(53).click()
  assert.doesNotMatch(await page.locator('dialog').textContent(),/Kari MFing Morrison\./)
  await tap('Close')
  // The globe's arrows share the same availability as the scene picker.
  await tap('Next scene')
  const afterWedding=browseOrder.slice(browseOrder.indexOf(53)+1).find(id=>!friendsScenes.includes(id))
  assert.equal(await page.locator('.sceneName').innerText(),catalog[afterWedding][0])
  await tap('Previous scene')
  assert.equal(await page.locator('.sceneName').innerText(),friendsTitle(53))
  assert.equal(state.calls.length,0)
  await upload(btn('Upload'))
  await tap('Save for reuse')
  await page.getByRole('dialog').getByRole('button',{name:'Saved',exact:true}).waitFor()
  const photo=await page.getByAltText('Original photo').getAttribute('src')
  state.mode='failed'
  await generate()
  await page.getByText('Photo service declined.').waitFor()
  await tap('Close')
  await tap('Browse scenes')
  await checkShelf(0)
  await card(53).click()

  // Match production's 202 response followed by a completed status and GET.
  state.mode='accepted'
  for (const [i,id] of friendsScenes.entries()) {
    await page.locator('.generate22:enabled').waitFor()
    assert.equal(await page.getByAltText('Scene reference').getAttribute('src'),'/sets/'+id+'.webp')
    assert.equal(await page.getByAltText('Original photo').getAttribute('src'),photo)
    assert.equal(state.calls.length,i+1,'Opening the next scene must never queue a paid edit')
    if (!i) assert.doesNotMatch(await page.locator('dialog').textContent(),/Kari MFing Morrison\./)
    await generate()
    await page.getByAltText('Selected photo').waitFor()
    if (!i) assert.match(await page.locator('.hero').getAttribute('aria-description'),/Kari MFing Morrison\./)
    assert.equal(state.calls.at(-1).scene,id)
    if (i===friendsScenes.length-1) {
      assert.equal(await btn('Next Friends scene').count(),0)
      break
    }
    await btn('Next Friends scene').waitFor()
    if (i===1) {
      // Deleting the only bouquet portrait must leave Vegas unlocked, even
      // after a reload when the app has to fetch progress again.
      await tap('Delete')
      await tap('Delete permanently')
      await page.locator('dialog[data-panel=saved]').waitFor()
      await page.reload()
      await btn('Your photo').waitFor()
      await tap('Browse scenes')
      await checkShelf(2)
      await card(60).click()
    } else {
      await page.waitForTimeout(400)
      await tap('Next Friends scene')
      if (!i) {
        await page.waitForTimeout(400)
        await tap('Change scene')
        await checkShelf(1)
        await card(59).click()
      }
    }
  }
  await tap('Close')
  await tap('Browse scenes')
  await checkShelf(friendsScenes.length)
  assert.deepEqual(state.calls.map(request=>request.scene),[53,...friendsScenes])
  assert.deepEqual(errors,[])
})

test('light Android path releases the globe, opens a large camera still and keeps full-size exports', {skip,timeout:90000}, async t=>{
  const {state,page,context,errors}=await runLocal(t)
  page.setDefaultTimeout(16000)
  const btn=name=>page.getByRole('button',{name,exact:true})
  const tap=name=>btn(name).click()
  const cdp=await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:3})
  await page.setViewportSize({width:360,height:800})
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'deviceMemory',{value:4})
    Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (Linux; Android 14; moto g play - 2024) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36'})
    Object.defineProperty(navigator,'mediaDevices',{value:{
      getUserMedia:async constraints=>{
        window.settings=constraints.video
        const c=document.createElement('canvas')
        c.width=1280;c.height=960
        const ctx=c.getContext('2d')
        const media=c.captureStream(10)
        window.track=media.getVideoTracks()[0]
        const timer=setInterval(()=>{
          if(window.track.readyState==='ended'){clearInterval(timer);c.width=c.height=0;return}
          ctx.fillStyle='#482c3c';ctx.fillRect(0,0,1280,960)
        },100)
        return media
      }
    }})
    window.ImageCapture=class {
      async takePhoto(){
        const c=document.createElement('canvas')
        c.width=4032;c.height=3024
        c.getContext('2d').fillRect(0,0,4032,3024)
        const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.94))
        c.width=c.height=0
        return blob
      }
    }
  })
  await page.goto(state.base+'/')
  await page.getByLabel('Access code',{exact:true}).fill(state.alias)
  await tap('Open studio')
  const home=()=>page.waitForFunction(()=>document.querySelector('.orb canvas')?.style.opacity==='1' && document.querySelector('.orb canvas').width===480)
  await home()
  await tap('Browse scenes')
  await page.waitForFunction(()=>document.querySelector('.orb canvas').width===0)
  await tap(friendsTitle(53))
  await page.waitForTimeout(410)
  await tap('Take photo')
  await page.locator('.capture22-shutter .primary:enabled').waitFor()
  assert.equal(await page.evaluate(()=>window.settings.width.ideal),1280)
  await tap('Take photo')
  await page.locator('.generate22:enabled').waitFor()
  assert.equal(await page.evaluate(()=>window.track.readyState),'ended')
  const size=locator=>locator.evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]})
  assert.deepEqual(await size(page.getByAltText('Original photo')),[1024,768])
  await tap('Save for reuse')
  await page.getByRole('dialog').getByRole('button',{name:'Saved',exact:true}).waitFor()
  state.mode='accepted'
  await tap('Generate photo')
  const ready=()=>page.locator('button.tray:enabled').filter({hasText:'Download'}).waitFor()
  await ready()
  const result=page.locator('.hero')
  assert.deepEqual(await size(result),[1024,1024])
  assert.match(await result.getAttribute('aria-description'),/Kari MFing Morrison/)
  await tap('Globe')
  await ready()
  assert.deepEqual(await size(result),[1200,1320])
  await tap('Poster')
  await ready()
  assert.deepEqual(await size(result),[1024,1024])
  await tap('Close')
  await home()
  const paths=[]
  page.on('request',req=>paths.push(new URL(req.url()).pathname))
  await page.reload()
  await home()
  await btn('Your photo').waitFor()
  assert.equal(paths.includes('/api/cover'),false)
  assert.equal(state.calls.length,1)
  assert.deepEqual(errors,[])
})

test('Caller ID keeps the reveal until the finished still and supports captioned and clean downloads', {skip,timeout:45000}, async t=>{
  const {state,page,errors,upload}=await runLocal(t)
  const btn=name=>page.getByRole('button',{name,exact:true})
  const tap=name=>btn(name).click()
  const dialog=page.getByRole('dialog')
  await page.goto(state.base+'/')
  await page.getByLabel('Access code',{exact:true}).fill(state.alias)
  await tap('Open studio')
  await tap('Browse scenes')
  await page.getByRole('searchbox').fill('Ghostface')
  await btn(catalog[69][0]).waitFor()
  assert.doesNotMatch(await dialog.innerText(),/Kari called|Mom\?|terrified|scared/i)
  await tap(catalog[69][0])
  await page.waitForTimeout(420)
  await upload(page.getByRole('dialog').getByRole('button',{name:'Upload photo',exact:true}))
  await page.locator('.generate22:enabled').waitFor()
  assert.doesNotMatch(await dialog.innerText(),/Kari called|Mom\?|terrified|scared/i)
  assert.equal(state.calls.length,0)
  state.mode='accepted'
  await tap('Generate photo')
  await page.locator('button.tray:enabled').filter({hasText:'Download'}).waitFor()
  const hero=page.locator('.hero')
  assert.equal(state.calls[0].scene,69)
  assert.equal(await btn('Make it move').count(),0)
  assert.match(await hero.getAttribute('aria-description'),/Mom\?/)
  assert.notEqual(await hero.getAttribute('src'),state.result)
  const poster=page.waitForEvent('download')
  await tap('Download')
  assert.equal((await poster).suggestedFilename(),'studio-22-poster.jpg')
  await tap('Clean')
  assert.equal(await hero.getAttribute('src'),state.result)
  const clean=page.waitForEvent('download')
  await tap('Download')
  assert.ok((await clean).suggestedFilename().endsWith('.jpg'))
  assert.equal(state.calls.length,1)
  assert.deepEqual(errors,[])
})
