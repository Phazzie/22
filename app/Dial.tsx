import {Sun, Sunset, Sparkles, Moon} from "lucide-react"
import {lightFor, clockText} from "../lib/studio"
export const preset = [9, 18, 21, 22 + 22 / 60]

export default function Dial({hour,set}:{hour:number,set:(n:number)=>void}){
 const ratio=hour/24,x=16+288*ratio,y=11+4*ratio*(1-ratio)*22
 return <div className="dial">
 <div className="icons">{[Sun,Sunset,Sparkles,Moon].map((Icon,i)=><button key={i} aria-label={lightFor(preset[i])} aria-pressed={lightFor(hour)===lightFor(preset[i])} onClick={()=>set(preset[i])}><Icon size={i===2?21:23} fill={i>=2?'currentColor':'none'}/></button>)}</div>
 <div className="track"><svg viewBox="0 0 320 48" aria-hidden="true">
 <defs><linearGradient id="beam"><stop stopColor="#35373c"/><stop offset={Math.max(0,ratio-.33)} stopColor="#85868c"/><stop offset={ratio} stopColor="#ffe2ab"/><stop offset={Math.min(1,ratio+.16)} stopColor="#b3885a"/><stop offset="1" stopColor="#414142"/></linearGradient></defs>
 <path d="M16 11 Q160 55 304 11" stroke="url(#beam)" fill="none" strokeWidth="3.2" strokeLinecap="round"/>
 <circle cx={x} cy={y} r="10" fill="#ffb667" stroke="white" strokeWidth="1.9" className="knob"/></svg>
 <input aria-label="Time of day" aria-valuetext={clockText(hour)+' '+lightFor(hour)} type="range" min="0" max="1439" step="1" value={Math.round(hour*60)} onChange={e=>set(+e.target.value/60)}/></div></div>
}
