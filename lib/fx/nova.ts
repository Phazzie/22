// Each particle has a home in the actual photograph. A cloud shaped like 22
// unwinds into a rotating galactic disc, then the stars return to those homes.
type Ctx = CanvasRenderingContext2D
const {sin,cos,PI,sqrt,pow} = Math
const TAU=2*PI
function smooth(a:number,b:number,v:number) {
  const k=Math.max(0,Math.min(1,(v-a)/(b-a)))
  return k*k*(3-2*k)
}
const lerp=(a:number,b:number,w:number)=>a+(b-a)*w
function surface(size:number) {
  const node=document.createElement('canvas')
  node.width=node.height=size
  const c=node.getContext('2d')
  if(!c)throw Error('Close some other apps, then try again.')
  return c
}
function light(c:Ctx,x:number,y:number,rx:number,ry:number,color:string) {
  c.save()
  c.translate(x,y)
  c.scale(rx,ry)
  const g=c.createRadialGradient(0,0,0,0,0,1)
  g.addColorStop(0,color)
  g.addColorStop(1,'transparent')
  c.fillStyle=g
  c.fillRect(-1,-1,2,2)
  c.restore()
}
function spike(c:Ctx,x:number,y:number,r:number,angle:number) {
  c.save()
  c.translate(x,y)
  c.rotate(angle)
  light(c,0,0,r,r*.044,'#ffd5aecc')
  light(c,0,0,r*.035,r*.76,'#ebf5ffcc')
  light(c,0,0,r*.22,r*.22,'#ffe3bfab')
  c.restore()
}

export function nova(photo:HTMLImageElement) {
  let seed=22061999
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
  const sample=surface(88)
  sample.imageSmoothingQuality='high'
  sample.drawImage(photo,0,0,88,88)
  const pixels=sample.getImageData(0,0,88,88).data
  // A resolution-independent stencil for the two hand-cut numerals.
  sample.clearRect(0,0,88,88)
  sample.lineWidth=6.3
  sample.lineJoin='round'
  sample.lineCap='round'
  for (const x of [10,49]) {
    sample.beginPath()
    sample.moveTo(x,31)
    sample.bezierCurveTo(x+3,12,x+35,14,x+28,34)
    sample.bezierCurveTo(x+24,46,x+7,52,x-1,68)
    sample.lineTo(x+28,68)
    sample.stroke()
  }
  const mask=sample.getImageData(0,0,88,88).data
  const stencil:number[]=[]
  for(let i=0;i<88*88;i++)if(mask[4*i+3]>120)stencil.push(i)
  sample.canvas.width=sample.canvas.height=0

  const nebula=surface(640)
  nebula.fillStyle='#040413'
  nebula.fillRect(0,0,640,640)
  nebula.globalCompositeOperation='lighter'
  for(let n=0;n<1150;n++) {
    const a=rand()*8, r=22+a*44+rand()*75
    const x=320+r*cos(a),y=320+r*sin(a)*.69-x*.26+82
    const w=8+rand()*70
    light(nebula,x,y,w,w*.65,rand()>.55?'#41135409':'#2818660a')
  }
  for(let n=0;n<2100;n++){
    const d=rand()**5*1.35+.35
    nebula.fillStyle=n%3?'#f3d7ed':'#8ecbff'
    nebula.globalAlpha=rand()*.68
    nebula.fillRect(rand()*640,rand()*640,d,d)
  }

  // A CPU light buffer batches thousands of photo-colored stars into one
  // canvas upload. Each radius has a cached point-spread function.
  const plane=surface(512)
  function lightBuffer(side:number){
    plane.canvas.width=plane.canvas.height=side
    const frame=plane.createImageData(side,side)
    const black=new Uint32Array(frame.data.buffer)
    const pixelsOut=frame.data
    for(let k=3;k<pixelsOut.length;k+=4)pixelsOut[k]=255
    const opaque=black[0]
    const kernels=Array.from({length:side===512?30:58},(_,s)=>{
      const offsets:number[]=[],weights:number[]=[]
      const mid=s>>1
      for(let j=-mid;j<=mid;j++) for(let i=-mid;i<=mid;i++){
        const r=2*sqrt(i*i+j*j)/s
        if(r>=1)continue
        offsets.push((i+j*side)*4)
        weights.push(.8*(1-smooth(.115,.31,r))+.28*(1-r)**2)
      }
      return {offsets:new Int32Array(offsets),weights:new Float32Array(weights)}
    })
    return {side,frame,black,pixelsOut,kernels,opaque}
  }
  let buffer:ReturnType<typeof lightBuffer>|undefined
  const colors=[[253,22,45],[255,60,61],[255,140,97],[255,230,194],[254,46,101],
    [175,102,255],[114,175,255],[90,225,255],[255,163,72],[255,234,208]]
  const points=Array.from({length:88*88},(_,i)=>{
    const x=(i%88-43.5)*(1024/88), y=((i/88|0)-43.5)*(1024/88)
    const k=i*4
    const intensity=(pixels[k]*.26+pixels[k+1]*.64+pixels[k+2]*.10)/255
    const color=[pixels[k]+25,pixels[k+1]+25,pixels[k+2]+25]
    const m=stencil[Math.floor(rand()*stencil.length)]
    const a=rand()*TAU, radius=102+570*rand()**1.45
    const spiral=(i%4)*PI*.5+radius*.006+rand()*.58+rand()**6*TAU
    const startColor=rand()**4*3.95|0
    return {x,y,color,intensity,
      sx:(m%88-43.5+rand())*10.95,sy:((m/88|0)-43.5+rand())*10.95,sz:rand()*44-22,
      radius,spiral,a,scatter:(rand()-.5)*(rand()**4*242+36),fall:rand(),
      startColor,midColor:radius<180 ? (i%3?8:9) : [4,5,5,6,7,9,8,2][i%8],
      size:rand()**3,dist:sqrt(x*x+y*y)/725}
  })
  // Shuffle the drawing order so that the front of the cloud has no scan lines.
  for(let i=points.length-1;i>0;i--){
    const j=Math.floor(rand()*(i+1))
    ;[points[i],points[j]]=[points[j],points[i]]
  }
  const dust=Array.from({length:150},()=>({a:rand()*TAU,r:rand()*700,z:rand(),d:rand()}))
  function draw(c:Ctx,t:number) {
    c.save()
    c.fillStyle='#05040b'
    c.fillRect(0,0,1024,1024)
    c.translate(512,512)
    const lift=smooth(.11,.43,t)
    const align=smooth(.46,.83,t)
    const fly=smooth(.22,.64,t)
    const focus=smooth(.58,.96,t)
    const gravity=lift*(1-smooth(.45,.67,t))
    const tilt=.42*sin(4*t)-.28 + lift*.3
    const ca=cos(tilt),sa=sin(tilt)
    const pitch=.37+.39*smooth(.23,.60,t)
    const spin=.16-.52*lift+.4*align
    c.save()
    c.rotate(spin*.7)
    const sky=1540+t*260
    c.drawImage(nebula.canvas,-sky/2,-sky/2,sky,sky)
    c.restore()
    c.globalCompositeOperation='lighter'
    if(t<.45) {
      c.globalAlpha=1-lift
      light(c,-200,0,322,439,'#ce0c2157')
      light(c,210,0,322,439,'#cf142c63')
    }
    c.globalAlpha=1
    if(gravity>.001){
      c.save()
      c.rotate(spin)
      c.globalAlpha=gravity
      light(c,0,0,703,131,'#ff4a2254')
      light(c,0,0,614,11,'#ff926578')
      light(c,0,0,320,225,'#ba173ab0')
      light(c,0,0,142,94,'#ff8e4f94')
      c.restore()
    }
    c.globalCompositeOperation='source-over'
    if (focus>0) {
      c.globalAlpha=focus
      c.drawImage(photo,-512,-512,1024,1024)
    }
    c.globalCompositeOperation='lighter'
    c.globalAlpha=1
    const cosine=cos(spin),sine=sin(spin)
    if(t<.925) {
      const side=c.canvas.width<=512?512:1024
      const scale=side/1024
      if(buffer?.side!==side)buffer=lightBuffer(side)
      const {frame,black,pixelsOut,kernels,opaque}=buffer
      black.fill(opaque)
      for(const p of points){
        const u=smooth(.116+.097*p.fall,.37+.12*p.fall,t)
        const v=smooth(.395+.09*p.dist+.07*p.fall,.632+.124*p.dist+.07*p.fall,t)
        const angle=p.spiral+fly*(2.47+155/p.radius)+.18*t
        const discX=p.radius*cos(angle), discZ=p.radius*sin(angle)
        const discY=discZ*pitch+p.scatter
        const depth=lerp(p.sz*ca-p.sx*sa,discZ*.72,u)*(1-v)
        const lens=1250/(1250-depth)
        const x=lerp(lerp(p.sx*ca+p.sz*sa,discX*cosine-discY*sine,u),p.x,v)*lens
        const y=lerp(lerp(p.sy+8*sin(t*11+p.a),discX*sine+discY*cosine,u),p.y,v)*lens
        const opacity=1-smooth(.66+p.dist*.09,.82+p.dist*.10,t)
        if(opacity<=0)continue
        const rgb=v>.43?p.color:colors[u>.43?p.midColor:p.startColor]
        const size=Math.min(kernels.length-1,Math.round(scale*lerp((7+17*p.size)*lens,17+21*p.intensity,v)))
        const xx=Math.round((512+x)*scale),yy=Math.round((512+y)*scale), radius=size>>1
        if(xx<radius||xx>=side-radius||yy<radius||yy>=side-radius)continue
        const {offsets,weights}=kernels[size]
        const alpha=opacity*lerp(.64+.24*sin(p.a+t*6),.26+p.intensity*.72,v)
        const o=(xx+yy*side)*4, r=rgb[0]*alpha, g=rgb[1]*alpha, b=rgb[2]*alpha
        for(let n=0;n<offsets.length;n++){
          const q=o+offsets[n], w=weights[n]
          pixelsOut[q]+=w*r
          pixelsOut[q+1]+=w*g
          pixelsOut[q+2]+=w*b
        }
      }
      plane.putImageData(frame,0,0)
      c.drawImage(plane.canvas,-512,-512,1024,1024)
    }
    c.globalAlpha=1
    if(gravity>.002) {
      c.save()
      c.rotate(spin)
      c.scale(1,pitch)
      const core=94+fly*48
      c.globalAlpha=gravity
      const shadow=c.createRadialGradient(0,0,0,0,0,core*1.09)
      shadow.addColorStop(0,'#02010c')
      shadow.addColorStop(.77,'#090313')
      shadow.addColorStop(1,'#10011100')
      c.globalCompositeOperation='source-over'
      c.fillStyle=shadow
      c.fillRect(-core*1.1,-core*1.1,core*2.2,core*2.2)
      c.globalCompositeOperation='lighter'
      for(let i=0;i<9;i++){
        c.strokeStyle=i===0?'#ffe6ae':'#ff964535'
        c.lineWidth=i===0?4:1.5
        c.beginPath()
        c.arc(0,0,core+i*2.9,0,TAU)
        c.stroke()
      }
      spike(c,core,0,193,.22)
      c.restore()
    }
    // Foreground streaks move at a different depth from the embedded stars.
    for(const q of dust){
      const d=(q.z+.17*t+.5*fly)%1
      const r=q.r/(1.12-d)
      if(r>790)continue
      const a=q.a+spin
      const x=cos(a)*r,y=sin(a)*r
      const strength=(1-smooth(.73,1,t))*(1-smooth(.83,1,d))
      c.globalAlpha=strength*(.36+.48*q.d)
      if(q.d>.9)spike(c,x,y,14+d*51,a+.04)
      else {
        c.strokeStyle='#ffdbbd'
        c.lineWidth=1+2*d
        c.beginPath();c.moveTo(x,y);c.lineTo(x*(1-.14*gravity)-1,y*(1-.14*gravity)-1);c.stroke()
      }
    }
    c.restore()
  }
  return {draw,dispose(){buffer=undefined;for(const c of [plane,nebula])c.canvas.width=c.canvas.height=0}}
}
