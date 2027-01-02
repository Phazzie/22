// Square exposures on continuous perforated reversal stock. A travelling
// light above the glass is independent of the film and of the red pencil.
type Ctx=CanvasRenderingContext2D
const {sin,cos,min,max,PI}=Math
const pitch=720,half=450,amber='#ffbc59'
const limit=(x:number)=>min(1,max(0,x))
function ease(a:number,b:number,t:number){
  const u=limit((t-a)/(b-a))
  return u*u*(3-2*u)
}
function pad(w:number,h=w){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  return canvas.getContext('2d')!
}
function tint(g:CanvasGradient,...colors:string[]){
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}
function line(c:Ctx,x:number,y:number,x2:number,y2:number,width:number,color:string){
  c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2)
  c.lineWidth=width;c.strokeStyle=color;c.stroke()
}
function print(c:Ctx,text:string,x:number,y:number,size:number,color=amber){
  c.fillStyle=color;c.textAlign='center';c.textBaseline='middle'
  c.font='bold '+size+'px monospace';c.fillText(text,x,y)
}
function table(){
  const g=pad(512)
  g.scale(.5,.5)
  g.fillStyle=tint(g.createRadialGradient(450,410,190,470,445,698),
    '#fff9d9','#ffefcb','#f1d8b3','#849d95','#263648')
  g.fillRect(0,0,1024,1024)
  // Frosted glass and calibration ticks under the acetate.
  for(let i=0;i<2750;i++){
    g.fillStyle=i%2?'#03425418':'#fffbde42'
    g.fillRect((i*281.2)%1024,(i*64.2+i*i*.144)%1024,2.1,2.1)
  }
  for(const y of [0,1024]){
    g.save()
    if(y) {g.translate(1024,1024);g.rotate(PI)}
    g.fillStyle=tint(g.createLinearGradient(0,0,0,54),'#0a1a28','#38484b','#93a5a1','#1f303a','#0d1424')
    g.fillRect(0,0,1024,54)
    for(let x=0;x<=1024;x+=12){
      const length=x%120===0?20:x%60===0?12:7
      line(g,x,54,x,54-length,2,'#e6d8bc')
    }
    for(const x of [35,989]){
      g.beginPath();g.arc(x,20,12,0,2*PI)
      g.fillStyle='#141a23';g.fill()
      g.strokeStyle='#93a9a7';g.lineWidth=2;g.stroke()
      line(g,x-6,26,x+6,14,4,'#7d8e90')
    }
    g.fillStyle=tint(g.createLinearGradient(0,54,0,95),'#07171979','#10172d00')
    g.fillRect(0,54,1024,41)
    g.restore()
  }
  return g.canvas
}
function acetate(){
  const g=pad(pitch,half*2)
  g.translate(pitch/2,half)
  const strip=new Path2D()
  strip.rect(-pitch/2,-half,pitch,2*half)
  for(const y of [-396,396])for(let x=-300;x<=300;x+=120){
    strip.roundRect(x-24,y-31,48,62,8)
  }
  g.fillStyle=tint(g.createLinearGradient(0,-half,0,half),
    '#332124','#1b1821','#0e1721','#15101b','#322021')
  g.fill(strip,'evenodd')
  g.save();g.clip(strip,'evenodd')
  g.strokeStyle='#eff8e74f';g.lineWidth=3;g.stroke(strip)
  for(let i=0;i<71;i++){
    const x=(i*102.768)%720-360
    line(g,x,-450,x+3,-394+(i*5.7)%79,1,'#ffc4a31d')
  }
  for(const y of [-441,440]){
    line(g,-360,y,360,y,2,'#f5b87a82')
    for(let i=0;i<29;i++){
      const x=135+i*6
      line(g,x,y-4,x,y+4,i%3===1?5:2,'#eeb065b0')
    }
  }
  // The gap between gate and perforations carries the exposure numbers.
  print(g,'STUDIO',-254,-346,26)
  print(g,'COLOR  400',2,-346,23)
  print(g,'K • 22',255,-346,24)
  print(g,'135 / 36',258,346,21)
  for(let i=0;i<33;i++)g.fillRect(-316+i*5,336,i%4===1?4:2,18)
  for(const x of [-340,340]){
    line(g,x,-327,x,326,2,'#fff7ea2f')
    for(let y=-320;y<326;y+=32)g.fillRect(x-3,y,6,2)
  }
  g.restore()
  return g.canvas
}

export function contact(photo:HTMLImageElement){
  const light=table(),film=acetate()
  // Adjacent test exposures share one reduced, silver-toned print.
  const proof=pad(480)
  proof.drawImage(photo,0,0,480,480)
  proof.globalCompositeOperation='color'
  proof.fillStyle='#747474';proof.fillRect(0,0,480,480)
  proof.globalCompositeOperation='multiply'
  proof.fillStyle=tint(proof.createLinearGradient(0,0,480,480),'#91bec8','#f8d19b')
  proof.fillRect(0,0,480,480)
  proof.globalCompositeOperation='source-over'

  // Build the wax stroke in three passes of broken pigment. Each point is
  // indexed by travel rather than frame count, including the overlap at 12.
  const loop=Array.from({length:199},(_,i)=>{
    const u=i/198,a=-1.93+u*2.285*PI
    const r=431+sin(3*a)*12+cos(5*a)*4+8*sin(u*19)+.94*sin(i*2.3)
    const x=cos(a)*(r+15)+31*(u-.5)
    const y=sin(a)*(r-1)-8+17*sin(a*2)
    return {x,y}
  })
  function pencil(c:Ctx,t:number){
    const u=ease(2.99,4.26,t)
    if(u===0)return
    c.save()
    c.lineCap='round';c.lineJoin='round'
    const n=u*(loop.length-1)
    for(const [w,d,color] of [[24,0,'#840c1790'],[18,0,'#f32731'],[4,-12,'#ff5254e0'],[2,11,'#fe2634']] as const){
      c.beginPath()
      for(let i=0;i<=n;i++){
        const {x,y}=loop[i],p=1+(d+sin(i*1.71)*1.12)/429
        if(w<6 && i%29===4)c.moveTo(x*p,y*p)
        else c.lineTo(x*p,y*p)
      }
      const j=Math.floor(n)
      if(j<loop.length-1){
        const a=loop[j],b=loop[j+1]
        c.lineTo(a.x+(b.x-a.x)*(n-j),a.y+(b.y-a.y)*(n-j))
      }
      c.strokeStyle=color;c.lineWidth=w;c.stroke()
    }
    // A second, much quicker flick beside the frame number.
    const tick=ease(4.24,4.51,t)
    const a=min(tick*2.6,1),b=max(0,(tick-.385)/.615)
    if(a)line(c,42,360,42+31*a,360+27*a,15,'#fe3032')
    if(b)line(c,73,387,73+72*b,387-53*b,16,'#fe3032')
    c.restore()
  }
  function draw(c:Ctx,f:number){
    const t=limit(f)*7
    if(t>=6.31){c.drawImage(photo,0,0,1024,1024);return}
    const pull=ease(.06,1.64,t),settle=ease(1.88,3.5,t)
    const punch=ease(5.02,6.31,t)
    const angle=(.046-.183*pull+.056*settle+.018*sin(t*1.78))*(1-punch)
    const zoom=1.089-.425*pull+.241*settle+.031*ease(3.28,5.16,t)
    const scale=zoom+(1024/652-zoom)*punch
    // The gate overshoots by seven pixels as each sprocket engages.
    const feed=(a:number)=>ease(a,a+.76,t)+.01*sin(PI*ease(a+.64,a+.92,t))
    const offset=pitch*(2-feed(.46)-feed(1.84))
    c.save()
    c.drawImage(light,0,0,1024,1024)
    c.translate(512,512+(8*sin(t*1.6)-5)*(1-punch))
    c.rotate(angle);c.scale(scale,scale)
    c.fillStyle=tint(c.createLinearGradient(0,450,0,486),'#241824a0','#43264100')
    c.fillRect(-1150,450,2300,36)
    // Perforation light is warm and slightly dimmer than the platen.
    c.fillStyle='#cd94696b';c.fillRect(-1150,-450,2300,900)
    for(let i=-4;i<=2;i++){
      const x=i*pitch+offset
      if((Math.abs(x)-360)*scale>604)continue
      c.drawImage(film,x-360.25,-half,pitch+.5,half*2)
      const active=i===0
      print(c,String(22+i),x,347,34,active?'#ffdf73':amber)
      line(c,x-77,340,x-52,347,4,amber)
      line(c,x-52,347,x-77,353,4,amber)
      const left=x-326
      if(active)c.drawImage(photo,left,-326,652,652)
      else{
        const sample=i===-2?292:i===-1?405:330
        const gap=480-sample
        c.drawImage(proof.canvas,gap*(i%2?.33:.68),gap*.29,sample,sample,left,-326,652,652)
        c.fillStyle=i%2?'#bc441433':'#0f244552'
        c.fillRect(left,-326,652,652)
      }
      c.strokeStyle='#170c1699';c.lineWidth=3;c.strokeRect(left-2,-328,656,656)
    }
    // Keep the light sweep on the glass, independent of film travel.
    c.save()
    c.beginPath();c.rect(-1100,-half,2200,900);c.clip()
    const x=1040-2050*ease(.24,3.2,t)
    c.fillStyle=tint(c.createLinearGradient(x-280,90,x+140,-96),
      '#fffad900','#fcdda414','#e1f1ff36','#c7efff06','#ffffff00')
    c.fillRect(-1100,-450,2200,900)
    c.restore()
    c.globalAlpha=1-ease(5.79,6.26,t)
    pencil(c,t)
    c.restore()
  }
  return {draw,dispose(){for(const surface of [film,light,proof.canvas])surface.width=surface.height=0}}
}
