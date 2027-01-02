import {useState, useEffect, useRef} from 'react'
import {ChevronLeft, ChevronRight} from 'lucide-react'
import {drawGlobe} from '../lib/globe'
import {decode} from '../lib/compose'
import {backdrop, scenes, neighbor, globeFraming} from '../lib/scenes'

type Props = {
  scene: number, hour: number, paused: boolean, go: (scene:number) => void, openPhoto: () => void, saved: () => void
}

export default function Globe({scene, hour, paused, go, openPhoto, saved}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const touch = useRef([0, 0])
  const [plate, setPlate] = useState<HTMLImageElement | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const motion = useRef(0)
  useEffect(() => {
    let active = true
    setPlate(null)
    setFailed(false)
    decode(backdrop(scene)).then(image => {
      if (!active) return
      motion.current = performance.now() + 1100
      setPlate(image)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [scene, attempt])
  useEffect(() => {
    const node = canvas.current
    if (!node) return
    let raf = 0, last = -100
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const step = (t:number) => {
      if (t - last > 40 || !raf) {
        last = t
        drawGlobe(node, plate, hour, t / 1000, reduce ? 0 : Math.max(0, (motion.current - t) / 1250), ...globeFraming(scene), false, scene === 0)
      }
      if (!paused && !reduce && !document.hidden && plate) raf = requestAnimationFrame(step)
    }
    const wake = () => { cancelAnimationFrame(raf); raf = 0; if (!document.hidden) step(performance.now()) }
    wake()
    document.addEventListener('visibilitychange', wake)
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', wake) }
  }, [plate, hour, paused, scene])
  return <div className="orb">
    <canvas ref={canvas} width={800} height={880} aria-label={scenes[scene][0] + ' scene'} style={{opacity:plate?1:.4}}/>
    <button className="face" aria-label={failed?'Reload scene':'Choose your photo'}
      onPointerDown={e => { touch.current = [e.clientX, e.clientY] }}
      onPointerUp={e => {
        const dx = e.clientX - touch.current[0]
        if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(e.clientY - touch.current[1])) go(neighbor(scene, dx < 0 ? 1 : -1))
      }}
      onClick={e => {
        if (!e.detail || Math.abs(e.clientX - touch.current[0]) < 25) {
          if (failed) retry(n => n + 1)
          else openPhoto()
        }
      }}>{failed && 'Reload scene'}</button>
    <button className="base" aria-label="Open your collection" onClick={saved}/>
    <button className="prev" aria-label="Previous scene" onClick={() => go(neighbor(scene,-1))}><ChevronLeft/></button>
    <button className="next" aria-label="Next scene" onClick={() => go(neighbor(scene,1))}><ChevronRight/></button>
  </div>
}
