import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {scenes,scenePrompt,browseOrder,popScenes,castScenes,neighbor} from '../lib/scenes.ts'

test('34 stable and reachable scenes, retaining original cast selections and six named settings',()=>{
  assert.equal(scenes.length,34)
  assert.deepEqual([...browseOrder].sort((a,b)=>a-b),Array.from({length:34},(_,i)=>i))
  assert.deepEqual(popScenes.map(i=>scenes[i][0]),['Mean Girls','Dawson’s Creek','TRL','Backstreet Boys','Friends','Clueless'])
  assert.deepEqual(castScenes.map(i=>scenes[i][0]),['Mall Rats ’99','He Owns the Tree Farm','We Both Do','Bingo Getaway','Who Shook It?','Halo Repair','Sign My Face','Rare Human','Bad Counsel','The Only One'])
  const signatures=['Burn Book','Dawson and Pacey','Carson Daly','Howie Dorough','Central Perk','Cher Horowitz','elf costume','2027']
  for (let i=26;i<34;i++) assert.ok(scenes[i][1].includes(signatures[i-26]))
  for(const i of browseOrder){
    assert.equal(neighbor(neighbor(i,1),-1),i)
    assert.ok(readFileSync(new URL('../plates/'+i+'.bin',import.meta.url)).length>10000)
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
