// The Supabase publishable key identifies the project only. It grants no table access.
// Gallery and private artwork RPCs also require a high-entropy role proof.
const endpoint = 'https://jcwwyxxpzznkqvgxrsst.supabase.co/rest/v1/rpc/'
const publishable = 'sb_publishable_TANxcphnW2dDnRD8_D4wGg_UzaGV86M'
export class StorageError extends Error {
  status:number
  constructor(message='Can’t reach your private gallery. Please check Saved again.', status=503) {
    super(message)
    this.status=status
  }
}
async function post(name:string,body:object) {
  try {
    const res=await fetch(endpoint+name, {
      method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(14000),
      headers:{apikey:publishable,'content-type':'application/json'},
      body:JSON.stringify(body)
    })
    if(res.ok) return await res.json()
  } catch { /* Never forward provider errors, tokens or stored values. */ }
  throw new StorageError()
}
export async function healthy() {
  return (await Promise.all([post('studio22_health',{}),post('studio22_launch_ready',{})])).every(v=>v===true)
}
export async function rpc(proof:string,op:string,args:Record<string,unknown>={}) {
  const data=await post('studio22',{proof,op,args})
  if(!data || typeof data!=='object' || Array.isArray(data)) throw new StorageError()
  if(data.error) throw new StorageError(data.error,Number.isInteger(data.code)&&data.code>=400&&data.code<600?data.code:503)
  if(op==='status') {
    if(typeof data.admin!=='boolean'||typeof data.paused!=='boolean'||!Array.isArray(data.jobs)
      ||data.price!==40||!Number.isSafeInteger(data.available)||!Number.isSafeInteger(data.limit)) throw new StorageError()
  } else if(op==='retrieve') {
    if(data.id!==args.id||typeof data.data!=='string') throw new StorageError()
  } else if(data.ok!==true) throw new StorageError()
  return data
}

export async function openDoor(candidate:string) {
  return post('studio22_open',{candidate})
}

export async function launchArt(proof:string,slug:string) {
  const data=await post('studio22_art',{proof,slug})
  if(typeof data!=='string'||data.length>800000) throw new StorageError()
  return Buffer.from(data,'base64')
}

export async function publicCover(frame:number) {
  const data=await post('studio22_cover',{frame_number:frame})
  if(typeof data!=='string'||data.length>450000)throw new StorageError()
  const bytes=Buffer.from(data,'base64')
  if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw new StorageError()
  return bytes
}

export async function previewBytes(proof:string,id:number) {
  const data=await post('studio22_preview',{proof,scene_number:id})
  if(typeof data!=='string'||data.length>180000)throw new StorageError()
  return Buffer.from(data,'base64')
}
