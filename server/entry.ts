import { createHash, createDecipheriv } from 'node:crypto'
import envelope from './entry.json' with {type:'json'}

// A 100-bit human-readable guest invitation wraps the existing random
// 256-bit bearer. It never changes the account, encryption key, or scope.
// A short numeric or user-selected PIN must never be used with this design.
export function normalizeCode(input:string):string {
  const code=input.replace(/[\s-]/g,'').toUpperCase().replace(/O/g,'0').replace(/[IL]/g,'1')
  return /^[0-9A-HJKMNP-TV-Z]{20}$/.test(code)?code:''
}
export function openGuestCode(input:string):string|null {
  const code=normalizeCode(input)
  if(!code) return null
  try {
    const bytes=Buffer.from(envelope.guest,'base64')
    if(bytes.length!==71)return null
    const key=createHash('sha256').update('22:22/guest-code/v1/'+code).digest()
    const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
    cipher.setAAD(Buffer.from('22:22/guest-code/v1'))
    cipher.setAuthTag(bytes.subarray(-16))
    const bearer=Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8')
    return /^[a-zA-Z0-9_-]{43}$/.test(bearer)?bearer:null
  } catch {return null}
}
