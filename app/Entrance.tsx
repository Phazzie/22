import {useEffect,useRef,useState} from 'react'
import {ArrowRight,Eye,EyeOff} from 'lucide-react'
import Snow from './Snow'
import {lightDevice} from './performance'
import './cover.css'

const covers=[
  'Kari in silver under a crescent moon',
  'Kari signing the glass with her fish crew',
  'Kari winking at the cameras on stage'
]
const slogans=[
  'Best in the West', 'Beast from the East', 'Force from the North', 'Mouth from the South',
  'The Tease from the Keys', 'The Aftershock from Little Rock', 'The Scenic Route Through Kalamazoo'
]
function Orbit() {
 return <svg className="km-orbit" viewBox="0 0 400 400" fill="none" aria-hidden="true">
  <defs>
   <linearGradient id="km-ink">
    <stop stopColor="#ff063a"/><stop offset=".23" stopColor="#ff8827"/>
    <stop offset=".5" stopColor="#fff4a9"/><stop offset=".77" stopColor="#ffc98a"/>
    <stop offset="1" stopColor="#ff1634"/>
   </linearGradient>
   <path id="km-stroke" d="M36 212 C-95 361 479 274 364 137" pathLength="1"/>
  </defs>
  <use href="#km-stroke" stroke="url(#km-ink)" strokeWidth="6" className="km-haze"/>
  <use href="#km-stroke" stroke="url(#km-ink)" strokeWidth="1.3" className="km-wire"/>
  <use href="#km-stroke" stroke="#ffe9bd" strokeWidth="3" className="km-comet" strokeLinecap="round"/>
  <path d="M31 220 C-77 346 463 286 372 153" opacity=".75" stroke="url(#km-ink)" strokeWidth=".85" strokeDasharray="1 6" strokeLinecap="round"/>
 </svg>
}
export default function Entrance({waiting,message,enter}:{waiting:boolean,message:string,enter:(code:string)=>void}) {
 const [shown,setShown]=useState(false)
 const [burst,shake]=useState(0)
 const [index,setIndex]=useState(0)
 const [frame,show]=useState(0)
 const [loaded,setLoaded]=useState(0)
 const [failed,setFailed]=useState(0)
 const [typing,setTyping]=useState(false)
 const input=useRef<HTMLInputElement>(null)
 const globe=useRef<HTMLButtonElement>(null)
 function change(target?:number){
   shake(n=>n+1)
   setIndex(i=>(i+1)%slogans.length)
   show(i=>{
     if(target!==undefined)return target
     for(let j=1;j<covers.length;j++){
       const next=(i+j)%covers.length
       if(!(failed&(1<<next)))return next
     }
     return i
   })
 }
 // Advance only after the photo arrives. Tapping the globe always works,
 // including with motion disabled. Keep the current picture while typing.
 useEffect(()=>{
   const motion=matchMedia('(prefers-reduced-motion: reduce)')
   if(!loaded)return
   const t=window.setInterval(()=>{
     if(!document.hidden&&!motion.matches&&document.activeElement!==input.current)change()
   },4550)
   return ()=>clearInterval(t)
 },[burst,loaded,failed])
 const active=loaded&(1<<frame)?frame:covers.findIndex((_,i)=>!!(loaded&(1<<i)))
 function point(e:React.PointerEvent<HTMLButtonElement>){
   const node=globe.current
   if(!node)return
   const r=node.getBoundingClientRect()
   const x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height
   node.style.setProperty('--px',x*100+'%')
   node.style.setProperty('--py',y*100+'%')
   node.style.setProperty('--light',(28+x*44)+'%')
   node.style.setProperty('--top',(14+y*44)+'%')
 }
 const fullCode=(value:string)=>{
   const trimmed=value.trim()
   if(trimmed.includes('#invite='))return new URLSearchParams(trimmed.split('#')[1]).get('invite')||''
   return trimmed
 }
 return <main className={lightDevice?'entrance entrance-light':'entrance'}>
   <div className="entrance-aura" aria-hidden="true"/>
   <section className="entrance-card" aria-label="Private studio">
     <div className="entrance-heading">
       <h1 className="studioBrand">Studio <span>22</span></h1>
       <div className="byKari">Kari <em>MFing</em> Morrison</div>
     </div>
     <button type="button" ref={globe} onClick={()=>change()} className="entrance-globe"
       onPointerMove={lightDevice?undefined:point} onPointerDown={point}
       aria-label="Shake the snow globe" aria-description={covers[active]}>
       <img className="km-base" src="/entrance-v1.webp" alt="" decoding="async" fetchPriority="high" />
       <div className="km-glass">
         {covers.map((alt,i)=><img key={i} className={'km-photo '+(active===i?'km-current':'')}
           alt={alt} aria-hidden={active!==i} src={'/api/cover?frame='+i}
           decoding="async" fetchPriority={i===0?'high':lightDevice?'low':'auto'}
           onLoad={()=>setLoaded(mask=>mask|1<<i)}
           onError={()=>setFailed(mask=>mask|1<<i)}/>)}
         <div className="km-specular"/>
       </div>
       <div className="entry-frost"><Snow burst={burst} portrait paused={lightDevice&&(typing||waiting)}/></div>
       <div key={'streak-'+burst} className="entry-streak" aria-hidden="true"/>
       <Orbit key={'orbit-'+burst}/>
       <div className="entry-plate" aria-hidden="true">22</div>
     </button>
     <button type="button" className="callout" onClick={()=>change()} aria-label="Next nickname">
       <span key={index}>{slogans[index]}</span>
     </button>
     <div className="km-frames" role="group" aria-label="Choose a Kari portrait">
       {covers.map((name,i)=><button key={i} type="button" aria-label={name} aria-pressed={i===active}
         onClick={()=>change(i)} disabled={!!(failed&(1<<i))}>
         <span><img alt="" src={'/api/cover?frame='+i} decoding="async" fetchPriority="low"/></span>
       </button>)}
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
         <div className="entrance-field">
           <input id="entry-code" aria-label="Access code" ref={input} required type={shown?'text':'password'} placeholder="Enter your access code" autoComplete="off" enterKeyHint="go" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={160} disabled={waiting}
             onFocus={()=>setTyping(true)} onBlur={()=>setTyping(false)}/>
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
