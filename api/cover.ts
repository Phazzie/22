import {publicCover} from '../server/database.js'

// This route serves only the three published showcase photos. No session
// lookup or gallery identifiers, even when a signed-in browser warms the page.
export default {
  async fetch(request:Request) {
    if(request.method!=='GET'&&request.method!=='HEAD') return new Response(null,{status:405})
    const query=new URL(request.url).searchParams
    const frame=query.get('frame')??''
    if(query.size!==1||!/^[012]$/.test(frame))return new Response(null,{status:404})
    try {
      const bytes=await publicCover(Number(frame))
      return new Response(request.method==='HEAD'?null:new Uint8Array(bytes),{headers:{
        'Content-Type':'image/webp', 'X-Content-Type-Options':'nosniff',
        'Cache-Control':'public, max-age=900, stale-while-revalidate=86400',
        'Vercel-CDN-Cache-Control':'public, s-maxage=86400, stale-while-revalidate=604800',
        'Cross-Origin-Resource-Policy':'same-origin', 'X-Robots-Tag':'noindex, noimageindex'
      }})
    }catch{return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})}
  }
}
