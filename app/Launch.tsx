import {useEffect,useState} from 'react'
import Snow from './Snow'
import Reel from './Reel'
import {lightDevice} from './performance'
export default function Launch({onDone}:{onDone:()=>void}){
 const [pass,admit]=useState(false)
 const [ready,show]=useState(false)
 useEffect(()=>{
  if(pass)return
  const t=setTimeout(()=>admit(true),ready?1580:lightDevice?3000:10500)
  return ()=>clearTimeout(t)
 },[ready,pass])
 return <>
 {!pass&&<section className="checkpoint" role="dialog" aria-label="Kari On" aria-modal="true" onKeyDown={e=>{if(e.key==='Escape')onDone()}}>
   <button type="button" autoFocus className="checkpoint-skip" onClick={onDone}>Skip</button>
   <div className={'security '+(ready?'arrived':'')}>
    <div className="guards">
     <img alt="Three fish on security duty inside a snow globe" onLoad={()=>show(true)} onError={()=>admit(true)} src="/api/scene?feature=checkpoint" decoding="async" fetchPriority="high"/>
     {ready&&<Snow/>}<span>22</span>
    </div>
    <strong>She’s on the list.</strong>
    <em>It’s her list.</em>
   </div>
   {!ready&&<div className="admit studioBrand">Studio <span>22</span></div>}
 </section>}
 <Reel active={pass} loadStrip={!lightDevice||ready||pass} onDone={onDone}/>
 </>
}
