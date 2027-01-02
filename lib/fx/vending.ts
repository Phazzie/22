// A prize sleeve moves out of a rotating helix, bounces on the tray,
// then comes up to the lens. Everything is sampled from the same clock.
type G = CanvasRenderingContext2D
type Paint = string | CanvasGradient
const {PI, sin, cos, min, max} = Math
const tau = 2*PI
const clamp = (v:number)=>max(0,min(v,1))
function smooth(a:number,b:number,t:number) {
  const v=clamp((t-a)/(b-a))
  return v*v*(3-2*v)
}
function shade(g:CanvasGradient,...colors:string[]) {
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}
function band(c:G,y:number,h:number,...colors:string[]) {
  return shade(c.createLinearGradient(0,y,0,y+h),...colors)
}
function box(c:G,x:number,y:number,w:number,h:number,r:number,color:Paint) {
  c.fillStyle=color
  c.beginPath()
  c.roundRect(x,y,w,h,r)
  c.fill()
}
function tube(c:G,x:number,y:number,w:number,h:number,color:string) {
  const r=h/2
  box(c,x-3,y-3,w+6,h+6,r+3,'#090722')
  box(c,x,y,w,h,r,color)
  box(c,x+1,y+h*.21,w-2,h*.4,r,'#ffffff8a')
}
function steel(c:G,y:number,h:number) {
  return band(c,y,h,'#171b46','#bfe8fa','#f6faf9','#7883ac','#20234a','#704875','#ffc9d9','#554174')
}
function shine(c:G,x:number,y:number,s:number) {
  c.save()
  c.translate(x,y)
  c.scale(s,s)
  c.fillStyle='#fffad9'
  c.beginPath()
  c.moveTo(0,-1.3)
  for(let i=0;i<4;i++){
    c.quadraticCurveTo(.08,-.08,1.3,0)
    c.rotate(PI*.5)
  }
  c.fill()
  c.restore()
}
function bolt(c:G,x:number,y:number,scale:number,color:string) {
  c.save();c.translate(x,y);c.scale(scale,scale)
  c.fillStyle=color;c.beginPath()
  c.moveTo(2,-64);c.lineTo(48,-64);c.lineTo(5,-9);c.lineTo(36,-9)
  c.lineTo(-32,67);c.lineTo(-10,10);c.lineTo(-42,10);c.fill()
  c.restore()
}

// Chrome wire. Increasing angle moves toward the glass along the screw.
// The front wire is drawn after the sleeve and runs out from under it.
function wire(c:G,x:number,y:number,r:number,from:number,to:number,turn:number) {
  if(from>=to)return
  c.save();c.translate(x,y)
  const path=new Path2D()
  for(let a=from;a<=to+.14;a+=.14){
    const u=min(a,to)
    const z=1+.048*u/tau
    path.lineTo(r*z*cos(u+turn),r*z*.36*sin(u+turn)+u*31/tau)
  }
  c.lineJoin='round';c.lineCap='round'
  const chrome=shade(c.createLinearGradient(-r,0,r,0),'#f2fbff','#508db8','#161b37',
    '#b9eaff','#f5edd8','#64426c','#352348','#ffb7a0','#fff7d1')
  for(const [dy,w,color] of [[5,17,'#08051a96'],[0,16,'#08091e'],[0,12,chrome],[-3,2,'#fff7e775']] as const){
    c.save();c.translate(0,dy)
    c.lineWidth=w;c.strokeStyle=color
    c.stroke(path)
    c.restore()
  }
  c.restore()
}

function can(c:G,x:number,berry:boolean) {
  c.save()
  c.translate(x,365)
  const tint=berry?'#ff3269':'#2ee6ee'
  const side=berry?'#7d1043':'#124987'
  const gleam=berry?'#ff9f5b':'#92ffbb'
  const metal=shade(c.createLinearGradient(-104,0,104,0),'#232041','#a2b7ce','#fff8dc',
    '#534974','#93b5da','#f2ccdd','#232044')
  box(c,-99,-174,198,351,26,metal)
  for(const y of [-174,168])box(c,-97,y,194,8,4,steel(c,y,8))
  c.save()
  box(c,-112,-155,224,310,18,tint)
  c.clip()
  c.fillStyle=band(c,-155,310,gleam,tint,side)
  c.fillRect(-112,-155,224,310)
  c.rotate(-.36)
  for(let i=0;i<5;i++){
    c.fillStyle=i===1?'#ffdc73':i===3?'#fff8dd':side
    c.fillRect(-169,-86+i*17,338,10)
  }
  for(let i=0;i<16;i++)for(let j=0;j<9;j++){
    c.beginPath();c.arc(i*19-155,j*11+38,4-j*.4,0,tau);c.fill()
  }
  c.rotate(.36)
  bolt(c,6,0,1.38,'#261541')
  bolt(c,0,-7,1.38,'#fff9d2')
  shine(c,69,-56,13);shine(c,-58,42,8)
  c.fillStyle=shade(c.createLinearGradient(-112,0,112,0),
    '#110620bb','#4b0c3100','#ffeac835','#fffdee00','#00000000','#1d082646','#140620cc')
  c.fillRect(-112,-156,224,312)
  box(c,-89,-153,13,293,6,'#fff7e64a')
  box(c,-68,-153,4,293,2,'#fff7e681')
  c.restore()
  c.restore()
}

// Paint the enamel, cans, bezels, lettering and the pickup well just once.
function machine() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=1024
  const c=canvas.getContext('2d')!
  c.fillStyle=band(c,0,1024,'#43154b','#140e35','#4a1d58','#1c1f49')
  c.fillRect(0,0,1024,1024)
  box(c,0,0,1024,144,0,band(c,0,144,'#7a2e83','#471648','#210f3e','#170e30'))
  for(let i=0;i<12;i++){
    c.save();c.translate(46*i,0);c.transform(1,0,-.62,1,0,0)
    box(c,0,0,28,140,0,'#ff96a410');c.restore()
  }
  tube(c,-12,12,1050,7,'#ff337d')
  bolt(c,106,81,.74,'#fe357a')
  bolt(c,101,76,.74,'#ffe375')
  c.save()
  c.transform(1,0,-.21,1,0,0)
  c.font='1000 88px Arial, sans-serif'
  const title='S T U D I O'
  for(const [dy,paint] of [[9,'#0c1239'],[6,'#fb316e'],[0,band(c,42,66,'#e3fcff','#6ee6ff','#fcecff','#ffd5ec')]] as const){
    c.fillStyle=paint
    c.fillText(title,181,110+dy,470)
  }
  c.restore()
  shine(c,620,53,13)
  box(c,708,27,221,106,17,steel(c,27,106))
  box(c,714,33,209,94,12,'#141023')
  box(c,721,39,195,82,9,'#2c1029')
  for(const x of [27,991])for(const y of [81,636,961]){
    box(c,x-10,y-10,20,20,10,steel(c,y-10,20))
    c.save();c.translate(x,y);c.rotate(-.6);box(c,-7,-1,14,3,1,'#261832');c.restore()
  }
  box(c,-8,142,1040,12,0,steel(c,142,12))
  c.fillStyle=band(c,154,436,'#08081f','#392757','#17152b','#020411')
  c.fillRect(0,154,1024,436)
  for(const x of [109,512,915]){
    const color=x===512?'#ff6a9e':'#7de8ff'
    const pool=shade(c.createRadialGradient(x,187,0,x,187,280),color+'85',color+'28',color+'00')
    c.fillStyle=pool;c.fillRect(x-280,154,560,287)
    tube(c,x-124,161,248,10,color)
    box(c,x-102,552,204,20,10,'#070415')
  }
  for(const x of [259,765]){
    const edge=shade(c.createLinearGradient(x-14,0,x+14,0),'#0e1231','#705777','#f5dae8','#2d2549','#13112e')
    box(c,x-14,155,28,423,3,edge)
  }
  for(const x of [96,928]){
    wire(c,x,506,145,-tau*2,-tau,0)
    can(c,x,x===96)
    wire(c,x,506,145,-tau,.95,0)
  }
  box(c,0,578,1024,17,0,steel(c,578,17))
  box(c,0,595,1024,76,0,band(c,595,76,'#362444','#130f2a','#322247'))
  for(const [x,label] of [[105,'21'],[512,'22'],[919,'23']] as const){
    box(c,x-65,598,130,68,10,x===512?'#ffa556':'#837f9d')
    box(c,x-61,602,122,60,7,'#19142a')
    c.font='900 49px monospace'
    c.fillStyle=x===512?'#ffe478':'#b4acc9';c.textAlign='center'
    c.fillText(label,x,649)
  }
  for(const x of [194,631])tube(c,x,629,199,7,'#af3474')
  box(c,0,671,1024,16,0,steel(c,671,16))
  box(c,108,704,808,278,31,steel(c,704,278))
  box(c,117,713,790,260,24,band(c,713,260,'#2d163d','#100a1f','#050513','#34203b'))
  for(let x=162;x<876;x+=26)box(c,x,738,8,141,4,'#070514b0')
  // The injection-moulded chevrons catch the light at their bottom rim.
  for(const x of [252,772]){
    for(const y of [774,804]){
      for(const d of [4,0]){
        c.strokeStyle=d?'#10081e':'#542453'
        c.lineWidth=12
        c.beginPath()
        c.moveTo(x-37,y+d);c.lineTo(x,y+18+d);c.lineTo(x+37,y+d)
        c.stroke()
      }
    }
  }
  box(c,121,882,782,60,10,band(c,882,60,'#241c3a','#c33270','#601849'))
  tube(c,135,721,754,6,'#f0438b')
  for(const x of [51,945])for(let i=0;i<7;i++){
    box(c,x,738+23*i,30,10,4,'#080a1c')
    box(c,x,746+23*i,30,2,1,'#92769d')
  }
  return canvas
}

function display(c:G,x:number,on:number) {
  c.save();c.translate(x,47);c.transform(1,0,-.1,1,0,0)
  for(const [u,v,w,h] of [[0,0,40,8],[0,29,40,8],[0,58,40,8],[34,5,8,27],[-2,34,8,27]]){
    box(c,u,v,w,h,3,'#67253d')
    c.globalAlpha=on
    box(c,u-3,v-3,w+6,h+6,4,'#fc174757')
    box(c,u,v,w,h,3,'#ff805f')
    c.globalAlpha=1
  }
  c.restore()
}

function sleeve(c:G,photo:HTMLImageElement,size:number,tilt:number,sweep:number) {
  const r=size*.5
  c.save()
  c.scale(1,1-.24*tilt)
  box(c,-r-11,-r+1,size+27,size+30,12,'#07081db5')
  box(c,-r-12,-r-6,size+24,size+26,10,'#652349')
  box(c,-r-12,-r-12,size+24,size+24,10,steel(c,-r-12,size+24))
  box(c,-r-8,-r-8,size+16,size+16,7,'#fff2db')
  c.drawImage(photo,-r,-r,size,size)
  if(sweep>0&&sweep<1) {
    const x=size*(sweep*2-1)
    c.fillStyle=shade(c.createLinearGradient(x-size*.32,-r*.15,x+size*.32,r*.15),
      '#fbdaeb00','#ffdcab35','#ffffe764','#a3e0ff18','#fffaff00')
    c.fillRect(-r,-r,size,size)
  }
  c.restore()
}

export function vending(photo:HTMLImageElement) {
  const body=machine()
  return {
    draw(c:G,t:number){
      if(t>=.89){c.drawImage(photo,0,0,1024,1024);return}
      const feed=smooth(.1,.412,t)
      const drop=clamp((t-.403)/.132)
      const pickup=smooth(.671,.89,t)
      const close=smooth(.306,.636,t)
      const zoom=1+.05*smooth(.1,.33,t)+.495*close
      const target=512-27*smooth(.05,.31,t)+198*close
      const rise=clamp((t-.535)/.075)
      const settle=clamp((t-.61)/.043)
      const bounce=4*(63*rise*(1-rise)+17*settle*(1-settle))
      const hit=smooth(.525,.538,t)-smooth(.538,.568,t)
      c.save()
      c.translate(512,512)
      c.scale(zoom,zoom)
      c.translate(-512,-target-5*hit)
      c.drawImage(body,0,0)
      display(c,763,smooth(.014,.045,t));display(c,841,smooth(.064,.095,t))
      for(const side of [-1,1]){
        c.save();c.translate(512,632);c.scale(side,1)
        for(let i=0;i<5;i++){
          const strength=smooth(.072+i*.017,.12+i*.017,t)
          c.globalAlpha=strength
          box(c,278-i*38,-4,32,8,4,'#ffe995')
        }
        c.restore()
      }
      const turns=feed*tau*2.29
      wire(c,512,520,188,-tau*2.3,-tau*feed,turns)
      const x=512+18*sin(PI*drop)-9*rise
      const y=382-18*feed+418*drop*drop-bounce
      const w=318+52*feed-75*drop
      const tilt=drop*.79-.33*rise+.19*settle+.16*hit
      const roll=-.045*(1-feed)+.014*sin(turns*2)+.126*drop-.25*rise+.172*settle
      const front=()=>{
        const tip=tau*(.61-1.61*feed)
        wire(c,512,520,188,-tau*feed,tip,turns)
        if(feed>0&&feed<1){
          const z=1+.048*tip/tau
          shine(c,512+188*z*cos(tip+turns),
            520+188*z*.36*sin(tip+turns)+tip*31/tau,20*sin(PI*feed))
        }
      }
      const tray=()=>{
        box(c,118,926,788,48,17,steel(c,926,48))
        tube(c,155,945,714,7,'#fe427c')
      }
      if(drop>0)front()
      if(pickup>0)tray()
      if(drop>.5&&pickup<1){
        const dist=clamp((y-520)/262)*(1-pickup)
        c.save()
        c.globalAlpha=dist
        c.fillStyle='#050116ae'
        c.beginPath();c.ellipse(x,913,126+48*dist,14,0,0,tau);c.fill()
        c.restore()
      }
      c.save()
      c.translate(x+(512-x)*pickup+34*sin(PI*pickup),y+(target-y)*pickup-52*sin(PI*pickup))
      c.rotate(roll*(1-pickup)-.1*sin(PI*pickup))
      sleeve(c,photo,w+(1024/zoom-w)*pickup,tilt*(1-pickup),t<.45?clamp((t-.12)/.224):clamp((t-.682)/.169))
      c.restore()
      if(drop===0)front()
      if(pickup===0)tray()
      c.restore()
    },
    dispose(){body.width=body.height=0}
  }
}
