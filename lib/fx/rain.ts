// A portrait through a wet window. All water paths are functions of the
// playhead, so scrubbing and saving a frame never depend on playback history.
type Context = CanvasRenderingContext2D
type Point = [number,number]
const {sin,cos,min,max,PI}=Math
const span=1024, height=768, tau=PI*2
const smooth=(a:number,b:number,t:number)=>{
  const x=min(1,max(0,(t-a)/(b-a)))
  return x*x*(3-2*x)
}
function buffer(w:number,h=w) {
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  const c=canvas.getContext('2d')
  if(!c)throw Error('Couldn’t open the rain effect.')
  return c
}
function stops(g:CanvasGradient,...colors:string[]) {
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}
function light(c:Context,x:number,y:number,r:number,color:string) {
  c.fillStyle=stops(c.createRadialGradient(x,y,0,x,y,r),color+'76',color+'25',color+'00')
  c.fillRect(x-r,y-r,r*2,r*2)
}
function oval(c:Context,x:number,y:number,w:number,h:number,color:string,angle=0) {
  c.fillStyle=color
  c.beginPath()
  c.ellipse(x,y,w,h,angle,0,tau)
  c.fill()
}

// Fixed reflections on each lens. The bright caustic is opposite the rim light.
function lens() {
  const c=buffer(104)
  c.translate(52,52)
  const gradient=c.createRadialGradient(-3,7,0,0,0,39)
  gradient.addColorStop(0,'#07153300')
  gradient.addColorStop(.65,'#08152e36')
  gradient.addColorStop(.9,'#03091cc9')
  gradient.addColorStop(1,'#0f214289')
  c.fillStyle=gradient
  c.beginPath();c.arc(0,0,39,0,tau);c.fill()
  c.lineCap='round'
  for(const [r,a,b,width,tint] of [
    [40,.25,2.16,4,'#060c2170'],[38,3.05,4.7,2,'#e0fbffc9'],
    [32,.6,2.2,7,'#c5edff9b'],[35,1.14,1.86,3,'#d9fcff'],
    [34,5.6,6.1,3,'#ffd2bbab']
  ] as const){
    c.beginPath();c.arc(0,0,r,a,b);c.strokeStyle=tint;c.lineWidth=width;c.stroke()
  }
  oval(c,-14,-25,12,5,'#edffffee',-.51)
  oval(c,-25,-14,3,4,'#fff')
  oval(c,15,20,9,4,'#ffdfbfc7',-.52)
  return c.canvas
}

// A pair of slightly different hand-drawn twos and a quick trailing flourish.
// Precompute curve lengths so the fingertip moves at writing speed.
function stroke(points:Point[]) {
  const path:[number,number,number][]=[[...points[0],0]]
  let distance=0
  for(let i=0;i+3<points.length;i+=3){
    const [a,b,c,d]=points.slice(i,i+4)
    for(let n=1;n<=30;n++){
      const u=n/30,v=1-u
      const at=(k:number)=>v*v*v*a[k]+3*v*v*u*b[k]+3*v*u*u*c[k]+u*u*u*d[k]
      const x=at(0),y=at(1),prev=path[path.length-1]
      distance+=Math.hypot(x-prev[0],y-prev[1])
      path.push([x,y,distance])
    }
  }
  return (g:Context,progress:number,width:number)=>{
    if(progress<=0)return
    const limit=distance*progress
    g.save()
    g.beginPath()
    g.moveTo(...points[0])
    let x=0,y=0
    for(let i=1;i<path.length;i++){
      const [px,py,dist]=path[i-1],[qx,qy,end]=path[i]
      const p=min(1,(limit-dist)/(end-dist))
      x=px+(qx-px)*p;y=py+(qy-py)*p
      g.lineTo(x,y)
      if(p<1)break
    }
    g.lineCap=g.lineJoin='round'
    g.lineWidth=width+10;g.strokeStyle='#0a2849ce';g.stroke()
    g.lineWidth=width+5;g.strokeStyle='#ecfbfff0';g.stroke()
    g.globalCompositeOperation='destination-out'
    g.lineWidth=width;g.strokeStyle='#000';g.stroke()
    // A little ridge of water down one edge of the finger track.
    g.globalCompositeOperation='source-over'
    g.translate(0,width*.39)
    g.lineWidth=1.6;g.strokeStyle='#bdeeff85';g.stroke()
    g.restore()
    if(progress<1){
      const intensity=smooth(0,.07,progress)*(1-smooth(.88,1,progress))
      g.save();g.globalAlpha=intensity
      light(g,x,y,width*1.5,'#a2e6ff')
      oval(g,x+width*.45,y,4,6,'#d9faffc9',.63)
      g.restore()
    }
  }
}
const twoA=stroke([[91,529],[97,444],[266,397],[220,499],[205,538],[148,586],[101,650],[140,630],[202,614],[269,613]])
const twoB=stroke([[277,483],[296,397],[452,380],[401,476],[375,525],[329,546],[290,606],[330,584],[387,566],[451,578]])
const slash=stroke([[132,695],[222,648],[404,601],[515,614]])

export function rain(photo:HTMLImageElement) {
  // Two 640 × 480 surfaces (~2.35 MiB combined), no per-frame pixel readback.
  const fog=buffer(640,480), wet=buffer(640,480), reflection=lens()
  const scale=fog.canvas.width/span
  const w=photo.naturalWidth,h=photo.naturalHeight
  let seed=2222
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const soft=buffer(40,30)
  soft.drawImage(photo,0,0,w,h*.75,0,0,40,30)
  fog.scale(scale,scale)
  fog.drawImage(soft.canvas,0,0,span,height)
  soft.canvas.width=soft.canvas.height=0
  fog.fillStyle=stops(fog.createLinearGradient(0,0,1024,560),'#285781a9','#56718fb5','#35507b65','#38254ea8')
  fog.fillRect(0,0,span,height)
  light(fog,130,500,380,'#99defa')
  light(fog,1030,140,360,'#ff775f')
  light(fog,370,190,430,'#163571')
  // City lights reflected in the edges of the pane.
  for(let i=0;i<26;i++){
    const side=i%2,x=side?1010-random()*134:random()*175
    const y=random()*687,r=9+random()*32
    const color=side?(i%3?'#ff9972':'#ff5169'):(i%3?'#58d4ff':'#fff6bd')
    light(fog,x,y,r*2.1,color)
    oval(fog,x,y,r,r,color+'51')
  }
  for(let i=0;i<6300;i++){
    fog.fillStyle=i%2?'#dbfbff37':'#00244922'
    fog.fillRect(random()*span,random()*height,1.8,2+random()*2)
  }

  function drop(c:Context,x:number,y:number,r:number,stretch:number){
    c.save()
    c.translate(x,y)
    c.scale(1,stretch)
    if(r>4.5){
      // A convex drop refracts an inverted wider view of its surroundings.
      c.save()
      c.beginPath();c.arc(0,0,r,0,tau);c.clip()
      c.rotate(PI)
      const field=min(334,12*r+40)
      const u=max(0,min(span-field,x-field*.5)),v=max(0,min(span-field,y-field*.5))
      c.drawImage(photo,u*w/span,v*h/span,field*w/span,field*h/span,-r,-r,2*r,2*r)
      c.restore()
    }
    const half=r*(52/39)
    c.drawImage(reflection,-half,-half,2*half,2*half)
    c.restore()
  }
  for(let i=0;i<940;i++){
    const x=random()*span,y=random()*height
    const r=1.2+random()**5*8.4
    drop(fog,x,y,r,.78+random()*.49)
  }
  const runs=Array.from({length:26},(_,i)=>({
    x:22+(i+random())*37.8,y:-120+random()*630,
    start:random()*.51-.19,delta:350+random()*570,r:5+random()**2*13,
    phase:random()*tau
  }))
  const fade=wet.createLinearGradient(0,0,0,wet.canvas.height)
  fade.addColorStop(0,'#000')
  fade.addColorStop(.83,'#000')
  fade.addColorStop(1,'#0000')

  return {
    draw(c:Context,t:number){
      c.drawImage(photo,0,0,span,span)
      if(t>=.94)return
      wet.clearRect(0,0,640,480)
      wet.save()
      wet.scale(scale,scale)
      // Keep the face legible through the glass while mist builds at the edges.
      wet.globalAlpha=.7+.25*smooth(0,.12,t)
      wet.drawImage(fog.canvas,0,0,span,height)
      wet.globalAlpha=1
      wet.globalCompositeOperation='destination-out'
      wet.fillStyle=stops(wet.createRadialGradient(565,326,42,565,326,433),'#000c','#0005','#0000')
      wet.fillRect(0,0,span,height)
      wet.globalCompositeOperation='source-over'
      twoA(wet,smooth(.06,.23,t),38)
      twoB(wet,smooth(.24,.403,t),37)
      slash(wet,smooth(.418,.504,t),20)
      for(const d of runs){
        const v=max(0,t-d.start)
        const y=d.y+d.delta*(.05*v+2.45*v*v)
        if(y>height+266||y< -32)continue
        const drift=(p:number)=>d.x+sin(d.phase+p*.028)*2.2+sin(p*.017)*1.4
        const x=drift(y)
        const tail=min(225,y-d.y)
        const r=d.r*(.82+.25*smooth(0,.23,v))
        if(tail>2){
          wet.beginPath();wet.moveTo(x,y)
          for(let i=1;i<=10;i++){
            const p=y-i*tail*.1
            wet.lineTo(drift(p),p)
          }
          wet.lineCap=wet.lineJoin='round'
          wet.strokeStyle=stops(wet.createLinearGradient(x,y,x,y-tail),'#0009','#0000')
          wet.lineWidth=r*.86
          wet.globalCompositeOperation='destination-out';wet.stroke()
          wet.globalCompositeOperation='source-over'
          wet.lineWidth=1.4;wet.strokeStyle='#bcecff50';wet.stroke()
        }
        drop(wet,x,y,r,1+.67*smooth(.015,.17,v))
      }
      // A single curved wipe ends on the exact original pixels.
      if(t>.575){
        wet.translate(512,1450)
        const sweep=smooth(.575,.93,t)
        wet.rotate(-2.28+1.42*sweep)
        wet.globalCompositeOperation='destination-out'
        wet.fillStyle='#000';wet.fillRect(0,-1910,1910,1910)
        wet.globalCompositeOperation='source-over'
        wet.fillStyle=stops(wet.createLinearGradient(0,-4,0,32),'#ecfcffb0','#2141646a','#19477300')
        wet.fillRect(0,-4,1910,36)
        for(let i=0;i<65;i++){
          const radial=716+i*13
          oval(wet,radial,sin(i*1.3)*2,3+sin(i*3.2),2,'#d0f1ffad')
        }
      }
      wet.restore()
      // Restrict the glass to the upper three quarters, above any captions.
      wet.globalCompositeOperation='destination-in'
      wet.fillStyle=fade
      wet.fillRect(0,0,640,480)
      wet.globalCompositeOperation='source-over'
      c.drawImage(wet.canvas,0,0,span,height)
    },
    dispose(){
      for(const buffer of [fog.canvas,wet.canvas,reflection])buffer.width=buffer.height=0
    }
  }
}
