import {useEffect, useRef} from 'react'
import {lightDevice} from './performance'

const tau = 2 * Math.PI
const clamp = (v:number) => Math.max(0, Math.min(1, v))

// The glass in the square photograph is slightly left of center.
const cx = 611, cy = 558, radius = 535, floor = .793

function light(color:string, star=false) {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 64
  const g = sprite.getContext('2d')!
  const glow = g.createRadialGradient(32,32,0,32,32,32)
  glow.addColorStop(0,'#fff')
  glow.addColorStop(star?.08:.19,color)
  glow.addColorStop(star?.22:.34,color+'66')
  glow.addColorStop(1,color+'00')
  g.fillStyle = glow
  g.fillRect(0,0,64,64)
  if (star) {
    g.fillStyle = '#fffefa'
    g.beginPath()
    for (let i=0;i<8;i++) {
      const a = i*tau/8, r = i%2 ? 2.2 : 32
      g.lineTo(32 + r*Math.cos(a),32 + r*Math.sin(a))
    }
    g.fill()
  }
  return sprite
}

// Attenuate background flakes over the three faces, including the magnified eye.
function clearance(x:number,y:number) {
  const top = ((x-625)/156)**2 + ((y-285)/119)**2
  const left = ((x-405)/163)**2 + ((y-543)/135)**2
  const right = ((x-864)/205)**2 + ((y-599)/156)**2
  return clamp((Math.min(top,left,right)-.59)*1.45)
}

export default function Snow({burst=0,portrait=false,paused=false}:{burst?:number,portrait?:boolean,paused?:boolean}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const shake = useRef<()=>void>(()=>{})
  useEffect(()=>{
    const node = canvas.current
    if (paused) return
    const ctx = node?.getContext('2d')
    if (!node || !ctx) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const small = lightDevice || navigator.hardwareConcurrency <= 4
    const lights = ['#ecf7ff','#ffb532','#ff304e'].map(color=>light(color))
    const glints = ['#ffeab0','#ff5477','#d0edff'].map(color=>light(color,true))
    const rand = Math.random
    const flakes = Array.from({length:lightDevice?72:small?110:176},(_,i)=>{
      // Each flake orbits at a different depth and can only rise to its own glass ceiling.
      const r = Math.sqrt(.04+rand()*.91)
      const h = Math.sqrt(1-r*r), bottom = Math.min(h,floor)
      const phase = rand()*tau, kind = i%6===0 ? (i%12 ? 1 : 2) : 0
      return {r, h, bottom, phase, kind, angle:rand()*tau,
        y:i%3===0 ? bottom-rand()*.14 : (h+bottom)*rand()-h,
        vy:0, fall:.11+rand()*.22, size:10+rand()**2*21,
        spin:.75+rand()*.75, lift:1.6+rand()*1.8}
    })
    let frame=0, last=0, time=0, wind=0, visible=true
    function draw(dt:number) {
      time+=dt
      wind*=Math.exp(-1.45*dt)
      ctx!.clearRect(0,0,1254,1254)
      ctx!.save()
      ctx!.beginPath()
      ctx!.arc(cx,cy,radius,0,tau)
      ctx!.clip()
      ctx!.beginPath()
      ctx!.rect(0,0,1254,cy+radius*floor)
      ctx!.clip()
      ctx!.globalCompositeOperation='lighter'
      const drag=Math.exp(-2.3*dt)
      for (const f of flakes) {
        f.vy=f.fall+(f.vy-f.fall)*drag
        f.y+=f.vy*dt
        if (f.y < -f.h) { f.y=-f.h; f.vy*=-.22 }
        if (f.y > f.bottom) { f.y=-f.h; f.vy=f.fall*.5 }
        f.angle+=dt*(wind*f.spin + .15*Math.sin(time*1.3+f.phase))
        const z=f.r*Math.sin(f.angle)
        const x=cx+radius*f.r*Math.cos(f.angle), y=cy+radius*f.y
        const clear=portrait?clamp((((x-610)/278)**2+((y-450)/254)**2-.78)*1.9):clearance(x,y)
        const fade=clamp((f.y+f.h)*10)*clamp((f.bottom-f.y)*14)
        const alpha=fade*(clear+(1-clear)*clamp(z)*.35)*(.68+.29*z)
        if (alpha<.025) continue
        const size=f.size*(1+.52*z)
        ctx!.globalAlpha=alpha*(.88+.12*Math.sin(time*4+f.phase))
        ctx!.drawImage(lights[f.kind],x-size/2,y-size/2,size,size)
      }
      // Sparks travel along the inner rim and dip behind the snow at the base.
      for(let i=0;i<7;i++) {
        const a=time*(.18+.025*i)+tau*i/7+wind*.14
        const x=cx+radius*.965*Math.cos(a), y=cy+radius*.965*Math.sin(a)
        const pulse=(.5+.5*Math.sin(time*3.3+i*4.5))**5
        const size=28+54*pulse+6*wind
        ctx!.globalAlpha=clamp((cy+radius*floor-y)/50)*(.25+.73*pulse)
        ctx!.drawImage(glints[i%3],x-size/2,y-size/2,size,size)
      }
      ctx!.restore()
    }
    function tick(t:number) {
      const fps=wind>.14 ? (small?24:30) : (small?12:18)
      if (!last || t-last>=1000/fps-1) {
        draw(last ? Math.min(.09,(t-last)/1000) : 0)
        last=t
      }
      frame=requestAnimationFrame(tick)
    }
    function resume() {
      cancelAnimationFrame(frame)
      last=0
      if (!visible || document.hidden) return
      if (reduced.matches) draw(0)
      else frame=requestAnimationFrame(tick)
    }
    function size() {
      // Only the transparent particle overlay scales down. The photograph
      // and exported portraits retain their original resolution.
      const dpr=Math.min(lightDevice?1.5:2,devicePixelRatio||1)
      const side=Math.min(lightDevice?512:900,Math.max(1,Math.round(node!.clientWidth*dpr)))
      if(node!.width!==side || node!.height!==side)node!.width=node!.height=side
      ctx!.setTransform(side/1254,0,0,side/1254,0,0)
      draw(0)
    }
    shake.current=()=>{
      if (reduced.matches) return
      wind=4.3
      for (const f of flakes) f.vy=-f.lift*(.6+.4*rand())
    }
    const resize=new ResizeObserver(size)
    resize.observe(node)
    const view=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting; resume()})
    view.observe(node)
    reduced.addEventListener('change',resume)
    document.addEventListener('visibilitychange',resume)
    size()
    resume()
    return ()=>{
      shake.current=()=>{}
      cancelAnimationFrame(frame)
      resize.disconnect()
      view.disconnect()
      reduced.removeEventListener('change',resume)
      document.removeEventListener('visibilitychange',resume)
    }
  },[portrait,paused])
  useEffect(()=>{shake.current()},[burst])
  return <canvas ref={canvas} aria-hidden="true"
    style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'}}/>
}
