import { decode } from './compose'

export const hawksLines = ['Kari MFing Morrison', 'was a hawk!'] as const

// Only the clean, unlettered portrait is passed here. Never stamp a saved export.
export async function hawksPoster(data:string):Promise<string> {
  const photo = await decode(data)
  const canvas = document.createElement('canvas')
  canvas.width = photo.naturalWidth
  canvas.height = photo.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Couldn’t prepare the hockey poster. Try the clean photo.')
  ctx.drawImage(photo, 0, 0)
  ctx.scale(canvas.width / 1024, canvas.height / 1024)
  const fade = ctx.createLinearGradient(0, 673, 0, 1024)
  fade.addColorStop(0, 'rgba(10,9,14,0)')
  fade.addColorStop(.42, 'rgba(10,9,14,.76)')
  fade.addColorStop(1, '#09090e')
  ctx.fillStyle = fade
  ctx.fillRect(0, 673, 1024, 351)
  ctx.translate(512, 887)
  ctx.rotate(-.035)
  ctx.transform(1,0,-.075,1,0,0)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  const cream = '#fff1ce'
  function title(label:string, top:number, width:number, height:number, color:string, outline:string) {
    const c=ctx!
    c.save()
    c.font='900 100px Rockwell, "Roboto Slab", Georgia, "Times New Roman", serif'
    const m=c.measureText(label)
    c.translate(0,top)
    c.scale(width / m.width, height / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || 94))
    const baseline=m.actualBoundingBoxAscent || 72
    c.lineWidth=16
    c.strokeStyle='#08090c'
    c.strokeText(label,0,baseline+4)
    c.lineWidth=9
    c.strokeStyle=outline
    c.strokeText(label,0,baseline)
    c.lineWidth=2
    c.fillStyle=c.strokeStyle=color
    c.strokeText(label,0,baseline)
    c.fillText(label,0,baseline)
    c.restore()
  }
  for (const direction of [-1,1]) {
    ctx.save()
    ctx.scale(direction,1)
    for (const [i, color] of ['#ffcc50','#ab1625',cream].entries()) {
      ctx.fillStyle=color
      ctx.fillRect(311+i*13,17+i*15,144-i*13, i===1 ? 11 : 6)
    }
    ctx.restore()
  }
  title(hawksLines[0], -100, 866, 82, cream, '#350e15')
  title(hawksLines[1], -9, 572, 90, '#cf172b', cream)
  return canvas.toDataURL('image/jpeg', .96)
}
