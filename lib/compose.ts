import { drawGlobe } from './globe'

export async function decode(url: string) {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch {
    throw Error('Couldn’t open that picture. Try another photo or scene.')
  }
  return image
}

// The globe is an optional export only. The clean download is the exact AI response.
export async function asGlobe(data: string, hour: number, scene?:number) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 1320
  const context = canvas.getContext('2d')
  if (!context) throw Error('Couldn’t prepare the globe. Try the clean photo.')
  drawGlobe(canvas, await decode(data), hour, 3, .08, 1, 0, 0, true, scene === 0)
  context.globalCompositeOperation = 'destination-over'
  context.fillStyle = '#030407'
  context.fillRect(0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', .96)
}
