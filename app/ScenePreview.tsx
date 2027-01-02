import {useEffect,useRef,useState} from 'react'
import {backdrop} from '../lib/scenes'

// Only the visible rows and one row ahead need a decoded bitmap.
export default function ScenePreview({id}:{id:number}){
  const slot=useRef<HTMLSpanElement>(null)
  const [near,setNear]=useState(false)
  const [fallback,setFallback]=useState(false)
  useEffect(()=>{
    const node=slot.current
    if(!node||!('IntersectionObserver' in window)){setNear(true);return}
    const observer=new IntersectionObserver(([entry])=>setNear(entry.isIntersecting),{
      root:node.closest('dialog'),rootMargin:'125px 0px'
    })
    observer.observe(node)
    return ()=>observer.disconnect()
  },[])
  return <span ref={slot} className="scene-preview" aria-hidden="true">
    {near&&<img alt="" decoding="async" src={fallback?backdrop(id):'/api/scene?thumb='+id}
      onError={()=>setFallback(true)}/>}
  </span>
}
