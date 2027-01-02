// A torn two-ink screen print. Positions are a function of time, including the
// paper fibers, so exports and random-access scrubbing agree on every frame.
const ease=(a:number,b:number,t:number)=>{
  const n=Math.max(0,Math.min(1,(t-a)/(b-a)))
  return n*n*(3-2*n)
}
const {sin,cos,PI,pow}=Math
const cut=(y:number)=>467+.12*y+39*sin(y/107)+16*cos(y/37)+8*sin(y*.16)+4*cos(y*.53)
const noise=(x:number)=>{const v=sin(x*445.45)*27883.23;return v-Math.floor(v)}
type Pen=CanvasRenderingContext2D

// Make a reusable duo-tone plate once. Only a small proxy is read back.
function silkscreen(input: HTMLImageElement) {
  const sheet=document.createElement('canvas')
  const side=896
  sheet.width=sheet.height=side
  const p=sheet.getContext('2d')
  if (!p) throw Error('The print could not be prepared.')
  const d=Math.min(input.naturalWidth,input.naturalHeight)
  const proof=document.createElement('canvas')
  proof.width=proof.height=448
  const g=proof.getContext('2d',{willReadFrequently:true})!
  g.drawImage(input,(input.naturalWidth-d)*.5,(input.naturalHeight-d)*.43,d,d,0,0,448,448)
  const raw=g.getImageData(0,0,448,448),bytes=raw.data
  const dots:number[]=[]
  for(let i=0;i<bytes.length;i+=4){
    const l=(.28*bytes[i]+.61*bytes[i+1]+.11*bytes[i+2])/255
    if((i/4)%4===0 && Math.floor(i/1792)%4===0) dots.push(l)
    const lower=ease(.065,.6,l),upper=ease(.53,.94,l)
    bytes[i]=22+224*lower+9*upper
    bytes[i+1]=16+48*lower+164*upper
    bytes[i+2]=38+66*lower+66*upper
  }
  g.putImageData(raw,0,0)
  p.drawImage(proof,0,0,side,side)
  proof.width=proof.height=0
  p.fillStyle='#210b35b8'
  p.beginPath()
  dots.forEach((l,k)=>{
    const y=Math.floor(k/112),x=k%112*8+4*(y%2)
    const radius=3.2*pow(1-l,.78)+.24
    p.moveTo(x+radius,y*8);p.arc(x,y*8,radius,0,2*PI)
  })
  p.fill()
  p.strokeStyle='#fce9b9'
  p.lineWidth=3
  p.strokeRect(19,19,858,858)
  p.save()
  p.translate(22,37);p.rotate(-.055)
  p.fillStyle='#f8df41'; p.fillRect(0,0,218,70)
  p.fillStyle='#180d22';p.font='800 58px Rink, sans-serif'
  p.fillText('STUDIO 22',13,55,190)
  p.restore()
  p.save()
  p.translate(808,724);p.rotate(.08)
  p.fillStyle='#ffe1b7'
  p.fillRect(-31,-6,80,146)
  p.fillStyle='#261232'
  for(let n=0;n<120;n+=5)p.fillRect(-26,n,70,1+3*noise(n))
  p.restore()
  return sheet
}

export function rip(photo:HTMLImageElement,before?:HTMLImageElement){
  const sheet=silkscreen(before??photo)
  function piece(c:Pen,t:number,dir:number){
    const drop=ease(.49,.89,t)
    const sep=ease(.15,.72,t)
    const edge:number[]=[]
    const path=new Path2D()
    const far=dir<0?-420:1444
    path.moveTo(far,-56)
    for(let y=-56;y<=1080;y+=4){
      const bend=ease(.07+y*.000326,.349+y*.000326,t)
      const x=cut(y)+dir*((58+60*(1-y/1024))*bend+240*sep+626*drop-1.5)
      edge.push(x)
      path.lineTo(x,y)
    }
    path.lineTo(far,1080);path.closePath()
    c.save()
    c.translate(510,940)
    c.rotate(dir*(.11*sep+.35*drop))
    c.translate(-510,-940+140*drop)
    // Soft shadow from the paper opening away from the underlying picture.
    for(const d of [31,16,7]){
      c.save();c.translate(-dir*d*sep,7+sep*8)
      c.fillStyle='#16082540';c.fill(path);c.restore()
    }
    c.save();c.clip(path)
    const dx=dir*(93*sep+645*drop)
    c.fillStyle='#f0cdad';c.fillRect(-500,-100,2000,1300)
    c.drawImage(sheet,dx-2,-2,1028,1028)
    // Build a faceted rolled edge with a fibrous white rim.
    const fold=new Path2D(),fiber=new Path2D()
    for(let k=0;k<edge.length;k++){
      const y=k*4-56, x=edge[k], z=ease(.075+y*.000326,.269+y*.000326,t)
      const width=(36+18*sin(y*.014+1.6)+9*cos(y*.039))*z
      fold.lineTo(x+dir*(width+5*noise(k)),y)
      fiber.lineTo(x+dir*(4+10*noise(k+dir*37))*z,y)
    }
    for(let k=edge.length-1;k>=0;k--){
      fold.lineTo(edge[k]-dir*2,k*4-56);fiber.lineTo(edge[k]-dir*2,k*4-56)
    }
    const lift=ease(.07,.23,t)
    c.globalAlpha=lift
    c.strokeStyle='#24112c36';c.lineWidth=14;c.stroke(fold)
    c.fillStyle=dir<0?'#da934f':'#ffc14d';c.fill(fold)
    c.fillStyle='#fff2d8';c.fill(fiber)
    c.restore()
    c.restore()
  }
  function draw(c:Pen,t:number){
    c.drawImage(photo,0,0,1024,1024)
    if(t<.9){piece(c,t,-1);piece(c,t,1)}
    if(t>.22&&t<.94){
      for(let i=0;i<54;i++){
        const life=(t-.22-.36*noise(i+1))/.36
        if(life<=0||life>=1)continue
        const y=noise(i+21)*960
        const sign=i%2===1?1:-1
        const x=cut(y)+sign*(32+life*(230+460*noise(i+32)))
        c.save()
        c.globalAlpha=.96*(1-ease(.5,1,life))
        c.translate(x,y+life*(540*life-225))
        c.rotate(life*13*sin(i))
        c.fillStyle=['#ffd457','#fff4db','#fc2272'][i%3]
        c.beginPath();c.moveTo(-3,-6);c.lineTo(7,1);c.lineTo(3,12*noise(i));c.fill()
        c.restore()
      }
    }
  }
  return {draw,dispose(){sheet.width=sheet.height=0}}
}
