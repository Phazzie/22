import {randomBytes} from 'node:crypto'
import {waitUntil} from '@vercel/functions'
import {privateJSON,requireStudio} from '../server/auth.js'
import {rpc,StorageError} from '../server/database.js'
import {vault} from '../server/vault.js'
import {lightFor} from '../lib/studio.js'
import {browseOrder,scenePrompt} from '../lib/scenes.js'
import {renderPortrait,validateInputs,ProviderError,reserveCents} from '../lib/provider.js'

const validId=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s)
const invalid=()=>privateJSON({error:'Check the selected photos, scene and time.'},400)
async function input(request:Request){
  const max=4_100_000
  if(!request.body||Number(request.headers.get('content-length'))>max) return null
  const reader=request.body.getReader()
  const chunks:Uint8Array[]=[]
  let size=0
  try{
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.length
      if(size>max){await reader.cancel();return null}
      chunks.push(value)
    }
    const obj=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
    return obj&&typeof obj==='object'&&!Array.isArray(obj)?obj:null
  }catch{return null}finally{reader.releaseLock()}
}

async function finish(store:ReturnType<typeof vault>,key:string,id:string,receipt:string,photos:string[],prompt:string,plate:Buffer) {
  let settlement:Record<string,unknown>
  try {
    const result=await renderPortrait(key,photos,prompt,plate)
    settlement={state:'done',cost:Math.max(1,result.costCents),data:store.encrypt(result.data,id)}
  } catch(e) {
    const certain=e instanceof ProviderError&&!e.uncertain
    settlement={state:certain?'failed':'unknown',cost:certain?0:reserveCents,
      reason:e instanceof ProviderError?e.message:'The photo service did not confirm this request. Ask the owner to review it.'}
  }
  // Retry only the write of this exact outcome. Never re-run a paid edit.
  for(let attempt=0;attempt<3;attempt++){
    try {await rpc(store.proof,'finish',{id,receipt,...settlement});return}
    catch(e){
      if(e instanceof StorageError&&e.status<500) return
      if(attempt<2) await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)))
    }
  }
  // A lost write transitions to an unknown hold on next status, with no automatic retry.
}

export async function handle(request:Request, defer:(job:Promise<void>)=>void=waitUntil){
  const session=requireStudio(request)
  if(session instanceof Response)return session
  try{
    const store=vault(request)
    const url=new URL(request.url)
    const key=process.env.OPENAI_API_KEY?.trim()
    if(request.method==='GET'){
      if(!url.search){
        const status=await rpc(store.proof,'status')
        if(status.admin!==session.admin)throw new StorageError()
        return privateJSON({...status,connected:!!key})
      }
      const id=url.searchParams.get('id')
      if(!validId(id)||url.searchParams.size!==1)return invalid()
      const result=await rpc(store.proof,'retrieve',{id})
      return privateJSON({id,data:store.decrypt(result.data,id)})
    }
    if(url.search)return invalid()
    const body=await input(request)
    if(!body)return invalid()
    const {action,id,scene,minute,photos,candid,confirmed,limit,paused}=body
    if(action==='controls'||action==='resolve'){
      if(!session.admin)return privateJSON({error:'Owner access required.'},403)
      if(action==='controls'){
        if(!Number.isInteger(limit)||limit<0||limit>2000||typeof paused!=='boolean')return invalid()
        return privateJSON(await rpc(store.proof,'controls',{limit,paused}))
      }
      if(!validId(id))return invalid()
      return privateJSON(await rpc(store.proof,'resolve',{id}))
    }
    if(!validId(id))return invalid()
    if(action==='remove')return privateJSON(await rpc(store.proof,'remove',{id}))
    // A retired ID can still be in a saved portrait or a request from an older tab.
    if(action!=='generate'||confirmed!==true||typeof candid!=='boolean'||!Number.isSafeInteger(scene)||!browseOrder.some(id=>id===scene)
       ||!Number.isSafeInteger(minute)||minute<0||minute>=1440||!validateInputs(photos)
       ||photos[0]===photos[1])return invalid()
    if(!key)return privateJSON({error:'Photo generation needs a server key.'},503)
    const plate=await store.scene(scene)
    const prompt=scenePrompt(scene,lightFor(minute/60),candid,photos.length)
    const receipt=randomBytes(32).toString('base64url')
    await rpc(store.proof,'reserve',{id,scene,minute,receipt})
    defer(finish(store,key,id,receipt,photos,prompt,plate))
    return privateJSON({id,state:'pending'},202)
  }catch(e){
    if(e instanceof StorageError)return privateJSON({error:e.message},e.status)
    return privateJSON({error:'The studio couldn’t finish this step. Check Saved before trying again.'},503)
  }
}
export default {fetch:(request:Request)=>handle(request)}
