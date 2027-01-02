import { decode, drawGlobe, releaseGlobe } from './globe'
import { lines } from './lines'
import { lettered, posterFonts } from './poster'
import { hawksCanvas } from './hawks'
import { globeFraming } from './scenes'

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
    const poster = scene !== undefined && lines[scene]
    if(poster)await posterFonts()
    const image = scene === 35 ? hawksCanvas(photo, 'globe') :
      poster ? lettered(photo,scene!,true) : photo
    try {
      drawGlobe(canvas, image, hour, 3, .08, ...globeFraming(scene), true, scene === 0)
    } finally {
      if(image instanceof HTMLCanvasElement) image.width=image.height=0
    }
    context.globalCompositeOperation = 'destination-over'
    context.fillStyle = '#030407'
    context.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', .96)
  } finally {
    releaseGlobe(canvas)
  }
}
