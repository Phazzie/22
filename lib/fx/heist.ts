// An ink cat lifts a print off a sealed album page. All poses, including the
// cut, the loose marker and the alternating foot contacts, are functions of
// elapsed time so a scrub lands on the same drawing as the exported clip.
type Ctx=CanvasRenderingContext2D
const {sin,cos,PI,min,max,abs}=Math
const ink='#160f2c', paper='#fff3d8', red='#ff315d', mint='#78fae7', gold='#ffcd47'
const clamp=(x:number)=>min(1,max(0,x))
const mix=(a:number,b:number,t:number)=>a+(b-a)*t
function ease(a:number,b:number,t:number){
  const x=clamp((t-a)/(b-a))
  return x*x*(3-2*x)
}
function oval(c:Ctx,x:number,y:number,w:number,h:number,color:string){
  c.beginPath();c.ellipse(x,y,w,h,0,0,2*PI);c.fillStyle=color;c.fill()
}
function line(c:Ctx,color:string,width:number,...points:number[]){
  c.beginPath()
  for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1])
  c.strokeStyle=color;c.lineWidth=width;c.stroke()
}
function shape(c:Ctx,d:string,fill:string,edge=ink,width=6){
  const p=new Path2D(d)
  c.fillStyle=fill;c.fill(p)
  if(width){c.strokeStyle=edge;c.lineWidth=width;c.stroke(p)}
}
function tube(c:Ctx,x:number,y:number,bx:number,by:number,ex:number,ey:number,w:number){
  c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(bx,by,ex,ey)
  c.strokeStyle='#95ecdf';c.lineWidth=w+5;c.stroke()
  c.strokeStyle=ink;c.lineWidth=w;c.stroke()
}
function star(c:Ctx,x:number,y:number,r:number,color:string){
  c.beginPath()
  for(let i=0;i<8;i++){
    const d=i%2?r*.26:r
    c.lineTo(x+cos(i*PI/4)*d,y+sin(i*PI/4)*d*1.23)
  }
  c.closePath();c.fillStyle=color;c.fill()
}
function boot(c:Ctx,x:number,y:number,tilt:number,direction:number){
  c.save();c.translate(x,y);c.scale(direction,1);c.rotate(tilt)
  shape(c,'M-22 -38L19 -38L20 -16H-21Z',paper,ink,5)
  line(c,red,5,-20,-30,17,-30)
  shape(c,'M-25 -23Q-7 -13 17 -24L38 -14Q72 -13 69 9L65 15H-27Q-33 -4 -25 -23Z',red)
  shape(c,'M-30 5Q4 10 69 4L70 18Q25 23 -30 17Z',paper,ink,5)
  line(c,paper,5,17,-14,12,-7)
  line(c,paper,5,29,-11,24,-5)
  c.restore()
}
function glove(c:Ctx,x:number,y:number,angle:number){
  c.save();c.translate(x,y);c.rotate(angle)
  shape(c,'M8 -17Q28 -28 31 -10L31 15Q29 28 9 19Z',gold,ink,5)
  shape(c,'M-17 -19C-36 -27 -39 -6 -28 0Q-35 12 -20 17Q-16 27 0 22Q20 25 21 5Q22 -8 12 -15Q18 -35 4 -34Q-4 -34 -9 -18Z',paper)
  line(c,'#88405b',3,-27,0,-14,2)
  line(c,'#88405b',3,-21,14,-12,14)
  c.restore()
}
// Embroidered bandana, ink whiskers and an eye line that follows the escape.
function face(c:Ctx,t:number,look:number,effort:number,bob:number){
  const blink=1-.96*max(0,1-abs(t-1.38)*16,1-abs(t-3.69)*14,1-abs(t-5.19)*17)
  const flight=ease(3.6,4,t)
  c.save()
  c.translate(-6+look*8,-107+bob);c.rotate(-.08+.21*effort+.07*flight*sin(t*16))
  c.scale(1+.09*effort,1-.13*effort)
  // The knot's two tails lag behind the turn.
  c.save();c.translate(61,-12);c.rotate(.22*sin(t*11)+.22)
  shape(c,'M0 0Q26 -45 87 -26Q65 -12 80 2L31 5L79 47Q33 53 0 12Z',red,ink,5)
  c.restore()
  shape(c,'M-77 -7Q-94 -51 -82 -101Q-43 -87 -26 -62Q-8 -68 24 -63Q59 -91 77 -97Q86 -60 77 -21C104 38 47 70 1 70Q-98 68 -77 -7Z',ink,mint,6)
  shape(c,'M-70 -79L-43 -57L-67 -42Z M65 -78L45 -55L68 -43Z','#f96686',ink,0)
  shape(c,'M-82 -22Q-11 -53 80 -32L83 10Q67 39 30 28L-4 19Q-60 43 -81 19Z',red,ink,4)
  for(const side of [-1,1]){
    const x=side*34+look*8
    c.save();c.translate(x,-2);c.rotate(-side*(.06+.43*effort))
    c.scale(1,blink*(1-.44*effort))
    oval(c,0,0,25,26,ink);oval(c,0,0,21,22,paper)
    oval(c,look*10,0,10,16,ink)
    oval(c,look*10-3,-8,3.5,4,'white')
    c.restore()
    line(c,paper,4,side*65,28,side*92,21)
    line(c,paper,4,side*63,36,side*88,42)
  }
  c.translate(look*10,0)
  shape(c,'M-10 24Q0 20 10 24L0 33Z',gold,ink,0)
  if(t>3.53&&t<3.95)oval(c,1,47,11,14,paper)
  else if(effort>.47)line(c,paper,5,-18,48,-12,41,14,41,18,48)
  else shape(c,'M-13 42Q10 46 31 32Q16 60 -13 42Z',paper,ink,0)
  c.restore()
}
function pen(c:Ctx,x:number,y:number,angle:number){
  c.save();c.translate(x,y);c.rotate(angle)
  shape(c,'M0 -8L29 -7L29 8L0 7Z',red,ink,4)
  shape(c,'M20 -12L42 -19H136V20H42L20 12Z',mint,ink,6)
  c.fillStyle=ink;c.fillRect(47,-18,55,36)
  c.fillStyle=red;c.fillRect(113,-18,20,36)
  line(c,paper,4,53,-10,96,-10)
  c.restore()
}

export function heist(photo:HTMLImageElement) {
  // A single small pre-printed backdrop. No readback, full-size copy or filter.
  const wall=document.createElement('canvas')
  wall.width=wall.height=512
  const g=wall.getContext('2d')!
  const grad=g.createLinearGradient(0,0,432,512)
  grad.addColorStop(0,'#224973');grad.addColorStop(.58,'#463164');grad.addColorStop(1,'#28153f')
  g.fillStyle=grad;g.fillRect(0,0,512,512)
  for(let i=0;i<41;i++)for(let j=0;j<42;j++){
    const x=i*13,y=j*13+(i%2)*6
    oval(g,x,y,1.7,1.7,'#120e3555')
  }
  for(let i=0;i<22;i++)line(g,'#8be4ff0e',7,i*57-520,512,i*57,0)
  function draw(c:Ctx,f:number){
    const t=clamp(f)*7
    if(t>=6.28){c.drawImage(photo,0,0,1024,1024);return}
    const arrive=ease(.05,.91,t),exit=ease(5.31,6.28,t)
    const stride=ease(.43,1.22,t)
    const pull=sin(PI*ease(2.57,3.14,t))*.61+ease(3.11,3.57,t)-ease(3.57,3.87,t)
    const release=ease(3.54,3.85,t),run=ease(3.85,4.3,t)
    const recoil=sin(PI*release),phase=(t-3.93)*PI*3.55
    const bounce=abs(sin(phase))*run
    const chase=run*(t-3.85)*560
    const tilt=-.033*pull+.065*recoil+.05*sin(phase-.5)*run
    const px=390+11*pull+45*recoil+11*sin(phase-.7)*run
    const py=464-29*recoil-19*bounce+21*run
    const zoom=1+(1-arrive+exit)*.6
    const center=1-arrive+exit
    const actorX=869+322*(1-stride)+42*pull+40*recoil+20*exit
    const actorY=777+17*pull-46*recoil-25*bounce+abs(sin(PI*stride*3))*-14
    const cut=ease(1.63,2.17,t),toss=ease(2.17,2.62,t),grab=ease(2.20,2.60,t)
    const look=-1+2*ease(3.56,4.19,t)
    c.save();c.lineCap='round';c.lineJoin='round'
    c.translate(512,512);c.scale(zoom,zoom)
    c.rotate(-tilt*center)
    c.translate(-mix(512,px,center),-mix(512,py,center))
    c.drawImage(wall,0,0,1024,1024)
    // An empty perforated mount slides away while the camera tracks the cat.
    c.save();c.translate(-chase,0)
    c.fillStyle='#180e31a6';c.fillRect(50,123,682,748)
    c.setLineDash([16,12]);c.strokeStyle='#b0ffe7';c.lineWidth=4
    c.strokeRect(38,112,706,770);c.setLineDash([])
    for(const y of [118,835]){
      c.fillStyle='#ffcc68'
      c.fillRect(26,y,80,8);c.fillRect(26,y,8,42)
    }
    c.restore()
    for(let i=0;i<15;i++){
      const x=((1800+i*237-chase*(1+(i%5)*.18))%1470)-240
      const y=47+(i*147)%790
      line(c,i%3?'#77eed882':'#ffc459a6',i%2?3:6,x,y,x+42+170*run,y)
      if(i%4===0)star(c,x,y,10+i%3*3,paper)
    }
    c.fillStyle='#16102d';c.fillRect(0,934,1024,90)
    line(c,mint,5,0,934,1024,934)
    for(let i=0;i<12;i++){
      const x=i*104-(chase*1.7)%104
      line(c,'#3b3765',18,x,972,x-46,1004)
    }
    oval(c,actorX,926,117,15,'#0f092acc')
    // Red security ribbon. The right half stays attached to the album page.
    const seal=(a:number,b:number)=>{
      c.fillStyle=gold;c.fillRect(a,520,b-a,95)
      for(let x=a+10;x<b-8;x+=21)line(c,ink,8,x,534,x+6,601)
    }
    c.save();c.translate(-chase,0);seal(738,837);c.restore()
    c.save();c.translate(px,py);c.rotate(tilt)
    c.fillStyle='#120a2580';c.fillRect(-321+8*run,-319+9*run,675,740)
    c.fillStyle='#ab8a9a';c.fillRect(-338,-333,676,739)
    c.fillStyle=paper;c.fillRect(-338,-338,676,738)
    c.fillStyle=ink;c.fillRect(-323,-323,646,646)
    c.drawImage(photo,-320,-320,640,640)
    // Handwritten edition mark, outside the original image and its captions.
    for(const x of [-298,-258]){
      c.beginPath();c.moveTo(x,353);c.bezierCurveTo(x+9,332,x+56,344,x,381)
      c.lineTo(x+28,378);c.lineWidth=10;c.strokeStyle=red;c.stroke()
    }
    line(c,ink,4,-203,366,-154,366)
    for(let i=0;i<15;i++)line(c,ink,i%3?3:6,194+8*i,345,194+8*i,i%4?376:387)
    c.save();c.translate(-390,-464);seal(712,738);c.restore()
    c.restore()
    if(t>1.63&&t<3.9){
      c.save();c.translate(-chase,0)
      c.beginPath()
      for(let i=0;i<=20;i++)c.lineTo(738+3*sin(i*cut*1.3),498+i*7*cut)
      c.lineWidth=12;c.strokeStyle=red;c.stroke()
      for(let i=1;i<17;i++){
        const age=t-1.63-i*.028
        if(age<=0||age>.47)continue
        oval(c,738+age*190*sin(i*2),500+i*8+age*(i%2?74:-181)+220*age*age,4,6,red)
      }
      c.restore()
    }
    if(t>.44){
      const ax=actorX,ay=actorY
      const step=mix(stride*PI*3,phase,release)
      const strideSize=(sin(PI*stride)*40+run*53)
      // A curved, white-tipped tail and two rubber-hose legs.
      const tailY=ay-35+29*sin(phase*.8)
      tube(c,ax+24,ay+21,ax+137,ay+49,ax+112,tailY,24)
      oval(c,ax+112,tailY,14,17,paper)
      for(const k of [-1,1]){
        const kick=sin(step)*k
        const x=ax+k*(28+19*pull)+strideSize*kick
        const y=915-max(0,k*cos(step))*strideSize*.93-36*recoil
        tube(c,ax+20*k,ay+25,x-34+run*75,ay+65,x,y-23,26)
        boot(c,x,y,-.56*kick*run,look>=0?1:-1)
      }
      const body=()=> {
        c.save();c.translate(ax,ay);c.rotate(.17*pull+.13*run)
        shape(c,'M-39 -67Q-70 -24 -49 31Q-17 61 49 29Q65 -26 37 -66Z',ink,mint,6)
        line(c,paper,15,-41,-36,41,-36)
        line(c,paper,15,-44,-6,44,-6)
        line(c,paper,10,-36,21,36,21)
        c.restore()
      }
      body()
      c.save();c.translate(ax,ay)
      face(c,t,look,pull,4*sin(t*6))
      c.restore()
      // Hands are attached to points in the print's local coordinates.
      const hand=(y:number,lift:number)=>{
        const x=px+338*cos(tilt)-y*sin(tilt),yy=py+338*sin(tilt)+y*cos(tilt)
        const wristX=mix(ax-76,x,lift),wristY=mix(ay+24,yy,lift)
        tube(c,ax-31,ay-31,wristX+46,ay+27-60*lift,wristX,wristY,22)
        glove(c,wristX,wristY,-.11)
      }
      hand(310,ease(1.24,1.64,t))
      const tipX=mix(ax-102,738,ease(1.05,1.61,t))
      const tipY=mix(ay-77,498,ease(1.05,1.61,t))+140*cut
      const angle=.67-.19*cut
      if(t<2.60){
        const x=tipX+58*cos(angle)+118*toss,y=tipY+58*sin(angle)-299*sin(toss*PI)-249*toss
        c.save();c.translate(x,y);c.rotate(angle+toss*PI*3.3)
        c.globalAlpha=1-ease(.73,1,toss)
        pen(c,-58,0,0);c.restore()
      }
      const targetX=px+338*cos(tilt)-213*sin(tilt)
      const targetY=py+338*sin(tilt)+213*cos(tilt)
      const x=mix(tipX+58*cos(angle),targetX,grab)
      const y=mix(tipY+58*sin(angle),targetY,grab)
      tube(c,ax-43,ay-43,x-35,y+70-39*pull,x,y,22)
      glove(c,x,y,angle*(1-grab))
      if(t>1.26&&t<1.62)star(c,tipX-5,tipY,15*sin(PI*ease(1.26,1.62,t)),gold)
      if(t>3.51&&t<4.14){
        const u=ease(3.51,4.14,t)
        for(let i=0;i<8;i++){
          const a=i*PI/4
          star(c,736+cos(a)*(40+151*u),562+sin(a)*(53+137*u),sin(PI*u)*19,i%2?gold:mint)
        }
      }
    }
    c.restore()
  }
  return {draw,dispose(){wall.width=wall.height=0}}
}
