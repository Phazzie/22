import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {lines,tagline} from '../lib/lines.ts'
import {sceneNotes} from '../lib/sceneNotes.ts'
import {scenes,scenePrompt,browseOrder,popScenes,castScenes,neighbor,retiredScenes,newScenes,treeHillScenes,reactionScenes,weddingScenes,friendsScenes,friendsClues,friendsProgress} from '../lib/scenes.ts'

test('70 permanent scene IDs, 62 playable, 34 new including 15 reactions and no retired scenes in navigation',()=>{
  assert.equal(scenes.length,70)
  assert.equal(sceneNotes.length,70)
  assert.equal(browseOrder.length,62)
  assert.deepEqual(retiredScenes,[2,3,4,6,9,10,11,13])
  assert.deepEqual(treeHillScenes,[65,57,36,37,38,39,34])
  assert.deepEqual([...newScenes].sort((a,b)=>a-b),Array.from({length:34},(_,i)=>i+36))
  assert.equal(scenes[0][0],'Moonlit meadow')
  assert.equal(browseOrder[3],35)
  assert.deepEqual([...browseOrder,...retiredScenes].sort((a,b)=>a-b),Array.from({length:70},(_,i)=>i))
  assert.equal(popScenes.length,42)
  assert.deepEqual(popScenes.filter(i=>i<36).sort((a,b)=>a-b).map(i=>scenes[i][0]),['Mean Girls','Dawson’s Creek','TRL','Backstreet Boys','Friends','Clueless','One Tree Hill','The Mighty Ducks'])
  assert.deepEqual(castScenes.map(i=>scenes[i][0]),['Mall Rats ’99','He Owns the Tree Farm','We Both Do','Bingo Getaway','Who Shook It?','Halo Repair','Sign My Face','Rare Human','Bad Counsel','The Only One'])
  const signatures=['Burn Book','Dawson and Pacey','Carson Daly','Howie Dorough','Central Perk','Cher Horowitz','elf costume','2027','River Court','Gordon Bombay']
  for (let i=26;i<36;i++) assert.ok(scenes[i][1].includes(signatures[i-26]),scenes[i][0])
  for(const name of ['Rachel','Joey'])assert.ok(scenes[30][1].includes(name),name)
  assert.doesNotMatch(scenes[30][1],/\b(?:Monica|Phoebe|Ross|Chandler)\b/)
  for(const phrase of ['Adam Banks','Kari MFing Morrison was a hawk!'])assert.ok(scenes[35][1].includes(phrase),phrase)
  for (const id of popScenes){
    assert.ok(sceneNotes[id].length>12)
    if(id!==35)assert.match(tagline(id),/Kari/)
    assert.ok(scenePrompt(id,'Twilight').includes('uncaptioned'))
  }
  assert.equal(Object.keys(lines).length,41)
  assert.equal(new Set(Object.keys(lines).map(n=>tagline(Number(n)))).size,41)
  assert.deepEqual([...reactionScenes].sort((a,b)=>a-b),[52,53,54,55,56,57,58,59,60,61,62,63,64,65,66])
  assert.deepEqual(weddingScenes,[53,59,60])
  assert.deepEqual(friendsScenes.slice(0,3),weddingScenes)
  assert.deepEqual(browseOrder.slice(0,3),weddingScenes)
  assert.deepEqual([...friendsScenes].sort((a,b)=>a-b),scenes.flatMap(([name],i)=>/^Friends(?: · |$)/.test(name)?[i]:[]))
  assert.equal(tagline(53),'I, Ross, take thee… Kari MFing Morrison.')
  assert.equal(tagline(59),'Kari caught the bouquet. Emily was aiming.')
  assert.ok(scenes[59][1].includes('Emily')&&scenes[59][1].includes('Rachel Green'))
  assert.ok(scenes[60][1].includes('Ross Geller')&&scenes[60][1].includes('Rachel Green'))
  const highlights=['red F','vows','candy canes','*NSYNC','Alaïa','BROS OVER CLOTHES','cerulean','bouquet','neon heart','elevator','Paris job','pager','Monica Geller','pointing','365 letters']
  for(const [offset,prop] of highlights.entries()){
    const id=52+offset
    assert.ok(scenes[id][1].includes(prop),prop)
    assert.ok(scenePrompt(id,'Sunset').includes('expression of each supporting character'))
    if(id<54)assert.match(scenes[id][1],/Rachel Green/)
  }
  for(const i of browseOrder){
    assert.equal(neighbor(neighbor(i,1),-1),i)
    if(![30,34,35,69].includes(i))assert.ok(readFileSync(new URL('../plates/'+i+'.bin',import.meta.url)).length>10000)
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

test('Scream is a standalone portrait at every stage of Friends',()=>{
  const id=69
  assert.match(scenes[id][0],/^Scream\b/i)
  for(const word of [/\bKari\b/i,/\bGhostface\b/i,/\bterrified\b/i])assert.match(scenes[id][1],word)
  assert.ok(popScenes.includes(id) && newScenes.includes(id))
  assert.ok(!friendsScenes.includes(id))
  for(let i=0;i<=friendsScenes.length;i++){
    const {canPlay,playable}=friendsProgress(friendsScenes.slice(0,i))
    assert.ok(canPlay(id) && playable.includes(id))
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
    if(i>=36&&i!==69)assert.equal(digest(readFileSync(new URL('../plates/thumb-'+i+'.bin',import.meta.url))),expected.previewHash,'Recheck preview for '+name)
    if([30,34,35,69].includes(i)){
      const sql=readFileSync(new URL('../db/launch.sql',import.meta.url),'utf8')
      assert.match(sql,/count\(\*\)\s*=\s*10\b/i)
      const hashes=[['s'+i,expected.fileHash]]
      if(i===69)hashes.push(['t69',expected.previewHash])
      for(const [slug,hash] of hashes){
        assert.match(hash,/^[0-9a-f]{64}$/)
        assert.match(sql,new RegExp("when\\s+'"+slug+"'\\s+then[^\\n]*'"+hash+"'",'i'),'Missing private asset or reviewed hash '+slug)
      }
      continue
    }
    assert.equal(digest(readFileSync(new URL('../plates/'+i+'.bin',import.meta.url))),expected.fileHash,'Recheck photograph for '+name)
  }
})

test('the Android entrypoint stays standalone and never ships raw gallery assets', async () => {
  const {existsSync}=await import('node:fs')
  const file=n=>new URL('../public/'+n,import.meta.url)
  const manifest=JSON.parse(readFileSync(file('manifest.webmanifest'),'utf8'))
  assert.equal(manifest.name,'Studio 22')
  assert.equal(manifest.short_name,'Studio 22')
  assert.equal(manifest.id,'/')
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

test('wedding starts the same sequence in SQL, on the shelf and in globe navigation',()=>{
  const sql=readFileSync(new URL('../db/studio.sql',import.meta.url),'utf8')
  assert.ok(sql.includes('friends constant integer[] := array['+friendsScenes.join(',')+']'))
  assert.equal(friendsScenes[0],53)
  for (let i=0;i<=friendsScenes.length;i++){
    const {next,step,playable,canPlay}=friendsProgress(friendsScenes.slice(0,i))
    assert.equal(next,friendsScenes[i])
    assert.equal(step,i)
    for(const [n,scene] of friendsScenes.entries()){
      assert.ok(friendsClues[scene]?.[1])
      assert.equal(canPlay(scene),n<=i)
    }
    for(const id of playable){
      assert.equal(neighbor(neighbor(id,1,playable),-1,playable),id)
    }
  }
  assert.equal(friendsProgress([60,60,59]).next,53)
  assert.equal(friendsProgress([60,60,59,53]).next,62)
  assert.match(scenes[66][1],/Kari Morrison, the woman Noah Calhoun wrote all 365 letters to/)
  assert.match(tagline(66),/talking to Kari/)
  assert.match(scenes[67][1],/officer of the deck on USS Nevada/)
  assert.match(scenes[68][1],/gunner.*anti-aircraft/)
})
