// Two dry ink plates printed from the actual photograph, then a wet pigment burst.
// Generate the dot screens, directional pen marks and drop trajectories just once.
export function ink(photo: HTMLImageElement) {
  const size = 1024
  let seed = 222213
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const clamp = (v:number) => Math.max(0, Math.min(1,v))
  const smooth = (v:number) => { v = clamp(v); return v*v*(3-2*v) }
  function plate() {
    const c = document.createElement('canvas')
    c.width = c.height = size
    return c.getContext('2d')!
  }
  const night = plate(), print = plate()
  const red = '#ff163b', blue = '#00ebe7', yellow = '#ffe850', pink = '#ff229c'
  const colors = [red, blue, yellow, pink, '#9340fc', '#fff4da']

  function separate() {
    print.drawImage(photo,0,0,size,size)
    const a = print.getImageData(0,0,size,size), b = night.createImageData(size,size)
    const pixels = a.data, paper = b.data
    const tones = new Uint8Array(size*size), histogram = new Uint32Array(256)
    for (let i=0; i<tones.length; i++) {
      const j=i*4
      const l=(pixels[j]*70 + pixels[j+1]*160 + pixels[j+2]*26) >> 8
      tones[i] = l
      histogram[l]++
    }
    function percentile(amount:number) {
      let n=amount*tones.length
      for (let i=0;i<256;i++) if ((n -= histogram[i]) <= 0) return i
      return 255
    }
    const lo=percentile(.035), span=Math.max(60,percentile(.95)-lo)
    const screen=Float32Array.from({length:83},(_,i)=>Math.cos(i*2*Math.PI/83))
    const key = new Path2D(), accent = new Path2D()
    for (let y=0;y<size;y++) {
      const weave = random()*4
      for(let x=0;x<size;x++){
        const i=y*size+x, j=i*4
        const grain = (random()-.5)*25 + weave
        const l = clamp((tones[i]-lo+grain*.18)/span)
        const dx = x>=2 && x<size-2 ? tones[i+2]-tones[i-2] : 0
        const dy = y>=2 && y<size-2 ? tones[i+2048]-tones[i-2048] : 0
        const edge = Math.abs(dx)+Math.abs(dy)
        const d = (screen[(x*7+y*3)%83]+screen[((size-x)*3+y*7)%83])*.24
        // The cool plate uses fine crossed hatching. The warm plate has a
        // coarser, rotated dot screen and deliberately misregistered spot ink.
        const hatch = (x+2*y)%13 < 2 ? 1 : 0
        const bright = clamp((edge-10)/58)
        const shade = l*l*(.2 + .5*hatch + (d>.22 ? .3 : 0))
        paper[j]=14+grain*.52 + shade*137 + bright*140
        paper[j+1]=9+grain*.47 + shade*150 + bright*159
        paper[j+2]=35+grain*.75 + shade*203 + bright*204
        paper[j+3]=255
        const tone=l+d*.34
        const warm = pixels[j] - pixels[j+2] + (512-x)*.05 > 2
        let r=26,g=11,h=57
        if (tone>.88) {r=255;g=245;h=201}
        else if(tone>.65){r=warm?255:113;g=warm?182:253;h=warm?68:224}
        else if(tone>.38){r=warm?255:11;g=warm?49:191;h=warm?103:219}
        else if(tone>.17){r=warm?162:67;g=warm?12:39;h=warm?108:187}
        const k=clamp((edge-29)/80)*.88
        pixels[j]=r+(23-r)*k+grain
        pixels[j+1]=g+(10-g)*k+grain
        pixels[j+2]=h+(46-h)*k+grain
        if (edge>32 && random()<.053) {
          // Follow the local edge tangent rather than placing generic scratches.
          const reach=(4+random()*11)/edge
          const vx=dy*reach,vy=-dx*reach
          const path=dx>0 ? key : accent
          path.moveTo(x-vx*.4,y-vy*.4)
          path.lineTo(x+vx,y+vy)
        }
      }
    }
    night.putImageData(b,0,0)
    print.putImageData(a,0,0)
    for(const [path,color] of [[key,blue],[accent,pink]] as const){
      night.strokeStyle=color
      night.lineWidth=1.65
      night.globalAlpha=.9
      night.stroke(path)
      print.strokeStyle='#1d103c'
      print.globalAlpha=.46
      print.lineWidth=1.35
      print.stroke(path)
    }
  }
  separate()

  // One pressure-sensitive stroke consists of an opaque chisel core with
  // several independent dry bristles. Coordinates are in the pen's own frame.
  const bristles=Array.from({length:17},(_,i)=>({
    offset:(i%2?-1:1)*(.34+random()*.31), width:.011+random()*.029, drag:random()*.15
  }))
  function mark(c:CanvasRenderingContext2D,path:Path2D,length:number,p:number,width:number,color:string){
    if(p<=0)return
    c.save()
    c.lineCap='butt'
    c.lineJoin='round'
    c.strokeStyle=color
    c.lineWidth=width*.78
    c.setLineDash([length*p,length*2])
    c.stroke(path)
    for(let i=0;i<bristles.length;i++){
      const f=bristles[i]
      c.save()
      c.translate(width*f.offset*.47,width*f.offset)
      if(i%5===0)c.strokeStyle='#fff2cc'
      c.globalAlpha *= i%5===0 ? .62 : .88
      c.lineWidth=f.width*width
      c.setLineDash([length*Math.max(.001,p-f.drag),length*2])
      c.stroke(path)
      c.restore()
    }
    c.restore()
  }
  const two = new Path2D('M 4 89 C 76 -62 310 -39 224 115 Q 192 177 6 302 Q 122 274 291 288')
  const tag = new Path2D('M -38 379 Q 199 314 656 360')
  const strokes = Array.from({length:9},(_,i)=>{
    const dir = i%2===0 ? 1 : -1
    const curve = random()*48-24
    const path=new Path2D()
    path.moveTo(-810,0)
    path.quadraticCurveTo(0,curve,810,0)
    const fringe=Array.from({length:33},()=>random()*25)
    return {dir,path,fringe,start:.11+i*.037,y:-620+i*155}
  })
  // Irregular, connected extrusions give the reveal the edge of a liquid
  // splash. Satellite flecks follow the same azimuths as the largest jets.
  const pool=new Path2D()
  const drops: {x:number,y:number,r:number,angle:number,color:string,delay:number}[]=[]
  const spokes=89
  for(let i=0;i<spokes;i++){
    const angle=(i+random()*.44)*2*Math.PI/spokes
    const u=Math.cos(angle),v=Math.sin(angle)
    const extent=1+random()*.16
    const tip=extent+Math.pow(random(),3)*.87
    const w=.007+random()*.022
    pool.lineTo(u*extent+v*.03, v*extent-u*.03)
    pool.bezierCurveTo(u*extent-v*.012,v*extent+u*.012,
      u*tip+v*w,v*tip-u*w,u*tip,v*tip)
    pool.quadraticCurveTo(u*tip-v*w,v*tip+u*w,u*extent-v*.031,v*extent+u*.031)
    for(let j=0;j<5;j++){
      const offset=(random()-.5)*.11
      const distance=tip+.1+random()*1.45
      drops.push({x:u*distance+v*offset,y:v*distance-u*offset,
        angle,delay:random()*.12,r:1.4+Math.pow(random(),3)*14,color:colors[(i+j)%colors.length]})
    }
  }
  pool.closePath()

  function draw(c:CanvasRenderingContext2D,t:number) {
    if(t>=.92){c.drawImage(photo,0,0,size,size);return}
    c.save()
    const zoom=1+.11*(1-smooth(t/.92))
    c.translate(512,512)
    c.scale(zoom,zoom)
    c.translate(-512,-512)
    if(t < .486){
      c.drawImage(night.canvas,0,0)
      c.save()
      c.translate(188,414)
      c.rotate(-.215)
      mark(c,two,910,smooth((t+.04)/.105),69,red)
      c.translate(290,0)
      mark(c,two,910,smooth((t-.007)/.105),69,red)
      c.translate(-290,0)
      mark(c,tag,760,smooth((t-.06)/.08),32,yellow)
      c.restore()
      const mask=new Path2D()
      const rot=-.34, cos=Math.cos(rot),sin=Math.sin(rot)
      let done=0
      for(const s of strokes){
        const q=smooth((t-s.start)/.08)
        if(!q)break
        if(q===1){done++;continue}
        const x=512-sin*s.y,y=512+cos*s.y
        c.save()
        c.translate(x,y);c.rotate(rot);c.scale(s.dir,1)
        mark(c,s.path,1620,q,212,s.dir===1?pink:blue)
        mark(c,s.path,1620,Math.max(0,q-.023),129,yellow)
        c.restore()
        if(q<.09)continue
        const swatch=new Path2D()
        const tip=-810+1620*q-66
        swatch.moveTo(-810,-81)
        for(let i=0;i<s.fringe.length;i++){
          swatch.lineTo(tip-s.fringe[i]+i*.68,i*5-81)
        }
        swatch.lineTo(-810,79)
        swatch.closePath()
        // Reverse both axes together to avoid winding gaps between passes.
        mask.addPath(swatch,new DOMMatrix([cos*s.dir,sin*s.dir,-sin*s.dir,cos*s.dir,x,y]))
      }
      if(done){
        // All dry marker tips are already beyond the frame. A single rectangle
        // replaces the overlapping paths for those completed swipes.
        const dry=new Path2D()
        dry.rect(-810,-701,1620,155*done+5)
        mask.addPath(dry,new DOMMatrix([cos,sin,-sin,cos,512,512]))
      }
      c.save();c.clip(mask)
      c.drawImage(print.canvas,0,0)
      c.restore()
    }else c.drawImage(print.canvas,0,0)
    if(t>.48){
      const expand=clamp((t-.48)/.44)
      const r=822*expand**1.65
      c.save()
      c.translate(512,478)
      for(const d of drops){
        const q=clamp((t-.48-d.delay)/.32)
        if(q===0||q===1)continue
        const s=d.r*Math.sin(Math.PI*q)
        const dist=410*(1-(1-q)**2)
        const x=d.x*dist,y=d.y*dist+q*q*102
        if(Math.abs(x)>546 || Math.abs(y)>580 || x*x+y*y<(r-34)**2)continue
        c.beginPath()
        c.ellipse(x,y,s*1.95,s,d.angle,0,Math.PI*2)
        c.fillStyle=d.color;c.fill()
      }
      const crest= Math.sin(expand*Math.PI)
      for(const [i,color] of [blue,pink,yellow].entries()){
        c.save()
        const radius=r+crest*(133-43*i)
        c.rotate((i-1)*.09*crest)
        c.scale(radius,radius)
        c.fillStyle=color;c.fill(pool)
        c.restore()
      }
      c.scale(r,r);c.clip(pool)
      c.scale(1/r,1/r)
      c.drawImage(photo,-512,-478,size,size)
      c.restore()
    }
    c.restore()
  }
  return {draw,dispose(){ night.canvas.width=night.canvas.height=print.canvas.width=print.canvas.height=0 }}
}
