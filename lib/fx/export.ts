// Fixed frame timestamps keep the output at seven seconds even on a slow phone.
const side = 1024, fps = 24, count = fps * 7
const time = (i:number) => Math.round(i * 1_000_000 / fps)
type Bytes = Uint8Array<ArrayBuffer>
type Sample = {data:Bytes, key:boolean}
const bytes = (...v:number[]) => new Uint8Array(v)
const text = (s:string) => new TextEncoder().encode(s)
const u16 = (n:number) => bytes(n >>> 8,n)
const u32 = (n:number) => bytes(n >>> 24,n >>> 16,n >>> 8,n)
const zeros = (n:number) => new Uint8Array(n)
const size = (parts:Bytes[]) => parts.reduce((n,b)=>n+b.length,0)
function join(...parts:Bytes[]) {
  const result = zeros(size(parts))
  let pos=0
  for(const p of parts){result.set(p,pos);pos+=p.length}
  return result
}

// ISO BMFF, one silent constrained-baseline AVC track, one chunk. No B frames.
// Put the sample sizes, time table and sync frame index before the video data.
function mp4(samples:Sample[], config:Bytes) {
  const box=(id:string,...parts:Bytes[])=>join(u32(8+size(parts)),text(id),...parts)
  const full=(id:string,...parts:Bytes[])=>box(id,u32(0),...parts)
  const one=u32(1), matrix=join(u32(65536),zeros(12),u32(65536),zeros(12),u32(1<<30))
  const clock=join(zeros(8),u32(fps*1000),u32(count*1000))
  const mvhd=full('mvhd',clock,u32(65536),u16(256),zeros(10),matrix,zeros(24),u32(2))
  const tkhd=box('tkhd',u32(7),zeros(8),one,u32(0),u32(count*1000),zeros(16),matrix,u32(side<<16),u32(side<<16))
  const mdhd=full('mdhd',clock,u16(0x55c4),u16(0))
  const hdlr=full('hdlr',u32(0),text('vide'),zeros(12),text('Video\0'))
  const vmhd=box('vmhd',one,zeros(8))
  const dinf=box('dinf',full('dref',one,box('url ',one)))
  const avc=box('avc1',zeros(6),u16(1),zeros(16),u16(side),u16(side),u32(72<<16),u32(72<<16),
    u32(0),u16(1),zeros(32),u16(24),u16(65535),box('avcC',config))
  const keys=samples.flatMap((s,i)=>s.key?[u32(i+1)]:[])
  const table=[
    full('stsd',one,avc),full('stts',one,u32(count),u32(1000)),
    full('stss',u32(keys.length),...keys),full('stsc',one,one,u32(count),one),
    full('stsz',u32(0),u32(count),...samples.map(s=>u32(s.data.length)))
  ]
  const movie=(offset:number)=>{
    const stbl=box('stbl',...table,full('stco',one,u32(offset)))
    const mdia=box('mdia',mdhd,hdlr,box('minf',vmhd,dinf,stbl))
    return box('moov',mvhd,box('trak',tkhd,mdia))
  }
  const header=box('ftyp',text('isom'),u32(512),text('isomiso2avc1mp41'))
  const media=samples.map(s=>s.data)
  const meta=movie(header.length+movie(0).length+8)
  return new File([header,meta,u32(8+size(media)),text('mdat'),...media],'studio-22.mp4',{type:'video/mp4'})
}

// WebM fallback. Each key frame starts a cluster, indexed from the segment body.
function webm(samples:Sample[]) {
  function element(id:number,...parts:Bytes[]) {
    const tag=id<256?bytes(id):id<65536?u16(id):id<16777216?u32(id).slice(1):u32(id)
    const length=size(parts)
    const len=length<127?bytes(128+length):length<16383?u16(16384+length):u32(0x10000000+length)
    return join(tag,len,...parts)
  }
  const num=(id:number,n:number)=>element(id,n<256?bytes(n):u32(n))
  const header=element(0x1a45dfa3,num(0x4286,1),num(0x42f7,1),num(0x42f2,4),num(0x42f3,8),
    element(0x4282,text('webm')),num(0x4287,4),num(0x4285,2))
  const duration=zeros(8)
  new DataView(duration.buffer).setFloat64(0,7000)
  const info=element(0x1549a966,num(0x2ad7b1,1_000_000),element(0x4489,duration),
    element(0x4d80,text('Studio 22')),element(0x5741,text('Studio 22')))
  const tracks=element(0x1654ae6b,element(0xae,num(0xd7,1),num(0x73c5,1),num(0x83,1),
    element(0x86,text('V_VP8')),num(0x23e383,Math.round(1e9/fps)),element(0xe0,num(0xb0,side),num(0xba,side))))
  const groups:{t:number,blocks:Bytes[]}[]=[]
  samples.forEach((s,i)=>{
    const t=Math.round(time(i)/1000)
    if(s.key)groups.push({t,blocks:[]})
    const group=groups[groups.length-1]
    group.blocks.push(element(0xa3,bytes(0x81),u16(t-group.t),bytes(s.key?128:0),s.data))
  })
  const clusters=groups.map(g=>element(0x1f43b675,num(0xe7,g.t),...g.blocks))
  const cues=(offset:number)=>element(0x1c53bb6b,...groups.map((g,i)=>{
    const cue=element(0xbb,num(0xb3,g.t),element(0xb7,num(0xf7,1),element(0xf1,u32(offset))))
    offset+=clusters[i].length
    return cue
  }))
  const index=cues(info.length+tracks.length+cues(0).length)
  const body=[info,tracks,index,...clusters]
  return new File([header,u32(0x18538067),u32(0x10000000+size(body)),...body],'studio-22.webm',{type:'video/webm'})
}

export function canRenderClip():boolean {
  return typeof VideoEncoder==='function' && typeof VideoFrame==='function' &&
    typeof VideoEncoder.isConfigSupported==='function' && typeof document!=='undefined'
}

export async function renderClip(draw:(ctx:CanvasRenderingContext2D,t:number)=>void,
  signal:AbortSignal, progress:(fraction:number)=>void, maxQueued:1|3=3):Promise<File> {
  if(!canRenderClip())throw Error('Video export needs a recent browser. Try Chrome or save a still photo.')
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=side
  const ctx=canvas.getContext('2d',{alpha:false})
  if(!ctx)throw Error('Canvas unavailable. Close other tabs and try again.')
  let encoder:VideoEncoder|undefined, hidden=false, last=-1
  const stop=()=>{if(encoder&&encoder.state!=='closed')encoder.close()}
  const visibility=()=>{if(document.hidden){hidden=true;stop()}}
  const check=()=>{
    if(signal.aborted)throw new DOMException('Video export cancelled.','AbortError')
    if(hidden||document.hidden)throw Error('Video paused when you left the app. Keep it open and try again.')
  }
  const report=(v:number)=>{if(v>last){last=v;progress(v)}}
  const pause=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))
  signal.addEventListener('abort',stop)
  document.addEventListener('visibilitychange',visibility)
  try{
    check()
    report(0)
    for(const codec of ['avc1.42E028','vp8']){
      const avc=codec!=='vp8'
      const config:VideoEncoderConfig={
        codec,width:side,height:side,framerate:fps,bitrate:8_000_000,latencyMode:'quality',
        ...(avc?{avc:{format:'avc' as const}}:{})
      }
      const support=await VideoEncoder.isConfigSupported(config).catch(()=>null)
      check()
      if(!support?.supported)continue
      const samples:Sample[]=[]
      let description:Bytes|undefined, failed=false, drawing=false
      try{
        encoder=new VideoEncoder({
          output(chunk,metadata){
            const extra=metadata?.decoderConfig?.description
            if(extra){
              const data=ArrayBuffer.isView(extra)?new Uint8Array(extra.buffer,extra.byteOffset,extra.byteLength):new Uint8Array(extra)
              description=data.slice()
            }
            if(chunk.timestamp!==time(samples.length)){failed=true;return}
            const data=zeros(chunk.byteLength)
            chunk.copyTo(data)
            samples.push({key:chunk.type==='key',data})
          },
          error(){failed=true}
        })
        encoder.configure(config)
        let yielded=performance.now()
        for(let i=0;i<count;i++){
          check()
          // Bound outstanding raw frames, and let the browser paint and handle Cancel.
          const start=performance.now()
          while(encoder.encodeQueueSize>=maxQueued&&!failed){
            if(performance.now()-start>12000)throw Error('Encoder stalled')
            await pause(8)
            check()
          }
          if(failed)break
          drawing=true
          ctx.save()
          try{draw(ctx,i/(count-1))}finally{ctx.restore()}
          if(ctx.isContextLost?.())throw Error('The video canvas was interrupted. Close other tabs and try again.')
          drawing=false
          const frame=new VideoFrame(canvas,{timestamp:time(i),duration:time(i+1)-time(i)})
          try{encoder.encode(frame,{keyFrame:i%fps===0})}finally{frame.close()}
          report((i+1)/(count+1))
          if(performance.now()-yielded>=25){await pause(0);yielded=performance.now()}
        }
        if(failed)continue
        let timer:number|undefined
        try {
          await Promise.race([encoder.flush(),new Promise<never>((_,reject)=>{
            timer=window.setTimeout(()=>reject(Error('Encoder timed out')),20000)
          })])
        }finally{clearTimeout(timer)}
        check()
        if(failed||samples.length!==count||!samples[0].key||(avc&&!description))continue
        const clip=avc?mp4(samples,description!):webm(samples)
        report(1)
        return clip
      }catch(e){
        check()
        if(drawing)throw e
        // Hardware support can disappear after a successful capability probe.
      }finally{stop();encoder=undefined}
    }
    check()
    throw Error('Couldn’t encode a video. Close other apps, retry in Chrome, or save a still photo.')
  }finally{
    stop()
    signal.removeEventListener('abort',stop)
    document.removeEventListener('visibilitychange',visibility)
    canvas.width=canvas.height=0
  }
}
