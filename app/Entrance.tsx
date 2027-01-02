import {useRef,useState} from 'react'
import {ArrowRight,Eye,EyeOff} from 'lucide-react'

export default function Entrance({waiting,message,enter}:{waiting:boolean,message:string,enter:(code:string)=>void}) {
 const [shown,setShown]=useState(false)
 const input=useRef<HTMLInputElement>(null)
 const fullCode=(value:string)=>{
   const trimmed=value.trim()
   if(trimmed.includes('#invite='))return new URLSearchParams(trimmed.split('#')[1]).get('invite')||''
   return trimmed
 }
 return <main className="entrance">
   <div className="entrance-aura" aria-hidden="true"/>
   <section className="entrance-card" aria-label="Private studio">
     <div className="entrance-heading">
       <h1>22:22</h1>
       <p>Make a wish. Step inside.</p>
     </div>
     <div className="entrance-globe" aria-hidden="true">
       <img src="/entrance-v1.webp" alt="" fetchPriority="high" />
       <div className="entrance-glint"/>
     </div>
     <div className="entrance-access">
       <form onSubmit={event=>{
         event.preventDefault()
         if(!input.current||waiting)return
         const value=fullCode(input.current.value)
         if(!value)return
         setShown(false)
         enter(value)
       }} autoComplete="off">
         <label htmlFor="entry-code">Your access code</label>
         <div className="entrance-field">
           <input id="entry-code" aria-label="Access code" ref={input} required type={shown?'text':'password'} placeholder="Enter or paste your code" autoComplete="off" enterKeyHint="go" autoCapitalize="none" spellCheck={false} maxLength={160} disabled={waiting} />
           <button type="button" className="entrance-eye" aria-label={shown?'Hide access code':'Show access code'} onClick={()=>setShown(x=>!x)} disabled={waiting}>{shown?<EyeOff size={19}/>:<Eye size={19}/>}</button>
         </div>
         {message && <p className="entrance-error" role="alert">{message}</p>}
         <button type="submit" className="entrance-unlock" disabled={waiting} aria-busy={waiting}><span>{waiting?'Opening…':'Open studio'}</span><ArrowRight size={21}/></button>
       </form>
       <p className="entrance-note">Your private photo studio<br/><span>Android: open in Chrome to install.</span></p>
     </div>
   </section>
 </main>
}
