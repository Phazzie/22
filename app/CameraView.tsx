import {useCallback, useEffect, useRef, useState} from 'react'
import {Camera, ImagePlus, RefreshCw, SwitchCamera} from 'lucide-react'
import {lightDevice} from './performance'
import './camera.css'

type Props = {onCapture:(file:File)=>void, onPhone:()=>void, onUpload:()=>void}
type Phase = 'starting' | 'ready' | 'taking' | 'stopped'

function stopTracks(stream:MediaStream | null) {
  stream?.getTracks().forEach(track=>track.stop())
}

async function timed<T>(request:Promise<T>, ms:number):Promise<T> {
  let timer:number | undefined
  try {
    return await Promise.race([request, new Promise<never>((_,reject)=>{
      timer=window.setTimeout(()=>reject(new Error('Camera timeout')),ms)
    })])
  } finally { window.clearTimeout(timer) }
}

async function videoFrame(video:HTMLVideoElement) {
  const w=video.videoWidth, h=video.videoHeight
  if (!w || !h || video.readyState<2) throw new Error('No camera frame')
  const scale=Math.min(1,1024/Math.max(w,h))
  const canvas=document.createElement('canvas')
  try {
    canvas.width=Math.max(1,Math.round(w*scale))
    canvas.height=Math.max(1,Math.round(h*scale))
    const ctx=canvas.getContext('2d',{alpha:false})
    if (!ctx) throw new Error('Camera unavailable')
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(video,0,0,canvas.width,canvas.height)
    if(ctx.isContextLost?.()) throw new Error('Camera interrupted')
    // The shared photo processor will encode once as JPEG.
    return await timed(new Promise<Blob>((resolve,reject)=>{
      canvas.toBlob(data=>data?.size?resolve(data):reject(new Error('Camera frame unavailable')),'image/png')
    }),4000)
  } finally { canvas.width=canvas.height=0 }
}

async function still(track:MediaStreamTrack, video:HTMLVideoElement) {
  if(typeof ImageCapture==='function'){
    try {
      const photo=await timed(new ImageCapture(track).takePhoto({fillLightMode:'off'}),4500)
      if(photo.size>0 && photo.size<=45*1024*1024 && /^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(photo.type)) return photo
    } catch { /* Some devices only support capturing a live preview frame. */ }
  }
  if(track.readyState!=='live' || !(video.srcObject instanceof MediaStream) ||
     !video.srcObject.getVideoTracks().includes(track)) throw new Error('Camera stopped')
  return videoFrame(video)
}

export default function CameraView({onCapture,onPhone,onUpload}:Props) {
  const video=useRef<HTMLVideoElement>(null)
  const stream=useRef<MediaStream|null>(null)
  const run=useRef(0)
  const taking=useRef(false)
  const [request,start]=useState({id:''})
  const [phase,setPhase]=useState<Phase>('starting')
  const [note,setNote]=useState('')
  const [mirror,setMirror]=useState(true)
  const [other,setOther]=useState('')
  const stop=useCallback(()=>{
    ++run.current
    stopTracks(stream.current)
    stream.current=null
    taking.current=false
    const node=video.current
    if(node){node.pause();node.srcObject=null}
  },[])
  const release=useCallback((text:string)=>{
    stop()
    setNote(text)
    setPhase('stopped')
  },[stop])

  useEffect(()=>{
    const node=video.current!
    const id=++run.current
    const active=()=>id===run.current
    setPhase('starting')
    setOther('')
    setNote('')
    const pause=()=>{if(active())release('Camera paused. Tap to start again.')}
    const visibility=()=>{if(document.hidden)pause()}
    const ended=()=>{if(active())release('Camera disconnected. Try again or choose a photo.')}
    const timeout=window.setTimeout(()=>{
      if(active())release('The camera took too long to open. Try again or choose a photo.')
    },14000)
    const ready=()=>{
      if(active() && stream.current && node.videoWidth && node.videoHeight && node.readyState>=2){
        clearTimeout(timeout)
        if(!taking.current)setPhase('ready')
      }
    }
    node.addEventListener('playing',ready)
    node.addEventListener('error',ended)
    document.addEventListener('visibilitychange',visibility)
    window.addEventListener('pagehide',pause)
    async function connect(){
      if(document.hidden){pause();return}
      if(!navigator.mediaDevices?.getUserMedia){release('Live preview isn’t available here. Use your phone camera or photo library.');return}
      try {
        const media=await navigator.mediaDevices.getUserMedia({
          audio:false,video:{
            ...(request.id ? {deviceId:{exact:request.id}} : {facingMode:{ideal:'user'}}),
            // Keep the live preview above the 1024px reference size without
            // buffering a 2.8 MP stream on small phones. Stills stay native.
            ...(lightDevice ? {width:{ideal:1280},height:{ideal:960},frameRate:{ideal:20}}
              : {width:{ideal:1920},height:{ideal:1440}})
          }
        })
        // getUserMedia cannot be aborted. A late permission must release its track.
        if(!active() || document.hidden){stopTracks(media);pause();return}
        stream.current=media
        const track=media.getVideoTracks()[0]
        if(!track || track.readyState==='ended'){ended();return}
        track.addEventListener('ended',ended,{once:true})
        const info=track.getSettings()
        setMirror(info.facingMode ? info.facingMode==='user' : !request.id)
        node.srcObject=media
        void navigator.mediaDevices.enumerateDevices?.().then(devices=>{
          if(!active())return
          const cameras=devices.filter(d=>d.kind==='videoinput' && d.deviceId)
          const index=cameras.findIndex(d=>d.deviceId===(info.deviceId||request.id))
          if(cameras.length>1)setOther(cameras[(Math.max(index,0)+1)%cameras.length].deviceId)
        }).catch(()=>{})
        await node.play()
        ready()
      } catch(error) {
        if(!active())return
        const denied=(error as Error)?.name==='NotAllowedError'
        release(denied?'Camera permission is off. Allow it in your browser or choose a photo.':
          'Couldn’t start the preview. Try again or use your phone camera.')
      }
    }
    void connect()
    return ()=>{
      clearTimeout(timeout)
      node.removeEventListener('playing',ready)
      node.removeEventListener('error',ended)
      document.removeEventListener('visibilitychange',visibility)
      window.removeEventListener('pagehide',pause)
      stop()
      node.srcObject=null
    }
  },[request,release,stop])

  async function take(){
    const track=stream.current?.getVideoTracks()[0]
    if(!track || !video.current || taking.current || phase!=='ready')return
    const id=run.current
    taking.current=true
    setPhase('taking')
    try {
      const photo=await still(track,video.current)
      if(id!==run.current)return
      const ext=photo.type==='image/jpeg'?'jpg':photo.type.split('/')[1]
      const file=new File([photo],'camera.'+ext,{type:photo.type})
      release('Camera stopped.')
      onCapture(file)
    } catch {
      if(id===run.current)release('Couldn’t take the photo. Try again or choose one from your library.')
    }
  }
  function alternate(open:()=>void){
    release('Camera paused. Tap to start again.')
    open()
  }
  return <section className="capture22" aria-label="Take a photo">
    <div className="capture22-view">
      <video ref={video} playsInline autoPlay muted aria-label="Camera preview"
        className={mirror?'capture22-mirror':''} />
      {phase!=='ready'&&<p role="status">{phase==='stopped'?note:phase==='taking'?'Taking photo…':'Opening camera…'}</p>}
    </div>
    <div className="capture22-shutter">
      {phase==='stopped'?<button type="button" className="primary" onClick={()=>start({id:''})}><RefreshCw/>Restart camera</button>:
        <button type="button" className="primary" disabled={phase!=='ready'} onClick={()=>void take()}><Camera/>Take photo</button>}
      {other && phase==='ready'&&<button type="button" aria-label="Switch camera" className="tray" onClick={()=>{stop();start({id:other})}}><SwitchCamera/></button>}
    </div>
    <div className="capture22-alternates">
      <button type="button" className="tray" onClick={()=>alternate(onPhone)}><Camera/>Use phone camera</button>
      <button type="button" className="tray" onClick={()=>alternate(onUpload)}><ImagePlus/>Photo library</button>
    </div>
  </section>
}
