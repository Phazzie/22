import {readSession,privateJSON} from '../server/auth.js'
import {vault} from '../server/vault.js'
import {scenes} from '../lib/scenes.js'

export default {
  async fetch(request:Request) {
    if(request.method!=='GET') return privateJSON({error:'Method not allowed.'},405)
    if(!readSession(request)) return privateJSON({error:'Sign in first.'},401)
    const url=new URL(request.url)
    const feature=url.searchParams.get('feature')
    const thumb=url.searchParams.get('thumb')
    const id=thumb??url.searchParams.get('id')??url.pathname.match(/^\/sets\/(\d+)\.webp$/)?.[1]??''
    if(feature!==null ? !['coffee','juice','star','hawks','checkpoint'].includes(feature) : !/^(0|[1-9]\d?)$/.test(id)||!scenes[Number(id)])return privateJSON({error:'Unknown scene.'},404)
    try {
      const box=vault(request)
      const bytes=thumb!==null&&feature===null?await box.preview(Number(id)):await box.scene(feature??Number(id))
      return new Response(new Uint8Array(bytes),{headers:{
        'Content-Type':'image/webp','Cache-Control':'private, no-store',
        'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'
      }})
    } catch {return privateJSON({error:'This scene could not be opened.'},503)}
  }
}
