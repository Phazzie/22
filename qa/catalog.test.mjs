import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {scenes,scenePrompt,browseOrder,popScenes,castScenes,neighbor} from '../lib/scenes.ts'

test('36 stable and reachable scenes, retaining original cast selections and eight named settings',()=>{
  assert.equal(scenes.length,36)
  assert.equal(scenes[0][0],'Moonlit meadow')
  assert.equal(browseOrder[0],35)
  assert.deepEqual([...browseOrder].sort((a,b)=>a-b),Array.from({length:36},(_,i)=>i))
  assert.deepEqual(popScenes.map(i=>scenes[i][0]),['Mean Girls','Dawson’s Creek','TRL','Backstreet Boys','Friends','Clueless','One Tree Hill','The Mighty Ducks'])
  assert.deepEqual(castScenes.map(i=>scenes[i][0]),['Mall Rats ’99','He Owns the Tree Farm','We Both Do','Bingo Getaway','Who Shook It?','Halo Repair','Sign My Face','Rare Human','Bad Counsel','The Only One'])
  const signatures=['Burn Book','Dawson and Pacey','Carson Daly','Howie Dorough','Central Perk','Cher Horowitz','elf costume','2027','River Court','Gordon Bombay']
  for (let i=26;i<36;i++) assert.ok(scenes[i][1].includes(signatures[i-26]),scenes[i][0])
  for(const name of ['Rachel','Joey'])assert.ok(scenes[30][1].includes(name),name)
  assert.doesNotMatch(scenes[30][1],/\b(?:Monica|Phoebe|Ross|Chandler)\b/)
  for(const phrase of ['Adam Banks','Kari MFing Morrison was a hawk!'])assert.ok(scenes[35][1].includes(phrase),phrase)
  for(const i of browseOrder){
    assert.equal(neighbor(neighbor(i,1),-1),i)
    if(![30,34,35].includes(i))assert.ok(readFileSync(new URL('../plates/'+i+'.bin',import.meta.url)).length>10000)
    for(const n of [1,2])for(const candid of [true,false]){
      const p=scenePrompt(i,'Twilight',candid,n)
      assert.ok(p.includes('last image is the selected scene'))
      assert.ok(p.includes(scenes[i][1])&&p.includes('Twilight'))
      assert.equal(p.includes('Images 1 and 2'),n===2)
      assert.equal(p.includes('candid'),candid)
      assert.ok(Buffer.byteLength(p)<3072)
    }
  }
})

test('protect each reviewed title, role and image from accidental substitutions', async () => {
  const {createHash} = await import('node:crypto')
  const digest=source=>createHash('sha256').update(source).digest('hex')
  const reviewed=JSON.parse(readFileSync(new URL('scene-inventory.json',import.meta.url),'utf8'))
  assert.equal(reviewed.length,scenes.length)
  for(const [i,[name,direction]] of scenes.entries()){
    const expected=reviewed[i]
    assert.equal(expected.id,i)
    assert.equal(name,expected.name,'Renamed scene '+i)
    assert.equal(digest(direction),expected.actionHash,'Recheck staging for '+name)
    if([30,34,35].includes(i)){
      const sql=readFileSync(new URL('../db/launch.sql',import.meta.url),'utf8')
      assert.ok(sql.includes("'s"+i+"'") && sql.includes(expected.fileHash),'Missing private scene or reviewed hash '+name)
      continue
    }
    assert.equal(digest(readFileSync(new URL('../plates/'+i+'.bin',import.meta.url))),expected.fileHash,'Recheck photograph for '+name)
  }
})

test('the Android entrypoint stays standalone and never ships raw gallery assets', async () => {
  const {existsSync}=await import('node:fs')
  const file=n=>new URL('../public/'+n,import.meta.url)
  const manifest=JSON.parse(readFileSync(file('manifest.webmanifest'),'utf8'))
  assert.equal(manifest.display,'standalone')
  assert.equal(manifest.start_url,'/')
  assert.equal(manifest.scope,'/')
  for(const side of [192,512]){
    const icon=manifest.icons.find(i=>i.sizes===side+'x'+side && i.purpose==='any')
    const png=readFileSync(file(icon.src.slice(1)))
    assert.equal(png.readUInt32BE(16),side)
    assert.equal(png.readUInt32BE(20),side)
  }
  assert.ok(!existsSync(file('sets')))
  assert.ok(!existsSync(file('segment')))
  const sw=readFileSync(file('sw.js'),'utf8')
  assert.ok(!sw.includes('/api/')&&!sw.includes('/sets/'))
})
