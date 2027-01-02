// Two counter-rotating gimbals of glass slides. The plate is a rigid plane in
// camera space. Its two vertical edges have constant depth, so perspective can
// be drawn in narrow columns without WebGL or a per-frame intermediate buffer.
type Ctx = CanvasRenderingContext2D
type Plate = {
  x:number, y:number, z:number, width:number, yaw:number, roll:number,
  film:HTMLCanvasElement, hero:boolean, light:number
}
const {sin,cos,PI,abs,min,max,ceil} = Math
const TAU=2*PI
const clamp=(x:number)=>max(0,min(1,x))
function ease(a:number,b:number,t:number){
  const v=clamp((t-a)/(b-a))
  return v*v*(3-2*v)
}
function gradient(g:CanvasGradient,...colors:string[]) {
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}
function canvas(n:number) {
  const c=document.createElement('canvas')
  c.width=c.height=n
  return c
}
function slide(image:HTMLImageElement,kind:number) {
  const c=canvas(kind===0?1120:360),g=c.getContext('2d')!
  const scale=c.width/1120, hot=kind===1
  g.scale(scale,scale)
  g.imageSmoothingQuality='high'
  const metal=hot?['#fff7db','#cb5c38','#411528','#ffca8e','#fff4e4','#c43861','#883141']:
    ['#c0e7ff','#5b6689','#e6fbff','#376983','#19324f','#64e1e1','#fff']
  g.fillStyle=gradient(g.createLinearGradient(0,80,1060,1010),...metal)
  g.fillRect(0,0,1120,1120)
  g.fillStyle='#0c0d17'
  g.fillRect(8,8,1104,1104)
  g.fillStyle=gradient(g.createLinearGradient(0,1060,1120,0),...metal)
  g.fillRect(41,41,1038,1038)
  for(let i=0;i<22;i++){
    const x=56+i*47
    for(const y of [17,1086]){
      g.fillRect(x,y,26,17)
      g.fillStyle='#02050e'
      g.fillRect(x+2,y+2,22,12)
      g.fillStyle=hot?'#ffbe88':'#a7e6fc'
    }
  }
  // The second set holds tighter, optical contact prints of the same exposure.
  const crop=kind===2?136:0
  g.drawImage(image,crop,crop,1024-crop*2,1024-crop*2,48,48,1024,1024)
  g.fillStyle='#fe253d'
  g.fillRect(992,1075,75,42)
  g.fillStyle='#fff'
  g.font='italic 900 38px sans-serif'
  g.fillText('22',1006,1109)
  for(const x of [22,1094]){
    g.fillStyle=hot?'#ffc592':'#81dcea'
    for(let i=0;i<76;i++) g.fillRect(x,i*13+67,i%5===0?10:5,2)
  }
  return c
}

function glint(g:Ctx,x:number,y:number,r:number,pink:boolean) {
  g.save()
  g.translate(x,y)
  const color=pink?'#ff875e':'#58fffc'
  g.fillStyle=gradient(g.createRadialGradient(0,0,0,0,0,r),'#fffce5',color+'69',color+'17',color+'00')
  g.fillRect(-r,-r,2*r,2*r)
  g.scale(2.6,.061)
  g.fillRect(-r,-r,2*r,2*r)
  g.restore()
}

const lens=960, camera=1200
function project(g:Ctx,p:Plate,t:number) {
  const d=camera-p.z, w=p.width, slope=sin(p.yaw)*w, span=cos(p.yaw)*w
  const u=cos(p.roll), v=sin(p.roll)
  const centerX=p.x*lens/d, centerY=p.y*lens/d
  // Rotate the projection offsets into the slide's own local frame.
  const sx=centerX*u+centerY*v, sy=centerY*u-centerX*v
  const step=lens*span+sx*slope, rise=sy*slope
  const near=d-abs(slope)*.5
  if (near<=0||step<=0) return
  const extent=.53*(abs(step)+abs(rise)+lens*w)/near
  if (abs(centerX)>512+extent||abs(centerY)>512+extent) return
  const hl=.5*lens*w/(d+slope*.5), hr=.5*lens*w/(d-slope*.5)
  const xl=-.5*step/(d+slope*.5), xr=.5*step/(d-slope*.5)
  const yl=-.5*rise/(d+slope*.5), yr=.5*rise/(d-slope*.5)
  const breadth=xr-xl
  g.save()
  g.translate(centerX,centerY)
  g.rotate(p.roll)
  // Smaller prints can use the tangent plane at their center. Its two
  // projected basis vectors track the same depth and yaw as the main slide.
  if (!p.hero) {
    const h=lens*w/d, b=step/d
    g.transform(1,rise/step,0,1,-b*.5,-h*.5-.5*rise/d)
    g.fillStyle='#01031085'
    g.fillRect(2,6,b,h)
    g.drawImage(p.film,0,0,b,h)
    g.globalAlpha=clamp(.27-p.z*.00046)
    g.fillStyle='#080c27'
    g.fillRect(0,0,b,h)
    g.globalAlpha=1
    g.strokeStyle=p.yaw>0?'#a1daffcc':'#f69069de'
    g.lineWidth=1.5
    g.strokeRect(0,0,b,h)
    if (p.light>0 && p.light<1) {
      const x=p.light*b
      g.fillStyle=gradient(g.createLinearGradient(x-.2*b,0,x+.2*b,.12*h),
        '#f4faff00','#d7f6ff44','#fad2ef00')
      g.fillRect(0,0,b,h)
    }
    g.restore()
    return
  }
  g.beginPath()
  g.moveTo(xl,yl-hl);g.lineTo(xr,yr-hr)
  g.lineTo(xr,yr+hr);g.lineTo(xl,yl+hl);g.closePath()
  // Offset backing and a narrow specular edge give each plate thickness.
  g.translate(3,9)
  g.fillStyle='#02000a9c'
  g.fill()
  g.translate(-3,-9)
  g.lineWidth=8
  g.strokeStyle='#15273e'
  g.stroke()
  g.save()
  const n=min(46,1+ceil(abs(hr-hl)*.76))
  const dim=p.film.width
  const shear=rise/step
  g.save()
  g.transform(1,shear,0,1,0,0)
  let x=xl
  for(let i=1;i<=n;i++){
    const a=i/n-.5, r=step*a/(d-slope*a)
    const h=lens*w/(d-slope*(a-.5/n))
    g.drawImage(p.film,(i-1)*dim/n,0,dim/n,dim,x-.29,-h*.5,r-x+.58,h)
    x=r
  }
  g.restore()
  const fade=1-ease(.76,.915,t)
  const half=max(hl,hr)+max(abs(yl),abs(yr))
  const front=xl+breadth*p.light
  if (fade>0&&p.light>-.6&&p.light<1.6) {
    g.clip()
    g.globalAlpha=.26*fade
    g.fillStyle=gradient(g.createLinearGradient(front-breadth*.28,-breadth*.1,front+breadth*.28,breadth*.1),
      '#7edbff00','#fff5dc16','#c2f4ff9a','#ffffff29','#ffdecb00')
    g.fillRect(xl,-half,breadth,2*half)
  }
  g.restore()
  g.lineWidth=3.4
  g.strokeStyle=gradient(g.createLinearGradient(xl,-hl,xr,hr),'#fff4db','#67d2eb','#384975','#ffa385','#ffebd7')
  g.stroke()
  const gleam=clamp(1-abs(p.light-.2)*2.2)*fade
  if(gleam>.08){
    const a=clamp(p.light+.19)
    g.globalAlpha=gleam
    glint(g,xl+breadth*a,yl-hl+(yr-hr-yl+hl)*a,94,p.yaw>0)
  }
  g.restore()
}

export function orbit(photo:HTMLImageElement) {
  const plates=[slide(photo,0),slide(photo,1),slide(photo,2)]
  const sky=canvas(640),s=sky.getContext('2d')!
  s.translate(320,320)
  s.fillStyle=gradient(s.createRadialGradient(0,0,0,0,0,390),'#181933','#090a1a','#020510')
  s.fillRect(-320,-320,640,640)
  for(const [x,y,c] of [[-222,-134,'#1e86a7'],[204,214,'#972340'],[120,-22,'#372476']] as const){
    s.fillStyle=gradient(s.createRadialGradient(x,y,0,x,y,306),c+'bb',c+'2b',c+'00')
    s.fillRect(-320,-320,640,640)
  }
  // Star seeds and trajectories remain identical for scrubbing, replay and export.
  const dust=Array.from({length:178},(_,i)=>({a:i*2.39996,r:80+i*3.89,z:(i*.61803)%1}))
  return {
    draw(g:Ctx,t:number) {
      if(t>=.94){g.drawImage(photo,0,0,1024,1024);return}
      g.save()
      g.beginPath()
      g.rect(0,0,1024,1024)
      g.clip()
      g.drawImage(sky,0,0,1024,1024)
      g.translate(512,512)
      const pull=ease(.012,.268,t), iris=ease(.225,.455,t), turn=ease(.46,.724,t)
      const fly=ease(.681,.924,t), end=ease(.767,.94,t)
      const fan=iris-turn
      const spin=1.73*t+1.32*pull+.77*iris+1.18*turn+1.88*fly
      const orbitRadius=900-443*pull+136*fan+475*fly
      for(const star of dust){
        const r=star.r*(1.42-.49*pull+.07*fan+1.38*fly)
        const a=star.a+spin*(star.z-.5)*.43
        const x=cos(a)*r,y=sin(a)*r
        const w=.95+star.z*2.5
        g.fillStyle=star.z>.6?'#ffd9b1ae':'#b6e8ff9c'
        g.fillRect(x,y,w,w)
      }
      const cards:Plate[]=[]
      for(let lane=0;lane<2;lane++){
        const count=lane?18:14
        const R=orbitRadius*(lane?1.41:1)
        const tilt=(lane?-.89:1.07)*(1-iris-turn)
        const roll=(lane?.95:-.65)+.56*sin(t*TAU-.17)
        const cr=cos(roll),sr=sin(roll)
        const flat=cos(tilt), deep=sin(tilt)
        const base=lane?-spin+.9:spin
        const z0=(lane?-308:0)-430*(1-pull)-700*fly
        // Tracks are sampled in the same perspective as the glass, including
        // their trailing light, which runs around the ring ahead of the prints.
        for(let rail=0;rail<3;rail++){
          const r=R*(rail===0?.756:rail===1?.773:1.23)
          g.beginPath()
          for(let i=0;i<=104;i++){
            const a=i*TAU/104
            const f=lens*r/(camera-z0-r*deep*sin(a))
            const x=cos(a)*f,y=sin(a)*flat*f
            g.lineTo(x*cr-y*sr,x*sr+y*cr)
          }
          g.strokeStyle=lane?'#ff906faf':'#80efffb3'
          g.lineWidth=rail===0?3.2:1.35
          g.stroke()
          const a=base*1.4+rail*2.4
          const f=lens*r/(camera-z0-r*deep*sin(a))
          glint(g,(cos(a)*cr-sin(a)*flat*sr)*f,(cos(a)*sr+sin(a)*flat*cr)*f,54+rail*9,!lane)
        }
        for(let i=0;i<count;i++){
          const a=i*TAU/count+base
          const x=cos(a)*R,y=sin(a)*R*flat
          const z=sin(a)*R*deep+z0
          cards.push({x:x*cr-y*sr,y:x*sr+y*cr,z,width:R*(lane?.308:.419),
            yaw:.49*sin(a+1.3*t)+.22*cos(a*2+spin),roll:roll+a-PI*.5+.16*cos(spin+a),
            film:plates[1+(i+lane)%2],hero:false,light:sin(a+spin*.6)*1.15+.5})
        }
      }
      const width=925-550*pull+135*fan+142*fly+603*end
      cards.push({x:0,y:0,z:camera-lens*418/width,width:418,hero:true,
        yaw:(-.07-.29*sin(t*TAU*2.67))* (1-end),
        roll:(-.135+.33*pull-.36*iris+.29*turn)*(1-end),
        film:plates[0],light:-.43+2.15*((t*2.8)%1)})
      cards.sort((a,b)=>a.z-b.z)
      for(const plate of cards)project(g,plate,t)
      g.restore()
    },
    dispose(){for(const buffer of [...plates,sky]) buffer.width=buffer.height=0}
  }
}
