type Ctx=CanvasRenderingContext2D
const {PI,sin,cos}=Math
const tau=PI*2
function ease(t:number){
  const k=Math.max(0,Math.min(1,t))
  return k*k*(3-2*k)
}
function plate(w:number) {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=w
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Couldn’t prepare the engraving. Please try again.')
  return ctx
}
function circle(c:Ctx,x:number,y:number,r:number) {
  c.beginPath()
  c.arc(x,y,r,0,tau)
}
function foil(c:Ctx){
  const g=c.createLinearGradient(-330,-440,300,310)
  for(const [u,col] of [[0,'#99512b'],[.22,'#ffe7a7'],[.38,'#e5954b'],[.56,'#fff4be'],[.72,'#f9b469'],[.84,'#ffe0a2'],[1,'#9c4e21']] as const)g.addColorStop(u,col)
  return g
}
function rose(c:Ctx,x:number,y:number,r:number,n:number,w:number,color:string) {
  c.lineWidth=w;c.strokeStyle=color
  for(let k=0;k<n;k++) {
    c.beginPath()
    for(let j=0;j<=900;j++){
      const a=tau*j/900
      const radius=r*(.835+.108*cos(16*a+k*tau/n)+.048*cos(32*a-k*tau/n))
      c.lineTo(x+cos(a)*radius,y+sin(a)*radius)
    }
    c.closePath();c.stroke()
  }
}

function title(c:Ctx,text:string,size:number,y:number,width:number) {
  c.save()
  c.translate(0,y)
  c.textAlign='center';c.textBaseline='middle'
  c.font='bold '+size+'px Georgia,serif'
  const rendered=c.measureText(text).width
  c.scale(width/rendered,1)
  c.lineJoin='round'
  c.lineWidth=7;c.strokeStyle='#041c22'
  c.strokeText(text,0,4);c.fillStyle='#502514';c.fillText(text,0,4)
  c.fillStyle=foil(c);c.fillText(text,0,0)
  c.restore()
}

// An imaginary square souvenir. Vary the width of each intaglio stroke
// according to the light falling on the photograph, preserving its geometry.
export function mint(photo:HTMLImageElement) {
  const etched=plate(1024),border=plate(1024),seal=plate(280)
  etched.drawImage(photo,0,0,1024,1024)
  const img=etched.getImageData(0,0,1024,1024)
  const d=img.data
  let seed=10222
  for(let y=0;y<1024;y++)for(let x=0;x<1024;x++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const i=(x+y*1024)*4
    const lum=Math.min(1,((.28*d[i]+.59*d[i+1]+.13*d[i+2])/255)**.74)
    const a=sin((y+x*.22+4*sin(y*.026+x*.014))*1.05)
    const b=sin((x-y*.28+6*cos(y*.018-x*.013))*.87)
    const paper=(seed/4294967296-.5)*.088
    const m=.32*lum+.68*ease((lum-.5)*3.4+a*1.05+b*.39+paper+.57)
    d[i]=10+m*201+paper*92;d[i+1]=26+m*199+paper*100;d[i+2]=29+m*141+paper*100
  }
  etched.putImageData(img,0,0)
  seal.translate(140,140)
  circle(seal,0,0,128);seal.fillStyle='#061c22';seal.fill()
  rose(seal,0,0,136,10,.98,'#ffd78b')
  rose(seal,0,0,106,10,1,'#73b598')
  circle(seal,0,0,74);seal.strokeStyle='#eabe79';seal.lineWidth=3;seal.stroke()
  title(seal,'22',97,8,109)
  const b=border
  b.translate(512,512)
  b.fillStyle='#021b1c';b.fillRect(-512,-512,1024,1024)
  b.lineWidth=.9
  for(let k=0;k<320;k++){
    b.strokeStyle=k%6===0?'#9b804d':'#165954'
    b.beginPath()
    for(let j=-530;j<=530;j+=4) b.lineTo(j,(k-160)*3.6+13*sin(k*.27+j*.031)+11*cos(j*.079+k*.14))
    b.stroke()
  }
  rose(b,0,-25,506,24,1.1,'#82c1a3')
  rose(b,0,-25,448,18,1,'#e9b161')
  for(const s of [8,14,25,30,39]) {
    b.strokeStyle=foil(b);b.lineWidth=s===25?8:2
    b.strokeRect(-512+s,-512+s,1024-2*s,1024-2*s)
  }
  for(let i=0;i<180;i++){
    const a=i/180*tau
    b.save()
    b.translate(0,-25); b.rotate(a)
    b.fillStyle=i%5===0?'#fff5bc':'#af9459'
    b.fillRect(-1.5,345,3,i%5===0?30:14)
    b.restore()
  }
  circle(b,0,-25,345);b.lineWidth=13;b.strokeStyle='#011416';b.stroke()
  b.lineWidth=5;b.strokeStyle=foil(b);b.stroke()
  b.globalCompositeOperation='destination-out'
  circle(b,0,-25,342);b.fill()
  b.globalCompositeOperation='source-over'
  for(const y of [-416,414]){
    b.fillStyle='#052021';b.strokeStyle=foil(b);b.lineWidth=3
    b.beginPath()
    b.arc(273,y,46,-PI/2,PI/2);b.arc(-273,y,46,PI/2,PI*1.5)
    b.closePath();b.fill();b.stroke()
  }
  title(b,'IN KARI WE TRUST',49,-412,510)
  title(b,'Kari MFing Morrison',59,418,526)

  function draw(c:Ctx,t:number) {
    c.save()
    c.translate(512,512)
    const pull=ease((t-.095)/.37)
    const exit=ease((t-.795)/.205)
    const zoom=1+(1-pull)*.75+exit*1.25
    const side=512+(1-exit)*(73+320*(1-pull))
    const offset=-25*pull*(1-exit)
    c.drawImage(photo,-side,-side+offset,2*side,2*side)
    const print=ease(t/.28)*(1-exit)
    c.globalAlpha=print
    c.drawImage(etched.canvas,-side,-side+offset,2*side,2*side)
    c.scale(zoom,zoom)
    c.translate(0,25*(1-pull+exit))
    c.globalAlpha=1
    c.drawImage(border.canvas,-512,-512)
    for(const x of [-395,395])for(const y of [-395,395]){
      c.save();c.translate(x,y)
      c.rotate((1-pull)*Math.sign(x*y)*1.27)
      c.drawImage(seal.canvas,-115,-115,230,230)
      c.restore()
    }
    const beam=t*2920-1480
    c.globalCompositeOperation='screen'
    const wave=c.createLinearGradient(beam-290,-95,beam+290,95)
    for(const [u,col] of [[0,'#41206500'],[.2,'#4c15ba44'],[.34,'#266aa65a'],[.44,'#0aa7866b'],[.52,'#f6eb9d86'],[.58,'#b67d4a54'],[.68,'#e4195049'],[.9,'#5823af2e'],[1,'#9f2ced00']] as const)wave.addColorStop(u,col)
    c.fillStyle=wave;c.fillRect(-512,-512,1024,1024)
    c.restore()
  }
  return {draw,dispose:()=>{for(const c of [border,etched,seal])c.canvas.width=c.canvas.height=0}}
}
