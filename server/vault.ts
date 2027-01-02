import {launchArt,previewBytes} from './database.js'
import {createCipheriv, createDecipheriv, createHash, randomBytes} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import wraps from './wraps.json' with {type:'json'}
import {scenes} from '../lib/scenes.js'
import {readSession} from './auth.js'

export const launchSceneIds=[30,34,35,69]
// Caller ID uses the private artwork store for both resolutions.
export const bundledPreviewPath=(id:number)=>id>=36&&id!==69?process.cwd()+'/plates/thumb-'+id+'.bin':null

function derive(label:string, secret:string) {
  return createHash('sha256').update('22:22/v1/'+label+'/'+secret).digest()
}
export function seal(plain:Uint8Array, key:Buffer, label:string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from(label))
  return Buffer.concat([iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()])
}
function unseal(input:Buffer, key:Buffer, label:string) {
  const cipher = createDecipheriv('aes-256-gcm',key,input.subarray(0,12))
  cipher.setAuthTag(input.subarray(-16))
  cipher.setAAD(Buffer.from(label))
  return Buffer.concat([cipher.update(input.subarray(12,-16)),cipher.final()])
}
export function vault(request:Request) {
  const session=readSession(request)
  if(!session) throw Error('Please sign in.')
  const cookie=request.headers.get('cookie')!.split(';').map(part=>part.trim()).find(v=>v.startsWith('__Host-studio22='))!.split('=')[1]
  const role=session.admin?'owner':'guest'
  const packed=unseal(Buffer.from(wraps[role],'base64'),derive('wrap',cookie),role)
  const gallery=derive('gallery',cookie)
  return {
    proof:packed.subarray(32).toString('base64url'),
    async preview(id:number) {
      if(!Number.isSafeInteger(id)||!scenes[id]) throw Error('Invalid scene')
      const file=bundledPreviewPath(id)
      const proof=packed.subarray(32).toString('base64url')
      const data=file ? await readFile(file) : id===69 ? await launchArt(proof,'t69') : await previewBytes(proof,id)
      return unseal(data,packed.subarray(0,32),'preview/'+id)
    },
    async scene(i:number|string) {
      if(typeof i==='number' ? !Number.isSafeInteger(i)||!scenes[i] : !['coffee','juice','star','hawks','checkpoint'].includes(i)) throw Error('Invalid scene')
      const slug=typeof i==='string'?i:(launchSceneIds.includes(i)?'s'+i:null)
      const bytes=slug?await launchArt(packed.subarray(32).toString('base64url'),slug):await readFile(process.cwd()+'/plates/'+i+'.bin')
      return unseal(bytes,packed.subarray(0,32),'scene/'+i)
    },
    encrypt:(image:string,id:string)=>seal(Buffer.from(image,'ascii'),gallery,id).toString('base64'),
    decrypt:(encoded:string,id:string)=>unseal(Buffer.from(encoded,'base64'),gallery,id).toString('ascii')
  }
}
