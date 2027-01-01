import {createCipheriv, createDecipheriv, createHash, randomBytes} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import wraps from './wraps.json' with {type:'json'}
import {readSession} from './auth.ts'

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
    async scene(i:number) {
      if(!Number.isSafeInteger(i)||i<0||i>33) throw Error('Invalid scene')
      const bytes=await readFile(process.cwd()+'/plates/'+i+'.bin')
      return unseal(bytes,packed.subarray(0,32),'scene/'+i)
    },
    encrypt:(image:string,id:string)=>seal(Buffer.from(image,'ascii'),gallery,id).toString('base64'),
    decrypt:(encoded:string,id:string)=>unseal(Buffer.from(encoded,'base64'),gallery,id).toString('ascii')
  }
}
