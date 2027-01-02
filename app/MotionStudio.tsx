import {useEffect, useRef, useState} from 'react'
import {Banknote, Download, Film, ImageDown, Orbit, Paintbrush, Pause, Play, RotateCcw, Share2, Sparkles, Cat, Grid2X2, CloudRain, Ticket, Scissors, Video} from 'lucide-react'
import {decode} from '../lib/compose'
import {orbit} from '../lib/fx/orbit'
import {nova} from '../lib/fx/nova'
import {ink} from '../lib/fx/ink'
import {mint} from '../lib/fx/mint'
import {heist} from '../lib/fx/heist'
import {vending} from '../lib/fx/vending'
import {rip} from '../lib/fx/rip'
import {rain} from '../lib/fx/rain'
import {contact} from '../lib/fx/contact'
import {tape} from '../lib/fx/tape'
import {posterFonts} from '../lib/poster'
import {canRenderClip,renderClip} from '../lib/fx/export'
import './motion.css'
import {lightDevice} from './performance'

const styles=[
  {name:'Heist',effect:heist,Icon:Cat,poster:.64},
  {name:'Slot 22',effect:vending,Icon:Ticket,poster:.305},
  {name:'Rip',effect:rip,Icon:Scissors,poster:.47},
  {name:'Rain',effect:rain,Icon:CloudRain,poster:.54},
  {name:'Tape',effect:tape,Icon:Video,poster:.38},
  {name:'Contact',effect:contact,Icon:Grid2X2,poster:.685},
  {name:'Orbit',effect:orbit,Icon:Orbit,poster:.49},
  {name:'Marker',effect:ink,Icon:Paintbrush,poster:.42},
  {name:'Nova',effect:nova,Icon:Sparkles,poster:.39},
  {name:'Kari cash',effect:mint,Icon:Banknote,poster:.54}
]
type Effect = ReturnType<typeof orbit>
const seconds=7
function download(file:File) {
  const url=URL.createObjectURL(file)
  const a=document.createElement('a')
  a.href=url
  a.download=file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function canShare(file:File) {
  try {return !!navigator.share && !!navigator.canShare?.({files:[file]})}
  catch {return false}
}
const describe=(e:unknown)=>e instanceof Error?e.message:'Please try again.'

export default function MotionStudio({data,original}:{data:string,original?:string}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const clock=useRef(0)
  const frame=useRef(0)
  const engine=useRef<Effect|null>(null)
  const task=useRef<AbortController|null>(null)
  const [mode,select]=useState(0)
  const [useOriginal,setUseOriginal]=useState(false)
  const [active,setActive]=useState(false)
  const [playing,setPlaying]=useState(false)
  const [position,seek]=useState(0)
  const [progress,setProgress]=useState<number|null>(null)
  const [clip,setClip]=useState<File|null>(null)
  const [error,setError]=useState('')
  const [attempt,retry]=useState(0)
  const [saving,setSaving]=useState(false)
  const [notice,setNotice]=useState('')
  const style=styles[mode]
  const exporting=progress!==null
  const locked=exporting||saving

  function stop(){
    cancelAnimationFrame(frame.current)
    setPlaying(false)
  }
  function paint(t:number){
    const c=canvas.current?.getContext('2d',{alpha:false})
    if(!c||!engine.current)return
    clock.current=t
    c.save()
    c.scale(c.canvas.width/1024,c.canvas.height/1024)
    try {
      engine.current.draw(c,t)
      if(c.isContextLost?.())throw Error('Preview interrupted. Tap Reload effect.')
      seek(t)
    }finally{c.restore()}
  }
  function previewError(e:unknown){stop();setActive(false);setError(describe(e))}
  function play(){
    if(!engine.current||document.hidden||task.current)return
    cancelAnimationFrame(frame.current)
    const start=performance.now()-(clock.current>=.999?0:clock.current*1000*seconds)
    let last=-100
    function tick(now:number){
      if(!engine.current||document.hidden){stop();return}
      const t=Math.min(1,Math.max(0,(now-start)/(1000*seconds)))
      if(now-last>(lightDevice?65:32)||t===1){
        last=now
        try {paint(t)}catch(e){previewError(e);return}
      }
      if(t<1)frame.current=requestAnimationFrame(tick)
      else setPlaying(false)
    }
    setPlaying(true)
    frame.current=requestAnimationFrame(tick)
  }
  useEffect(()=>{
    const node=canvas.current!
    let live=true
    setActive(false);setError('');setClip(null);setNotice('')
    const suspend=()=>{if(document.hidden)stop()}
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    const pauseMotion=()=>{if(motion.matches)stop()}
    document.addEventListener('visibilitychange',suspend)
    motion.addEventListener?.('change',pauseMotion)
    const begin=window.requestAnimationFrame(()=>{
      const before = useOriginal && original && style.effect===rip ? decode(original) : undefined
      void Promise.all([decode(data),before,posterFonts()]).then(([photo,source])=>{
        if(!live)return
        node.width=node.height=lightDevice?360:480
        engine.current=style.effect===rip ? rip(photo,source) : style.effect(photo)
        paint(motion.matches?style.poster:0)
        setActive(true)
        if(!motion.matches)play()
      }).catch(e=>{if(live)previewError(e)})
    })
    return ()=>{
      live=false
      document.removeEventListener('visibilitychange',suspend)
      motion.removeEventListener?.('change',pauseMotion)
      cancelAnimationFrame(begin);cancelAnimationFrame(frame.current)
      task.current?.abort()
      task.current=null
      engine.current?.dispose()
      engine.current=null
      node.width=node.height=0
    }
  },[data,mode,attempt,useOriginal,original])

  async function makeVideo(){
    const current=engine.current
    if(!current||task.current)return
    stop()
    const controller=new AbortController()
    task.current=controller
    setError('');setProgress(0);setNotice('')
    try{
      const file=await renderClip(current.draw,controller.signal,n=>{
        if(!controller.signal.aborted)setProgress(n)
      },lightDevice?1:3)
      if(!controller.signal.aborted){
        const suffix=file.type==='video/mp4'?'mp4':'webm'
        setClip(new File([file],'studio-22-'+style.name.toLowerCase().replace(' ','-')+'.'+suffix,{type:file.type}))
      }
    }catch(e){
      if(!controller.signal.aborted)setError(describe(e))
    }finally{
      if(task.current===controller){task.current=null;setProgress(null)}
    }
  }
  async function still(){
    const current=engine.current
    if(!current||task.current)return
    stop()
    setSaving(true);setError('');setNotice('')
    const surface=document.createElement('canvas')
    try {
      surface.width=surface.height=1024
      const c=surface.getContext('2d',{alpha:false})
      if(!c)throw Error('Couldn’t open a full-size frame.')
      current.draw(c,clock.current)
      if(c.isContextLost?.())throw Error('Try again after closing other apps.')
      const blob=await new Promise<Blob|null>(resolve=>surface.toBlob(resolve,'image/png'))
      if(!blob)throw Error('Couldn’t prepare a still. Try again.')
      if(current===engine.current){
        download(new File([blob],'studio-22-'+style.name.replace(' ','-')+'-'+Math.round(clock.current*7000)+'.png',{type:'image/png'}))
        setNotice('Frame download started.')
      }
    }catch(e){setError(describe(e))}finally{
      surface.width=surface.height=0
      setSaving(false)
    }
  }
  const share=async (file:File)=>{
    setError('');setNotice('')
    try{await navigator.share({files:[file]});setNotice('Video shared.')}
    catch(e){if((e as Error)?.name!=='AbortError')setError('Couldn’t share directly. Download the video to send it.')}
  }
  const action=playing?'Pause':position>=.999?'Replay':'Play'
  return <section className="motion22" aria-label="Portrait effects">
    <div className="motionStage">
      <canvas ref={canvas} aria-label={style.name+' preview'} width={480} height={480}/>
      {!active&&<div className="motionLoading" role="status">{error?
        <button className="tray" onClick={()=>retry(n=>n+1)}><RotateCcw size={16}/>Reload effect</button>
        :'Preparing '+style.name+'…'}</div>}
      {exporting&&<div className="motionBusy" role="status"><Film size={24}/>
        <strong>Making video · {Math.floor(progress*100)}%</strong>
        <progress max="1" value={progress}/>
        <span>Keep the studio open.</span>
        <button onClick={()=>task.current?.abort()}>Cancel</button></div>}
    </div>
    <div className="motionTransport">
      <button disabled={!active||locked} aria-label={action} onClick={playing?stop:play}>{playing?<Pause size={19}/>:position>=.999?<RotateCcw size={19}/>:<Play size={19}/>}</button>
      <input aria-label="Video position" type="range" min={0} max={7000} step={1}
        disabled={!active||locked} value={Math.round(position*7000)}
        aria-valuetext={(position*seconds).toFixed(1)+' of 7 seconds'}
        onPointerDown={stop} onChange={e=>{stop();try{paint(+e.target.value/7000)}catch(err){previewError(err)}}}/>
      <span>{(position*seconds).toFixed(1)} / 7s</span>
    </div>
    <div className="motionChoices" role="group" aria-label="Choose an effect">
      {styles.map(({Icon,name},i)=><button key={name} aria-pressed={mode===i} disabled={locked}
        onClick={()=>{
          stop()
          if(mode!==i){setActive(false);setClip(null);setUseOriginal(false);select(i)}
          else if(active){clock.current=0;play()}
          else retry(n=>n+1)
        }}><Icon size={22}/>{name}</button>)}
    </div>
    {style.effect===rip && original && <label className="motionOpt">
      <input type="checkbox" checked={useOriginal} disabled={locked}
        onChange={event=>{stop();setActive(false);setClip(null);setUseOriginal(event.target.checked)}}/>
      Include my original photo in Rip
    </label>}
    {error&&<p role="alert">{error}</p>}
    <div className="motionActions">
      {clip?<>
        <button className="primary" onClick={()=>{setError('');download(clip);setNotice('Video download started.')}}><Download/>Save video</button>
        {canShare(clip)&&<button className="tray" onClick={()=>void share(clip)}><Share2/>Share video</button>}
      </>:canRenderClip()&&<button className="primary" disabled={!active||locked} onClick={()=>void makeVideo()}><Film/>Make video</button>}
      {(!clip||!canShare(clip))&&<button className={canRenderClip()?'tray':'primary'} disabled={!active||locked} onClick={()=>void still()}><ImageDown/>{saving?'Saving…':'Save frame'}</button>}
    </div>
    {clip&&canShare(clip)&&<button className="motionFrame" disabled={locked} onClick={()=>void still()}><ImageDown size={17}/>Save frame</button>}
    <p role="status">{notice || (clip ? 'Video ready · '+(clip.type==='video/mp4'?'MP4':'WebM')+' · 7 seconds' :
      canRenderClip()?'Made on this device. No extra AI charge.':'Drag to choose a frame. For video export, open in a recent Chrome browser.')}</p>
  </section>
}
