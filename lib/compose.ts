import { decode, drawGlobe } from './globe'
import { hawksCanvas } from './hawks'

export {decode}

// Prepare a separate export without changing the stored portrait.
export async function asGlobe(data: string, hour: number, scene?:number) {
  const canvas = document.createElement('canvas')
  try {
    canvas.width = 1200
    canvas.height = 1320
    const context = canvas.getContext('2d')
    if (!context) throw Error('Couldn’t prepare the globe. Try the clean photo.')
    const photo = await decode(data)
    const image = scene === 35 ? hawksCanvas(photo, 'globe') : photo
    drawGlobe(canvas, image, hour, 3, .08, 1, 0, 0, true, scene === 0)
    context.globalCompositeOperation = 'destination-over'
    context.fillStyle = '#030407'
    context.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', .96)
  } finally {
    canvas.width = canvas.height = 0
  }
}
