// Offline integration. Use real HTTP handlers, cookie verification, vault,
// provider adapter and Postgres RPC. Replace credentials before importing them.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createCipheriv, createHash, randomBytes, randomUUID} from 'node:crypto'
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {registerHooks} from 'node:module'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {PGlite} from '@electric-sql/pglite'
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto'

const origin = 'https://studio.invalid'
const rpcURL = 'https://database.invalid/rest/v1/rpc/'
const access = {}, wraps = {}, invites = {}, proofs = {}
const plateKey = randomBytes(32)
const hash = text => createHash('sha256').update(text).digest()
for (const role of ['guest', 'owner']) {
  invites[role] = randomBytes(32).toString('base64url')
  const cookie = hash(invites[role]).toString('base64url')
  access[role] = hash(cookie).toString('hex')
  const secret = randomBytes(32)
  proofs[role] = secret.toString('base64url')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', hash('22:22/v1/wrap/' + cookie), iv)
  cipher.setAAD(Buffer.from(role))
  wraps[role] = Buffer.concat([iv,cipher.update(Buffer.concat([plateKey,secret])),
    cipher.final(),cipher.getAuthTag()]).toString('base64')
}
const relative = name => new URL('../' + name, import.meta.url)
const config = new Map([[relative('.server-build/server/access.json').href,access], [relative('.server-build/server/wraps.json').href,wraps]])
const hooks = registerHooks({
  resolve(name,ctx,next) {
    if (name.startsWith('./') && ctx.parentURL) {
      const url = new URL(name,ctx.parentURL).href
      if (config.has(url)) return {url,shortCircuit:true,format:'json'}
    }
    return next(name,ctx)
  },
  load(url,ctx,next) {
    if (config.has(url)) return {format:'json',shortCircuit:true,source:JSON.stringify(config.get(url))}
    const result = next(url,ctx)
    if (url !== relative('.server-build/server/database.js').href) return result
    const source = Buffer.from(result.source).toString()
      .replace(/^const endpoint\s*=.*$/m, "const endpoint = '" + rpcURL + "'")
      .replace(/^const publishable\s*=.*$/m, "const publishable = 'test-project'")
    return {...result,source}
  }
})
const {handle} = await import('../.server-build/api/studio.js')
const {default:session} = await import('../.server-build/api/session.js')
const {default:scene} = await import('../.server-build/api/scene.js')
const {default:health} = await import('../.server-build/api/status.js')
const {seal,vault} = await import('../.server-build/server/vault.js')
const {scenes,friendsScenes} = await import('../.server-build/lib/scenes.js')
hooks.deregister()

// Solid blue WebP scene and three different solid gray JPEG dimensions.
const plate = Buffer.from('UklGRkYAAABXRUJQVlA4IDoAAACQAwCdASpAAEAAPpFIoEwlpCMiIggAsBIJaQAAGHupqAK8QtyAAP7xTa/VpNIvP960XTPdeIYQAAAA','base64')
// A different RIFF chunk on every fixture catches accidental scene or thumbnail swaps.
function sample(id,thumb=false) {
  const tagged=Buffer.concat([plate,Buffer.from('TEST'),Buffer.from([2,0,0,0,id,Number(thumb)])])
  tagged.writeUInt32LE(tagged.length-8,4)
  return tagged
}
function gray(width, height) {
  const dims = Buffer.alloc(4)
  dims.writeUInt16BE(height,0)
  dims.writeUInt16BE(width,2)
  const table = '00'.repeat(16)
  const raw = 'ffd8ffe000104a46494600010100000100010000ffdb004300' +
    '030202020202030202020303030304060404040404080606050609080a0a090809090a0c0f0c0a0b0e0b09090d110d0e0f101011100a0c12131210130f101010' +
    'ffc0000b08' + dims.toString('hex') + '01011100ffc400140001' + table + 'ffc400141001' + table +
    'ffda0008010100003f00' + '00'.repeat(width*height/256) + 'ffd9'
  return Buffer.from(raw,'hex').toString('base64')
}
const prefix = 'data:image/jpeg;base64,'
const photos = [prefix+gray(768,1024),prefix+gray(1024,512)]
const output = gray(1024,1024)
const success = () => Response.json({
  data:[{b64_json:output}],
  usage:{input_tokens:2400,input_tokens_details:{text_tokens:300,image_tokens:2100},output_tokens:1000}
})
const edit = () => ({action:'generate',id:randomUUID(),confirmed:true,candid:false,scene:29,minute:1342,photos})

async function signIn(role) {
  const res = await session.fetch(new Request(origin+'/api/session',{
    method:'POST',headers:{origin,'x-studio':'22','content-type':'application/json'},
    body:JSON.stringify({invite:invites[role]})
  }))
  assert.equal(res.status,200)
  const {scope,admin} = await res.json()
  assert.equal(admin,role==='owner')
  return {origin,'x-studio':'22','content-type':'application/json','x-studio-scope':scope,
    cookie:res.headers.get('set-cookie').split(';')[0]}
}

test('private portrait workflow through the HTTP handlers and Postgres', async t => {
  const db = new PGlite({extensions:{pgcrypto}})
  t.after(async()=>{await db.close()})
  await db.exec('create role anon; create role authenticated; create role service_role;')
  await db.exec(await readFile(relative('db/studio.sql'),'utf8'))
  await t.test('executes the rollback suite on a fresh database', async()=>{
    await db.exec(await readFile(relative('qa/database.sql'),'utf8'))
    assert.equal((await db.query('select 1 from studio.roles')).rows.length,0)
    assert.equal((await db.query('select 1 from studio.jobs')).rows.length,0)
  })
  for (const role of ['guest','owner']) {
    await db.query('insert into studio.roles(proof_hash,role) values ($1,$2)',[hash(proofs[role]).toString('hex'),role])
  }

  // All paths in the production vault point to temporary, test-only encrypted files.
  const root = process.cwd()
  const scratch = await mkdtemp(join(tmpdir(),'studio22-'))
  t.after(async()=>{process.chdir(root);await rm(scratch,{force:true,recursive:true});delete process.env.OPENAI_API_KEY})
  process.chdir(scratch)
  await mkdir('plates')
  await writeFile('plates/29.bin',seal(plate,plateKey,'scene/29'))
  for(let id=0;id<=69;id++){
    if([29,30,34,35,69].includes(id))continue
    await writeFile('plates/'+id+'.bin',seal(sample(id),plateKey,'scene/'+id))
    if(id>=36)await writeFile('plates/thumb-'+id+'.bin',seal(sample(id,true),plateKey,'preview/'+id))
  }
  // Exercise the real launch RPC with synthetic encrypted assets and their matching hashes.
  let launch=await readFile(relative('db/launch.sql'),'utf8')
  const inventory=JSON.parse(await readFile(relative('qa/scene-inventory.json'),'utf8'))
  const remote=new Map()
  for(const slug of ['checkpoint','star','coffee','juice','hawks'])remote.set(slug,randomBytes(900).toString('base64'))
  for(const slug of ['s30','s34','s35','s69','t69']){
    const id=Number(slug.slice(1)),thumb=slug[0]==='t'
    const sealed=seal(id===69?sample(id,thumb):plate,plateKey,(thumb?'preview/':'scene/')+id)
    launch=launch.replace(thumb?inventory[id].previewHash:inventory[id].fileHash,hash(sealed).toString('hex'))
    // Base64 whitespace keeps tiny test WebPs above the database's minimum text length.
    remote.set(slug,sealed.toString('base64').padEnd(1000))
  }
  await db.exec(launch)
  const putArt=slug=>db.query('insert into studio.launch_art(slug,sealed) values ($1,$2)',[slug,remote.get(slug)])
  for(const slug of remote.keys())await putArt(slug)
  const launchRPC=async(sql,args=[])=>db.transaction(async tx=>{
    await tx.exec('set local role anon')
    return Response.json((await tx.query(sql,args)).rows[0].value)
  })
  process.env.OPENAI_API_KEY = 'test-provider'
  const guest = await signIn('guest')
  const owner = await signIn('owner')
  const pending = []
  const edits = []
  const writes = []
  const unexpected = []
  let provider = success
  let loseReply = ''
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url.startsWith('https://api.openai.com/v1/models/') && options.headers.Authorization==='Bearer test-provider'){
      return Response.json({id:url.split('/').at(-1)})
    }
    if(url===rpcURL+'studio22_health'&&options.headers.apikey==='test-project')return Response.json(true)
    if(url===rpcURL+'studio22_launch_ready'&&options.headers.apikey==='test-project')return launchRPC('select public.studio22_launch_ready() as value')
    if(url===rpcURL+'studio22_preview'&&options.headers.apikey==='test-project'){
      const {proof,scene_number:id}=JSON.parse(options.body)
      if(!Object.values(proofs).includes(proof)||id>=36)return Response.json(null)
      return Response.json(seal(sample(id,true),plateKey,'preview/'+id).toString('base64'))
    }
    if (url==='https://api.openai.com/v1/images/edits' && options.headers.Authorization==='Bearer test-provider') {
      edits.push(JSON.parse(options.body))
      return provider()
    }
    if (url===rpcURL+'studio22_art' && options.headers.apikey==='test-project') {
      const {proof,slug}=JSON.parse(options.body)
      return launchRPC('select public.studio22_art($1,$2) as value',[proof,slug])
    }
    if (url===rpcURL+'studio22' && options.headers.apikey==='test-project') {
      const {proof,op,args} = JSON.parse(options.body)
      const result = await db.transaction(async tx=>{
        await tx.exec('set local role anon')
        const query = await tx.query('select public.studio22($1,$2,$3::jsonb) as response',
          [proof,op,JSON.stringify(args)])
        return query.rows[0].response
      })
      if (op==='finish') writes.push(args)
      if (op===loseReply) {loseReply='';throw new Error('Lost acknowledgment after the database commit')}
      return Response.json(result)
    }
    unexpected.push(new URL(url).pathname)
    throw new Error('External networking disabled')
  })
  const send = async (headers, body, expected=200, suffix='')=>{
    const res = await handle(new Request(origin+'/api/studio'+suffix,{
      method:body?'POST':'GET',headers,body:body&&JSON.stringify(body)
    }),job=>pending.push(job))
    const data = await res.json()
    assert.equal(res.status,expected,data.error)
    assert.match(res.headers.get('cache-control'),/no-store/)
    return data
  }
  const status = headers => send(headers)
  const retrieve = (headers,id,code=200) => send(headers,null,code,'?id='+id)
  const settle = () => Promise.all(pending.splice(0))
  const complete = async (headers,scene) => {
    const task = {...edit(),scene}
    assert.deepEqual(await send(headers,task,202),{id:task.id,state:'pending'})
    await settle()
    assert.equal((await status(headers)).jobs.find(j=>j.id===task.id)?.state,'done')
    return task
  }
  const reset = async()=>{
    await settle()
    await db.exec('truncate studio.jobs; update studio.budget set cap=200,paused=false')
    provider = success
    loseReply = ''
    edits.length = writes.length = 0
  }

  await t.test('both roles open the same authenticated scene. Anonymous requests and unavailable scenes fail',async()=>{
    for (const headers of [guest,owner]) {
      const res = await scene.fetch(new Request(origin+'/sets/29.webp',{headers}))
      assert.equal(res.status,200)
      assert.deepEqual(Buffer.from(await res.arrayBuffer()),plate)
      assert.match(res.headers.get('cache-control'),/private, no-store/)
    }
    assert.equal((await scene.fetch(new Request(origin+'/sets/29.webp'))).status,401)
    assert.equal((await scene.fetch(new Request(origin+'/sets/99.webp',{headers:guest}))).status,404)
    await rm('plates/31.bin')
    try { await send(guest,{...edit(),scene:31},503) }
    finally { await writeFile('plates/31.bin',seal(sample(31),plateKey,'scene/31')) }
    await send(guest,{...edit(),scene:70},400)
    await send(guest,{...edit(),confirmed:false},400)
    await send(guest,{...edit(),photos:[photos[0],photos[0]]},400)
    await send(guest,{...edit(),photos:['data:image/jpeg;base64,bad']},400)
    await send({...guest,'x-studio-scope':owner['x-studio-scope']},edit(),401)
    assert.equal((await status(owner)).available,200)
    assert.equal(edits.length,0)
  })
  await t.test('upgrading past scene ID 35 preserves retired portraits and charges but blocks new edits for those scenes',async()=>{
    await reset()
    const id=randomUUID()
    const store=vault(new Request(origin+'/api/studio',{headers:guest}))
    await db.exec(`
      alter table studio.jobs drop constraint jobs_scene_check;
      alter table studio.jobs add constraint jobs_scene_check check(scene between 0 and 35);
      update studio.budget set cap=2000, paused=true;`)
    await db.query("insert into studio.jobs(id,principal,scene,minute,state,cost,ciphertext) values($1,'guest',2,1342,'done',5,$2)",
      [id,store.encrypt(prefix+output,id)])
    await db.exec(await readFile(relative('db/studio.sql'),'utf8'))
    for(const retired of [2,3,4,6,9,10,11,13])await send(guest,{...edit(),scene:retired},400)
    assert.equal(edits.length,0)
    const view=await status(guest)
    assert.equal(view.available,1995)
    assert.equal(view.paused,true)
    assert.equal(view.jobs.length,1)
    assert.equal(view.jobs[0].scene,2)
    assert.deepEqual(await retrieve(guest,id),{id,data:prefix+output})
    await retrieve(owner,id,404)
  })
  await t.test('upgrading from ID 51 keeps existing portraits, charges and all seven new scenes in the same private gallery',async()=>{
    await reset()
    await db.exec(`
      alter table studio.jobs drop constraint jobs_scene_check;
      alter table studio.jobs add constraint jobs_scene_check check(scene between 0 and 51);`)
    const previous={...edit(),scene:51}
    await send(guest,previous,202)
    await settle()
    await db.exec(await readFile(relative('db/studio.sql'),'utf8'))
    assert.equal((await status(guest)).available,195)
    // Grading Rachel's letter (52) now comes after the wedding and its follow-ups.
    const batch=[...friendsScenes.slice(0,friendsScenes.indexOf(52)+1),54,55,56,57,58]
    for(const id of batch){
      const task={...edit(),scene:id}
      await send({...guest,'x-studio-scope':owner['x-studio-scope']},task,401)
      await send(guest,task,202)
      await settle()
      await retrieve(owner,task.id,404)
    }
    const view=await status(guest)
    assert.equal(view.available,130)
    assert.equal(edits.length,14)
    assert.deepEqual(view.jobs.filter(job=>job.state==='done').map(job=>job.scene).sort((a,b)=>a-b),
      [51,52,53,54,55,56,57,58,59,60,61,62,63,64])
    assert.deepEqual(await retrieve(guest,previous.id),{id:previous.id,data:prefix+output})
  })
  await t.test('upgrading past ID 58 preserves its portrait and completes edits for scenes 59–66 through the handlers',async()=>{
    await reset()
    await db.exec(`
      alter table studio.jobs drop constraint jobs_scene_check;
      alter table studio.jobs add constraint jobs_scene_check check(scene between 0 and 58);`)
    const prior={...edit(),scene:58}
    await send(guest,prior,202)
    await settle()
    await complete(guest,53)
    const before=await status(guest)
    await db.exec(await readFile(relative('db/studio.sql'),'utf8'))
    assert.deepEqual(await status(guest),before)
    const fresh=await signIn('guest')
    for(const id of [59,60,62,61,64,63,65,66]){
      const task={...edit(),scene:id}
      await send({...fresh,'x-studio-scope':owner['x-studio-scope']},task,401)
      assert.deepEqual(await send(fresh,task,202),{id:task.id,state:'pending'})
      await settle()
      assert.deepEqual(await retrieve(fresh,task.id),{id:task.id,data:prefix+output})
      await retrieve(owner,task.id,404)
    }
    const view=await status(fresh)
    assert.equal(edits.length,10)
    assert.equal(view.available,150)
    assert.deepEqual(view.jobs.filter(job=>job.state==='done').map(job=>job.scene).sort((a,b)=>a-b),[53,58,59,60,61,62,63,64,65,66])
    assert.deepEqual(await retrieve(fresh,prior.id),{id:prior.id,data:prefix+output})
  })
  await t.test('upgrading from ID 66 preserves saved portraits and Friends progress while opening both Pearl Harbor scenes',async()=>{
    await reset()
    await db.exec(`
      alter table studio.jobs drop constraint jobs_scene_check;
      alter table studio.jobs add constraint jobs_scene_check check(scene between 0 and 66);`)
    const prior=await complete(guest,66)
    await complete(guest,53)
    const before=await status(guest)
    await db.exec(await readFile(relative('db/studio.sql'),'utf8'))
    assert.deepEqual(await status(guest),before)
    for(const scene of [67,68]){
      const task=await complete(guest,scene)
      assert.deepEqual(await retrieve(guest,task.id),{id:task.id,data:prefix+output})
      await retrieve(owner,task.id,404)
    }
    assert.deepEqual(await retrieve(guest,prior.id),{id:prior.id,data:prefix+output})
    const view=await status(guest)
    assert.deepEqual(view.completedFriends,[53])
    assert.equal(view.available,180)
    assert.equal(edits.length,4)
  })
  await t.test('upgrading from ID 68 admits Scream without requiring or unlocking any Friends episode',async()=>{
    await reset()
    await db.exec(`
      alter table studio.jobs drop constraint jobs_scene_check;
      alter table studio.jobs add constraint jobs_scene_check check(scene between 0 and 68);`)
    const prior=await complete(guest,68)
    const before=await status(guest)
    await db.exec(await readFile(relative('db/studio.sql'),'utf8'))
    assert.deepEqual(await status(guest),before)
    const scream=await complete(guest,69)
    assert.match(edits.at(-1).prompt,/Ghostface/i)
    assert.ok(edits.at(-1).prompt.includes(scenes[69][1]))
    assert.equal(edits.at(-1).images.at(-1).image_url,'data:image/webp;base64,'+sample(69).toString('base64'))
    assert.deepEqual(await retrieve(guest,scream.id),{id:scream.id,data:prefix+output})
    await retrieve(owner,scream.id,404)
    assert.deepEqual(await retrieve(guest,prior.id),{id:prior.id,data:prefix+output})
    assert.deepEqual((await status(guest)).completedFriends,[])
    await send(guest,{...edit(),scene:59},409)
    assert.equal((await status(guest)).available,190)
    assert.equal(edits.length,2)
  })
  await t.test('Scream uses separate private full and preview RPC assets and fails closed if either is missing or swapped',async()=>{
    await reset()
    const check=()=>health.fetch(new Request(origin+'/api/status'))
    assert.equal((await check()).status,200)
    for(const [path,slug,expected] of [['/sets/69.webp','s69',sample(69)],['/api/scene?thumb=69','t69',sample(69,true)]]){
      const load=headers=>scene.fetch(new Request(origin+path,{headers}))
      assert.equal((await load()).status,401)
      for(const headers of [guest,owner]){
        const res=await load(headers)
        assert.equal(res.status,200)
        assert.match(res.headers.get('cache-control'),/private, no-store/)
        assert.deepEqual(Buffer.from(await res.arrayBuffer()),expected)
      }
      await db.query('delete from studio.launch_art where slug=$1',[slug])
      try{
        assert.equal((await load(guest)).status,503)
        assert.equal((await check()).status,503)
        if(slug==='s69'){
          const before=await status(guest)
          await send(guest,{...edit(),scene:69},503)
          assert.deepEqual(await status(guest),before)
          assert.equal(edits.length,0)
        }
        await db.query('insert into studio.launch_art(slug,sealed) values ($1,$2)',[slug,remote.get(slug==='s69'?'t69':'s69')])
        assert.equal((await load(guest)).status,503)
        assert.equal((await check()).status,503)
      }finally{
        await db.query('delete from studio.launch_art where slug=$1',[slug])
        await putArt(slug)
      }
      assert.equal((await check()).status,200)
    }
  })
  await t.test('all 33 bundled previews serve privately with their own plate, correct prompt and stable ID',async()=>{
    await reset()
    const load=async(path,headers)=>scene.fetch(new Request(origin+path,{headers}))
    const legacy=await load('/api/scene?thumb=35',guest)
    assert.deepEqual(Buffer.from(await legacy.arrayBuffer()),sample(35,true))
    assert.equal((await load('/api/scene?thumb=36')).status,401)
    assert.equal((await load('/api/scene?thumb=70',guest)).status,404)
    const bundled=Array.from({length:33},(_,i)=>36+i)
    for(const id of [...friendsScenes.filter(id=>id>=36),...bundled.filter(id=>!friendsScenes.includes(id))]){
      const full=sample(id),thumb=sample(id,true)
      for(const [path,expected] of [['/sets/'+id+'.webp',full],['/api/scene?thumb='+id,thumb]]){
        assert.equal((await load(path)).status,401,path)
        for(const role of [guest,owner]){
          const res=await load(path,role)
          assert.equal(res.status,200,path)
          assert.match(res.headers.get('cache-control'),/private, no-store/)
          assert.deepEqual(Buffer.from(await res.arrayBuffer()),expected)
        }
      }
      const task={...edit(),scene:id}
      await send(guest,task,202)
      await settle()
      assert.ok(edits.at(-1).prompt.includes(scenes[id][1]))
      assert.equal(edits.at(-1).images.at(-1).image_url,'data:image/webp;base64,'+full.toString('base64'))
      const job=(await status(guest)).jobs.find(j=>j.id===task.id)
      assert.equal(job.scene,id)
      assert.equal(job.state,'done')
      assert.deepEqual(await retrieve(guest,task.id),{id:task.id,data:prefix+output})
    }
    assert.equal(edits.length,33)
    assert.equal((await status(guest)).available,35)
  })
  await t.test('status reports visible vs historical counts and fails when a bundled thumbnail is missing',async()=>{
    const check=()=>health.fetch(new Request(origin+'/api/status'))
    const res=await check()
    assert.equal(res.status,200)
    const {scenes,visible,files,bundledPreviews}=await res.json()
    assert.deepEqual([scenes,visible,files,bundledPreviews],[70,62,70,33])
    for(const id of [51,58,66,67,68]){
      const path='plates/thumb-'+id+'.bin'
      await rm(path)
      try{
        const broken=await check()
        assert.equal(broken.status,503)
        assert.equal((await broken.json()).bundledPreviews,32)
      }finally{
        await writeFile(path,seal(sample(id,true),plateKey,'preview/'+id))
      }
    }
  })
  await t.test('Friends, One Tree Hill and The Mighty Ducks open and complete with the selected scene in the ledger',async()=>{
    await reset()
    for(const id of friendsScenes.slice(0,-1))await complete(guest,id)
    for(const [id,signature] of [[30,'Central Perk'],[34,'River Court'],[35,'Kari MFing Morrison was a hawk!']]){
      const res=await scene.fetch(new Request(origin+'/sets/'+id+'.webp',{headers:guest}))
      assert.equal(res.status,200)
      assert.deepEqual(Buffer.from(await res.arrayBuffer()),plate)
      const task={...edit(),scene:id}
      await send(guest,task,202)
      await settle()
      assert.ok(edits.at(-1).prompt.includes(signature))
      const job=(await status(guest)).jobs.find(j=>j.id===task.id)
      assert.equal(job.scene,id)
      assert.equal(job.state,'done')
    }
    assert.equal(edits.length,12)
  })
  await t.test('Friends starts at the London wedding and unlocks exactly one scene per completed step, per account',async()=>{
    await reset()
    assert.deepEqual(friendsScenes,[53,59,60,62,61,64,63,52,49,30])
    const locked=async (headers,scene)=>{
      const before=await status(headers)
      const count=edits.length
      await send(headers,{...edit(),scene,completedFriends:friendsScenes},409)
      assert.deepEqual(await status(headers),before,'a locked scene must not reserve credit or create a job')
      assert.equal(edits.length,count,'a locked scene must not reach the image provider')
    }
    assert.deepEqual((await status(guest)).completedFriends,[])
    for(const id of friendsScenes.slice(1))await locked(guest,id)
    const wedding=await complete(guest,53)
    await send(guest,wedding,409)
    await send(guest,{action:'remove',id:wedding.id})
    await retrieve(guest,wedding.id,404)
    const fresh=await signIn('guest')
    assert.deepEqual((await status(fresh)).completedFriends,[53])
    assert.deepEqual((await status(owner)).completedFriends,[])
    await locked(owner,59)
    await complete(fresh,53)
    assert.deepEqual((await status(fresh)).completedFriends,[53])
    for(let index=1;index<friendsScenes.length;index++){
      if(index+1<friendsScenes.length)await locked(fresh,friendsScenes[index+1])
      await complete(fresh,friendsScenes[index])
      assert.deepEqual((await status(fresh)).completedFriends,friendsScenes.slice(0,index+1))
    }
    assert.equal(edits.length,11)
    assert.equal((await status(fresh)).available,145)
    assert.deepEqual((await status(owner)).completedFriends,[])
  })
  await t.test('Friends ignores pending, rejected, uncertain and reviewed attempts even after removal',async()=>{
    await reset()
    const gate=Promise.withResolvers()
    provider=()=>gate.promise
    const failed={...edit(),scene:53}
    try{
      await send(guest,failed,202)
      assert.deepEqual((await status(guest)).completedFriends,[])
      await send(guest,{...edit(),scene:59},409)
    }finally{gate.resolve(new Response('',{status:429}));await settle()}
    assert.equal((await status(guest)).jobs[0].state,'failed')
    await send(guest,{action:'remove',id:failed.id})
    await send(guest,{...edit(),scene:59},409)
    provider=()=>{throw new Error('connection lost')}
    const uncertain={...edit(),scene:53}
    await send(guest,uncertain,202)
    await settle()
    assert.deepEqual((await status(guest)).completedFriends,[])
    await send(owner,{action:'resolve',id:uncertain.id})
    await send(guest,{action:'remove',id:uncertain.id})
    assert.deepEqual((await status(guest)).completedFriends,[])
    await send(guest,{...edit(),scene:59},409)
    assert.equal(edits.length,2)
    assert.equal((await status(guest)).available,160)
  })
  await t.test('an old Vegas portrait counts once the London gap is filled and stays available in Saved',async()=>{
    await reset()
    const id=randomUUID()
    const store=vault(new Request(origin+'/api/studio',{headers:guest}))
    await db.query("insert into studio.jobs(id,principal,scene,minute,state,cost,ciphertext) values($1,'guest',60,1342,'done',5,$2)",
      [id,store.encrypt(prefix+output,id)])
    await db.exec(await readFile(relative('db/studio.sql'),'utf8'))
    assert.deepEqual((await status(guest)).completedFriends,[60])
    assert.deepEqual(await retrieve(guest,id),{id,data:prefix+output})
    await send(guest,{...edit(),scene:62},409)
    await complete(guest,53)
    await send(guest,{...edit(),scene:62},409)
    await complete(guest,59)
    await complete(guest,62)
    assert.deepEqual((await status(guest)).completedFriends,[53,59,60,62])
    assert.equal(edits.length,3)
  })
  await t.test('duplicate taps produce one edit. A new session recovers the encrypted portrait by ID',async()=>{
    await reset()
    const task = edit()
    const gate = Promise.withResolvers()
    provider = () => gate.promise
    try {
      assert.deepEqual(await send(guest,task,202),{id:task.id,state:'pending'})
      await send(guest,task,409)
      await send(guest,edit(),409)
      await retrieve(guest,task.id,404)
      assert.equal((await status(guest)).jobs[0].state,'pending')
      assert.equal((await status(owner)).available,160)
      assert.equal(edits.length,1)
      assert.deepEqual(edits[0].images.map(image=>image.image_url),[...photos,'data:image/webp;base64,'+plate.toString('base64')])
      assert.match(edits[0].prompt,/Backstreet Boys/)
      assert.match(edits[0].prompt,/Moonlight/)
    } finally {gate.resolve(success());await settle()}
    const fresh = await signIn('guest')
    const view = await status(fresh)
    assert.equal(view.available,195)
    assert.equal(view.jobs[0].cost,5)
    assert.equal(view.jobs[0].state,'done')
    assert.equal(view.jobs[0].id,task.id)
    assert.deepEqual(await retrieve(fresh,task.id),{id:task.id,data:prefix+output})
    const row = (await db.query('select ciphertext,receipt_hash from studio.jobs where id=$1',[task.id])).rows[0]
    assert.ok(row.ciphertext && !row.ciphertext.includes(output))
    assert.equal(row.receipt_hash,null)
    assert.doesNotMatch(JSON.stringify(view),/ciphertext|receipt|base64|proof/)
    assert.deepEqual((await status(owner)).jobs,[])
    await retrieve(owner,task.id,404)
    await send(owner,{action:'remove',id:task.id},404)
    await send(fresh,task,409)
    await send(fresh,{action:'remove',id:task.id})
    await retrieve(fresh,task.id,404)
    await send(fresh,task,409)
    assert.deepEqual((await status(guest)).jobs,[])
    assert.equal((await status(owner)).available,195)
    assert.equal(edits.length,1)
  })
  await t.test('only the owner controls the shared cap. One last reservation wins across both accounts',async()=>{
    await reset()
    const controls = {action:'controls',limit:40,paused:true}
    await send(guest,controls,403)
    await send(owner,{...controls,limit:2001},400)
    await send(owner,{...controls,limit:2000})
    assert.equal((await status(guest)).available,2000)
    await send(owner,controls)
    await send(guest,edit(),409)
    await send(owner,{...controls,paused:false})
    const tasks = [edit(),edit()]
    const headers = [owner,guest]
    const gate = Promise.withResolvers()
    provider = () => gate.promise
    let winner
    try {
      const attempts = await Promise.all(tasks.map((task,i)=>handle(new Request(origin+'/api/studio',{
        method:'POST',headers:headers[i],body:JSON.stringify(task)
      }),job=>pending.push(job))))
      assert.deepEqual(attempts.map(r=>r.status).sort(),[202,402])
      winner = attempts.findIndex(r=>r.status===202)
      assert.equal((await status(owner)).available,0)
      assert.equal(edits.length,1)
    } finally {gate.resolve(success());await settle()}
    assert.equal((await status(guest)).available,35)
    await retrieve(headers[winner],tasks[winner].id)
    await retrieve(headers[1-winner],tasks[winner].id,404)
    assert.equal(edits.length,1)
  })
  await t.test('lost finish acknowledgment retries only settlement. The owner can recover the result',async()=>{
    await reset()
    loseReply='finish'
    const task={...edit(),photos:photos.slice(0,1),candid:true}
    await send(owner,task,202)
    await settle()
    assert.equal(edits.length,1)
    assert.equal(edits[0].images.length,2)
    assert.match(edits[0].prompt,/candid/)
    assert.equal(writes.length,2)
    assert.deepEqual(writes[0],writes[1])
    assert.deepEqual(await retrieve(owner,task.id),{id:task.id,data:prefix+output})
    await retrieve(guest,task.id,404)
    await send(guest,{action:'remove',id:task.id},404)
    assert.equal((await status(owner)).available,195)
  })
  await t.test('lost reservation acknowledgment cannot trigger a second charge, and times out to owner review',async()=>{
    await reset()
    const task=edit()
    loseReply='reserve'
    await send(guest,task,503)
    assert.equal((await status(guest)).jobs[0].state,'pending')
    await send(guest,task,409)
    await db.exec("update studio.jobs set created=clock_timestamp()-interval '301 seconds'")
    assert.equal((await status(guest)).jobs[0].state,'unknown')
    assert.equal((await status(owner)).holds[0].id,task.id)
    await send(guest,{action:'resolve',id:task.id},403)
    await send(owner,{action:'resolve',id:task.id})
    await send(guest,task,409)
    assert.equal((await status(guest)).available,160)
    assert.equal(edits.length,0)
  })
  await t.test('confirmed rejection releases the hold. Uncertain response blocks a second request',async()=>{
    await reset()
    provider=()=>new Response('private diagnostic',{status:429})
    await send(guest,edit(),202)
    await settle()
    let account=await status(guest)
    assert.equal(account.available,200)
    assert.equal(account.jobs[0].state,'failed')
    provider=()=>{throw new Error('private diagnostic')}
    const task=edit()
    await send(guest,task,202)
    await settle()
    account=await status(guest)
    assert.equal(account.available,160)
    assert.equal(account.jobs.find(j=>j.id===task.id).state,'unknown')
    assert.ok(!('holds' in account))
    assert.doesNotMatch(JSON.stringify(account),/private diagnostic/)
    await send(guest,edit(),409)
    assert.equal(edits.length,2)
  })
  assert.deepEqual(unexpected,[])
})
