import {scrypt,createDecipheriv} from 'node:crypto'
import {promisify} from 'node:util'
import {openDoor} from './database.js'
const stretch=promisify(scrypt)
// The two halves have separate purposes. The wrapping key stays on the server.
// The database only checks a digest of the proof and rate limits attempts.
export async function unlock(value:string) {
  const secret=await stretch(value,'studio22:entry:6c7fe47d69828eba',64) as Buffer
  const reply=await openDoor(secret.subarray(32).toString('hex'))
  if(reply?.code===429||reply?.code===401) return {code:reply.code}
  if(typeof reply?.envelope!=='string') throw Error('Access temporarily unavailable')
  const bytes=Buffer.from(reply.envelope,'base64')
  if(bytes.length!==71) throw Error('Invalid envelope')
  const cipher=createDecipheriv('aes-256-gcm',secret.subarray(0,32),bytes.subarray(0,12))
  cipher.setAAD(Buffer.from('22:22/entry/private'))
  cipher.setAuthTag(bytes.subarray(-16))
  const bearer=Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8')
  return {bearer}
}
