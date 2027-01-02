import {randomBytes,createHash,createCipheriv} from 'node:crypto'
export function guestFixture(invite) {
  const alphabet='0123456789ABCDEFGHJKMNPQRSTVWXYZ'
  const code=Array.from(randomBytes(20),x=>alphabet[x&31]).join('')
  const key=createHash('sha256').update('22:22/guest-code/v1/'+code).digest()
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from('22:22/guest-code/v1'))
  const bearer=createHash('sha256').update(invite).digest('base64url')
  const guest=Buffer.concat([iv,cipher.update(bearer),cipher.final(),cipher.getAuthTag()]).toString('base64')
  return {code,formatted:code.match(/.{4}/g).join('-'), envelope:{guest}}
}
