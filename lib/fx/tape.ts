// A flip-out 4:3 DV monitor. Its portrait fits between the status rails,
// so the operator can roll right up to the glass without clipping the print.
type Pen=CanvasRenderingContext2D
type Paint=string|CanvasGradient
const {PI,sin,cos,min,max,floor}=Math
const tau=2*PI
const x0=464, y0=490, half=282

function curve(a:number,b:number,t:number){
  const n=min(1,max(0,(t-a)/(b-a)))
  return n*n*(3-2*n)
}
function box(p:Pen,x:number,y:number,w:number,h:number,r:number,paint:Paint) {
  p.beginPath()
  p.roundRect(x,y,w,h,r)
  p.fillStyle=paint
  p.fill()
}
function ramp(g:CanvasGradient,colors:string[]) {
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}
function horizontal(p:Pen,x:number,w:number,...colors:string[]){
  return ramp(p.createLinearGradient(x,0,x+w,0),colors)
}
function vertical(p:Pen,y:number,h:number,...colors:string[]) {
  return ramp(p.createLinearGradient(0,y,0,y+h),colors)
}
function sheet(w:number){
  const node=document.createElement('canvas')
  node.width=node.height=w
  return node
}
function arrow(p:Pen,x:number,y:number,d:number,color:string){
  p.beginPath()
  p.moveTo(x-7*d,y-10);p.lineTo(x+8*d,y);p.lineTo(x-7*d,y+10)
  p.fillStyle=color;p.fill()
}
function screw(p:Pen,x:number,y:number) {
  box(p,x-10,y-10,20,20,10,'#333447')
  box(p,x-8,y-8,16,16,8,vertical(p,y-8,16,'#384564','#c5c6ca'))
  p.save()
  p.translate(x,y);p.rotate(.53)
  box(p,-6,-1,12,3,1,'#28273a');box(p,-1,-6,3,12,1,'#28273a')
  p.restore()
}
function keys(p:Pen) {
  const ink='#222738'
  for(let i=0;i<5;i++){
    const x=308+78*i,y=846
    box(p,x-39,y-23,78,51,14,'#e2ecf5')
    box(p,x-39,y-24,78,50,14,'#2d3749')
    box(p,x-36,y-22,72,42,13,vertical(p,y-22,42,'#fcfeff','#95a1bc','#717791'))
    box(p,x-34,y-20,68,36,12,vertical(p,y-19,36,'#ffffff','#bbc9d9','#d4d8db'))
    if(i===0||i===4){
      const dir=i===0?-1:1
      for(const u of [-8,8])arrow(p,x+u,y-1,dir,ink)
    }else if(i===1)box(p,x-9,y-10,18,18,2,ink)
    else if(i===2)arrow(p,x+1,y-1,1,'#006ba9')
    else for(const u of [-8,2])box(p,x+u,y-10,6,18,1,ink)
  }
  for(let row=0;row<5;row++)for(let i=0;i<12;i++){
    const x=99+i*10+row%2*4,y=825+row*9
    box(p,x,y,6,8,3,'#ececf1')
    box(p,x,y,6,6,3,'#293043')
  }
  for(const x of [731,806]){
    box(p,x-28,823,56,48,19,'#eef3fa')
    box(p,x-28,821,56,48,19,'#1d2235')
    box(p,x-25,823,50,42,16,vertical(p,824,40,'#868899','#222534','#383e52'))
    box(p,x-10,842,20,3,1,'#ecfaff')
    if(x>750)box(p,x-1,834,3,20,1,'#ecfaff')
  }
}
function housing(){
  const backing=sheet(1024),p=backing.getContext('2d')!
  // Recessed LCD in a die-cast frame with a hairline anodized finish.
  box(p,20,147,888,764,52,vertical(p,149,762,'#7688a8','#464f7a','#262536','#161324'))
  box(p,15,129,889,773,53,'#10121c')
  const alloy=['#4c5574','#dceefc','#8190ad','#fdf3f4','#9ca6bd','#657791']
  box(p,19,131,882,763,50,ramp(p.createLinearGradient(0,128,870,873),alloy))
  box(p,24,137,871,750,46,'#363942')
  box(p,26,138,867,747,45,ramp(p.createLinearGradient(56,181,874,920),
    ['#abb7d2','#f0f9ff','#98a3b4','#768297','#e3d7d2']))
  p.save();p.clip()
  for(let k=0;k<372;k++){
    p.fillStyle=k%2?'#fff8e726':'#22335a17'
    p.fillRect(24,140+k*2,880,.7)
  }
  p.restore()
  box(p,49,162,830,651,36,vertical(p,162,651,'#28313c','#a6b5c7','#eef8ff'))
  box(p,53,168,822,639,32,'#111420')
  box(p,58,173,812,628,29,vertical(p,173,628,'#32384b','#14161c','#323441'))
  box(p,76,197,776,586,11,'#060713')
  box(p,88,208,752,564,6,horizontal(p,88,752,'#142337','#071221','#030714','#091324','#162034'))
  for(const x of [121,793]){
    p.fillStyle='#9aaec7'
    for(let j=0;j<13;j++)p.fillRect(x+j*3,184,1,5)
  }
  for(const x of [60,866])screw(p,x,850)
  keys(p)
  return backing
}

// RGB separation here only requires one small, precomputed texture at runtime.
// Use two translated color planes, keeping the center of the lens clear.
function fringing(photo:HTMLImageElement){
  const w=512
  const out=sheet(w),scratch=sheet(w)
  const p=out.getContext('2d')!,g=scratch.getContext('2d')!
  for(const shift of [-2,2]){
    g.globalCompositeOperation='source-over'
    g.drawImage(photo,shift,0,w,w)
    g.globalCompositeOperation='multiply'
    g.fillStyle=shift<0?'#ff0000':'#00ffff'
    g.fillRect(0,0,w,w)
    p.globalCompositeOperation='screen'
    p.drawImage(scratch,0,0)
  }
  scratch.width=scratch.height=0
  return out
}

function body(p:Pen) {
  // Satin black grip, telescoping zoom ring and chrome hinge pin.
  box(p,925,67,230,892,66,horizontal(p,925,194,'#1d2138','#8995ae','#394355','#121722'))
  box(p,935,121,180,326,54,horizontal(p,935,140,'#2d3241','#080a13','#373b48'))
  for(let n=0;n<28;n++)box(p,946,158+n*9,125,4,2,'#ffffff24')
  box(p,936,635,185,291,39,horizontal(p,936,155,'#161826','#414350','#080711'))
  box(p,929,480,87,92,39,'#191a2a')
  box(p,935,486,74,76,37,vertical(p,486,75,'#afb3bf','#323443','#b7bdda'))
  box(p,945,495,54,56,27,vertical(p,495,56,'#ffc5aa','#e52443','#850b30'))
  const metal=horizontal(p,880,70,'#3d3f54','#818c9e','#eff6f4','#a0a8bf','#414762','#303b4f')
  box(p,880,288,70,452,17,'#181925')
  for(const [y,h] of [[293,129],[428,173],[607,128]]){
    box(p,881,y,68,h,10,metal)
    box(p,885,y+1,57,3,1,'#fcf8fe9c')
    box(p,886,y+h-6,56,4,1,'#24273c93')
  }
}

function readout(p:Pen,t:number,face:number) {
  const phosphor='#e3ffe7'
  const ticks=floor(t*168), pad=(i:number)=>String(i).padStart(2,'0')
  const time='22:22:'+pad(floor(ticks/24))+':'+pad(ticks%24)
  p.save()
  // Counter and meters live in the waste area outside the square print.
  p.globalAlpha=1-curve(.58,.81,t)
  box(p,106,248,20,20,10,'#fa2b42')
  p.fillStyle='#ff8880'
  p.font='bold 24px monospace'
  p.fillText('REC',131,266)
  p.fillStyle=phosphor
  p.fillText('SP',120,711)
  box(p,766,243,53,27,2,phosphor)
  box(p,818,250,5,13,1,phosphor)
  box(p,769,246,47,21,0,'#0e2131')
  for(let i=0;i<4;i++)box(p,772+i*11,248,8,17,0,phosphor)
  // Two tape spools turn as the operator rolls. Their fill levels swap.
  p.strokeStyle=phosphor
  p.lineWidth=1.8
  p.beginPath();p.roundRect(103,394,63,169,5);p.stroke()
  for(const side of [-1,1]){
    p.save()
    p.translate(134,478+side*53)
    p.rotate(t*23+side*6*t*t)
    p.beginPath()
    p.arc(0,0,18+side*11*(t-.5),0,tau)
    p.stroke()
    for(let i=0;i<3;i++){
      p.fillRect(-2,-11,4,7)
      p.rotate(tau/3)
    }
    p.restore()
  }
  p.fillRect(111,477,45,3)
  for(let row=0;row<2;row++){
    const h=8+4*sin(55*t+row)+2*sin(104*t+row)+1.1*cos(155*t)
    for(let i=0;i<17;i++)box(p,774+row*23,711-i*10,18,7,0,
      i>h?'#44616990':i>14?'#ffa177':i>11?'#ebe98a':'#acfbd1')
  }
  p.restore()
  box(p,345,170,238,29,5,'#0a1420')
  p.fillStyle='#b6dafe';p.textAlign='center'
  p.font='bold 24px monospace'
  p.fillText(time,x0,193)
  p.textAlign='start'
  const roll=((t+.025)*1.12%1)*720+137
  p.save()
  p.globalAlpha=(1-face)*.7
  p.beginPath();p.rect(88,208,752,564);p.clip()
  p.fillStyle=vertical(p,roll-60,94,'#9eeaff00','#8ad8fa10','#bddaff22','#feffff00')
  p.fillRect(88,roll-60,752,94)
  for(let j=0;j<6;j++){
    const phase=t*29+j*9.17
    p.fillStyle=j%2?'#beefff36':'#011c3136'
    p.fillRect(449+304*sin(phase),roll+j*1.4,44+52*cos(phase),.7)
  }
  // Soft prism reflection from the shooting window.
  const x=930-1120*t
  p.fillStyle=ramp(p.createLinearGradient(x-150,251,x+139,359),
    ['#fff9ed00','#dff9fe2b','#ffceec16','#fafcfb00'])
  p.fillRect(88,208,752,564)
  p.restore()
}

export function tape(photo:HTMLImageElement) {
  const lcd=housing(), fringe=fringing(photo)
  return {
    draw(p:Pen,t:number){
      if(t>=.94){p.drawImage(photo,0,0,1024,1024);return}
      const swivel=1-curve(.012,.255,t)
      const push=curve(.32,.94,t)
      const settle=curve(.702,.94,t)
      const loose=1-settle
      const scale=.94+.06*(1-swivel)+(1024/(2*half)-1)*push
      const dx=(sin(t*16)*7+4*sin(t*27))*loose
      const dy=(6*cos(t*12)-3*sin(t*22))*loose
      p.save()
      p.fillStyle=ramp(p.createLinearGradient(0,0,880,1024),['#1c263b','#713457','#161b42','#08213e'])
      p.fillRect(0,0,1024,1024)
      if(push<.65){
        for(const [x,y,r,tint] of [[75,170,260,'#4d85e2'],[630,72,240,'#f69e7a'],[318,937,199,'#4daed5']] as const){
          p.fillStyle=ramp(p.createRadialGradient(x,y,0,x,y,r),[tint+'b0',tint+'58',tint+'00'])
          p.fillRect(x-r,y-r,r*2,r*2)
        }
      }
      p.translate(512+dx-46*(1-push)-54*swivel,512+dy+19*loose)
      p.rotate((-.023+.014*sin(t*13)+.012*cos(27*t))*loose-.082*swivel)
      p.scale(scale,scale)
      p.translate(-x0,-y0)
      p.save()
      p.translate(882,511)
      p.transform(1-.19*swivel,-.097*swivel,0,1,0,0)
      p.translate(-882,-511)
      p.drawImage(lcd,0,0)
      p.save()
      p.translate(x0,y0)
      const factor=half*2
      p.drawImage(photo,-half,-half,factor,factor)
      if(loose>0){
        p.globalAlpha=.33*loose
        p.drawImage(fringe,-half+.65*sin(t*30),-half,factor,factor)
        p.globalAlpha=loose
        p.fillStyle='#28437521'
        p.fillRect(-half,-half,factor,factor)
        p.fillStyle='#03132a12'
        const gap=p.canvas.width<640?6:3
        for(let y=-half;y<half;y+=gap)p.fillRect(-half,y,factor,gap*.27)
      }
      p.restore()
      readout(p,t,settle)
      p.restore()
      if(push<.62)body(p)
      p.restore()
    },
    dispose(){lcd.width=lcd.height=fringe.width=fringe.height=0}
  }
}
