import {useEffect,useRef,useState} from 'react'
import {ArrowRight,Eye,EyeOff} from 'lucide-react'
import Snow from './Snow'

const slogans=[
  'Best in the West', 'Beast from the East', 'Force from the North', 'Mouth from the South',
  'The Tease from the Keys', 'The Aftershock from Little Rock', 'The Scenic Route Through Kalamazoo'
]
export default function Entrance({waiting,message,enter}:{waiting:boolean,message:string,enter:(code:string)=>void}) {
 const [shown,setShown]=useState(false)
 const [burst,shake]=useState(0)
 const [index,setIndex]=useState(0)
 const input=useRef<HTMLInputElement>(null)
 const next=()=>setIndex(i=>(i+1)%slogans.length)
 useEffect(()=>{
   if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
   const t=window.setInterval(()=>{if(!document.hidden&&document.activeElement!==input.current)next()},2650)
   return ()=>clearInterval(t)
 },[burst])
 const tap=()=>{shake(n=>n+1);next()}
 const fullCode=(value:string)=>{
   const trimmed=value.trim()
   if(trimmed.includes('#invite='))return new URLSearchParams(trimmed.split('#')[1]).get('invite')||''
   return trimmed
 }
 return <main className="entrance">
   <div className="entrance-aura" aria-hidden="true"/>
   <section className="entrance-card" aria-label="Private studio">
     <div className="entrance-heading">
       <h1>22<span>:</span>22</h1>
       <div className="byKari">Kari On</div>
     </div>
     <button type="button" onClick={tap} className="entrance-globe" aria-label="Shake the snow globe">
       <img src="/entrance-v1.webp" alt="" fetchPriority="high" />
       <div className="entry-frost"><Snow burst={burst}/></div>
       <div className="entry-plate" aria-hidden="true">22</div>
       <div key={burst} className="entry-streak" aria-hidden="true"/>
     </button>
     <button type="button" className="callout" onClick={tap} aria-label="Next nickname">
       <span key={index}>{slogans[index]}</span>
     </button>
     <div className="entrance-access">
       <form onSubmit={event=>{
         event.preventDefault()
         if(!input.current||waiting)return
         const value=fullCode(input.current.value)
         if(!value)return
         setShown(false)
         enter(value)
       }} autoComplete="off">
         <div className="entrance-field">
           <input id="entry-code" aria-label="Access code" ref={input} required type={shown?'text':'password'} placeholder="Enter your access code" autoComplete="off" enterKeyHint="go" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={160} disabled={waiting}/>
           <button type="button" className="entrance-eye" aria-label={shown?'Hide access code':'Show access code'} onClick={()=>setShown(x=>!x)} disabled={waiting}>{shown?<EyeOff size={20}/>:<Eye size={20}/>}</button>
         </div>
         {message && <p className="entrance-error" role="alert">{message}</p>}
         <button type="submit" className="entrance-unlock" disabled={waiting} aria-busy={waiting}><span>{waiting?'Opening…':'Open studio'}</span><ArrowRight size={21}/></button>
       </form>
       <p className="entrance-note">On Android, open in Chrome to install.</p>
     </div>
   </section>
 </main>
}
