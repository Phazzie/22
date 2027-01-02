import {stat} from 'node:fs/promises'
import {configured} from '../server/auth.js'
import {healthy} from '../server/database.js'
import {bundledPreviewPath,launchSceneIds} from '../server/vault.js'
import {browseOrder,scenes} from '../lib/scenes.js'
const available=(path:string)=>stat(path).then(s=>s.isFile()&&s.size>100).catch(()=>false)
let check:Promise<boolean|null>|undefined
let expires=0
async function model(key:string) {
  try{
    const r=await fetch('https://api.openai.com/v1/models/gpt-image-2.6-sunburst',{
      headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(5000),redirect:'error'
    })
    if(r.status===403||r.status===404) return null
    if(!r.ok)return false
    return (await r.json()).id==='gpt-image-2.6-sunburst'
  }catch{return null}
}
export default {
  async fetch(request:Request) {
    if(request.method!=='GET')return new Response(null,{status:405})
    const key=process.env.OPENAI_API_KEY?.trim()
    if(!check||expires<Date.now()){
      check=key?model(key):Promise.resolve(false)
      expires=Date.now()+300000
    }
    const previewPaths=scenes.map((_,i)=>bundledPreviewPath(i)).filter((path):path is string=>path!==null)
    const [database,images,previews,modelVisible]=await Promise.all([healthy().catch(()=>false),
      Promise.all(scenes.map((_,i)=>launchSceneIds.includes(i)?true:available(process.cwd()+'/plates/'+i+'.bin'))),
      Promise.all(previewPaths.map(available)),
      check])
    const files=images.filter(Boolean).length-(database?0:launchSceneIds.length)
    const bundledPreviews=previews.filter(Boolean).length
    const result={database,files,scenes:scenes.length,visible:browseOrder.length,bundledPreviews,privateAccess:configured(),keyConfigured:!!key,modelVisible}
    return Response.json(result,{status:database&&files===scenes.length&&bundledPreviews===previewPaths.length&&configured()&&key&&modelVisible!==false?200:503,
      headers:{'Cache-Control':'public, max-age=30, s-maxage=120'}})
  }
}
