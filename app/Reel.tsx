import {useCallback, useEffect, useRef, useState} from 'react'
import {SkipForward} from 'lucide-react'
import {lightDevice} from './performance'
import './reel.css'

export default function Reel({active,loadStrip,onDone}:{active:boolean,loadStrip:boolean,onDone:()=>void}) {
  const root=useRef<HTMLElement>(null)
  const finished=useRef(false)
  const done=useRef(onDone)
  const [take,setTake]=useState<'waiting'|'full'|'portrait'>('waiting')
  useEffect(()=>{done.current=onDone},[onDone])
  const finish=useCallback(()=>{
    if (finished.current) return
    finished.current=true
    done.current()
  },[])

  useEffect(()=>{
    // Download in parallel with the globe, but start the cut only once it exits.
    if(!active)return
    const node=root.current!
    node.querySelector('button')?.focus({preventScroll:true})
    const images=Array.from(node.querySelectorAll('img'))
    const hero=node.querySelector<HTMLImageElement>('.reel-star')!
    let settled=false
    // Decode the actual private images in place. A slow archive frame should
    // never strand the user, or flash a broken image over the portrait.
    const ready=()=>{
      if(settled||finished.current)return
      settled=true
      const loaded=(im:HTMLImageElement)=>im.complete&&im.naturalWidth>0
      if(!loaded(hero)){finish();return}
      setTake(images.every(loaded)?'full':'portrait')
    }
    // On small phones the two archive shots are optional if still loading.
    // Never wait for their network round trips once the star is ready.
    const timeout=window.setTimeout(ready,lightDevice?1600:6500)
    const frames=lightDevice ? [hero] : images
    void Promise.allSettled(frames.map(im=>im.decode())).then(ready)
    const close=()=>{if(document.hidden)finish()}
    document.addEventListener('visibilitychange',close)
    return ()=>{
      settled=true
      clearTimeout(timeout)
      document.removeEventListener('visibilitychange',close)
    }
  },[active,finish])
  useEffect(()=>{
    if(take==='waiting')return
    const timer=window.setTimeout(finish,take==='full'?3400:2400)
    return ()=>clearTimeout(timer)
  },[take,finish])

  return <section ref={root} style={active?undefined:{display:'none'}} className={'kari-reel reel-'+take} role="dialog"
    aria-modal="true" aria-label="Kari MFing Morrison"
    onKeyDown={e=>{
      if(e.key==='Escape')finish()
      if(e.key==='Tab')e.preventDefault()
    }}>
    <button type="button" className="reel-skip" onClick={finish}>
      Skip <SkipForward size={15} aria-hidden="true"/>
    </button>
    <div className="reel-clock studioBrand" aria-hidden="true">Studio <span>22</span></div>
    <div className="reel-stage">
      <div className="reel-poster">
        <div className="reel-photo">
          <img className="reel-star" src="/api/scene?feature=star" fetchPriority="high" decoding="async"
            alt="Kari grinning with three fish and signing 22 on the glass."/>
        </div>
        <h1 className="reel-signature">
          <span>Kari <em>MFing</em></span>{' '}<span>Morrison</span>
        </h1>
      </div>
      {loadStrip && take!=='portrait' && <div className="reel-strip" aria-hidden="true">
        <div><img src="/api/scene?feature=coffee" decoding="async" alt=""/></div>
        <div><img src="/api/scene?feature=juice" decoding="async" alt=""/></div>
      </div>}
    </div>
  </section>
}
