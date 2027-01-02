import {useState, useEffect, useRef} from 'react'
import {ChevronLeft, ChevronRight} from 'lucide-react'
import {drawGlobe, releaseGlobe} from '../lib/globe'
import {lightDevice} from './performance'
import {decode} from '../lib/compose'
import {backdrop, neighbor, globeFraming} from '../lib/scenes'

type Props = {
  scene: number, title:string, order:readonly number[], hour: number, paused: boolean, go: (scene:number) => void, openPhoto: () => void, saved: () => void
}

export default function Globe({scene, title, order, hour, paused, go, openPhoto, saved}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const touch = useRef([0, 0])
  const [plate, setPlate] = useState<HTMLImageElement | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const motion = useRef(0)
  const [hidden,setHidden] = useState(document.hidden)
  const suspended = lightDevice && (paused || hidden)
  useEffect(()=>{
    const change=()=>setHidden(document.hidden)
    document.addEventListener('visibilitychange',change)
    return ()=>document.removeEventListener('visibilitychange',change)
  },[])
  useEffect(() => {
    let active = true
    setPlate(null)
    setFailed(false)
    if (suspended) return
    const preview = lightDevice ? decode('/api/scene?thumb='+scene).catch(()=>{
      if(!active) return null
      return decode(backdrop(scene))
    }) : decode(backdrop(scene))
    preview.then(image => {
      if (!active) return
      motion.current = performance.now() + 1100
      setPlate(image)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [scene, attempt, suspended])
  useEffect(()=>{
    const node=canvas.current
    return ()=>{ if (node) releaseGlobe(node) }
  },[])
  useEffect(() => {
    const node = canvas.current
    if (!node) return
    if (suspended) {releaseGlobe(node); return}
    if (hidden) return
    const width=lightDevice?480:800
    if(node.width!==width || !node.height) {
      node.width=width
      node.height=width*11/10
    }
    let raf = 0, last = -100
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const step = (t:number) => {
      if (t - last > (lightDevice ? 76 : 40) || !raf) {
        last = t
        drawGlobe(node, plate, hour, t / 1000, reduce ? 0 : Math.max(0, (motion.current - t) / 1250), ...globeFraming(scene), false, scene === 0)
      }
      if (!paused && !reduce && !document.hidden && plate && (!lightDevice || t<motion.current)) raf = requestAnimationFrame(step)
    }
    step(performance.now())
    return () => cancelAnimationFrame(raf)
  }, [plate, hour, paused, scene, hidden, suspended])
  return <div className="orb">
    <canvas ref={canvas} width={lightDevice?480:800} height={lightDevice?528:880} aria-label={title + ' scene'} style={{opacity:plate?1:.4}}/>
    <button className="face" aria-label={failed?'Reload scene':'Choose your photo'}
      onPointerDown={e => { touch.current = [e.clientX, e.clientY] }}
      onPointerUp={e => {
        const dx = e.clientX - touch.current[0]
        if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(e.clientY - touch.current[1])) go(neighbor(scene, dx < 0 ? 1 : -1,order))
      }}
      onClick={e => {
        if (!e.detail || Math.abs(e.clientX - touch.current[0]) < 25) {
          if (failed) retry(n => n + 1)
          else openPhoto()
        }
      }}>{failed && 'Reload scene'}</button>
    <button className="base" aria-label="Open your collection" onClick={saved}/>
    <button className="prev" aria-label="Previous scene" onClick={() => go(neighbor(scene,-1,order))}><ChevronLeft/></button>
    <button className="next" aria-label="Next scene" onClick={() => go(neighbor(scene,1,order))}><ChevronRight/></button>
  </div>
}
