// Registration space is 1000 × 1100. The base is a truncated cone with two
// elliptical lips. The photograph remains planar inside the inner glass.
type Ctx = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
type Stops = [number, string][];
type Photo = HTMLImageElement | HTMLCanvasElement | null;

const PI = Math.PI;
const TAU = PI * 2;
const X = 500, Y = 501, R = 480;
const clamp = (value:number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const wrap = (n:number, length=1) => n - length * Math.floor(n / length);
function smooth(x:number) { const f = clamp(x); return f*f*(3-2*f); }
function gradient(g:CanvasGradient, stops:Stops) {
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  return g;
}
function flat(c:Ctx, x:number,y:number,w:number,h:number, stops:Stops) {
  return gradient(c.createLinearGradient(x,y,w,h),stops);
}
function radial(c:Ctx, x:number, y:number, radius:number, stops:Stops) {
  return gradient(c.createRadialGradient(x,y,0,x,y,radius),stops);
}
function oval(c:Ctx,x:number,y:number,a:number,b:number,paint:Paint,angle=0) {
  c.fillStyle=paint;
  c.beginPath();
  c.ellipse(x,y,a,b,angle,0,TAU);
  c.fill();
}
function light(c:Ctx,x:number,y:number,a:number,b:number,color:string,angle=0) {
  c.save();
  c.translate(x,y);
  c.rotate(angle);
  c.scale(a,b);
  c.fillStyle=radial(c,0,0,1,[[0,color],[1,'rgba(0,0,0,0)']]);
  c.fillRect(-1,-1,2,2);
  c.restore();
}
function sphere(c:Ctx) {
  c.beginPath();
  c.arc(X,Y,R,0,TAU);
  c.clip();
}
function lip(c:Ctx) {
  // Upper front edge of plinth. Clip any falling snow below it.
  c.beginPath();
  c.moveTo(0,0); c.lineTo(1000,0); c.lineTo(1000,870);
  c.lineTo(815,870); c.bezierCurveTo(810,922,190,922,185,870);
  c.lineTo(0,870); c.closePath(); c.clip();
}
function cover(c:Ctx, photo:Photo, w:number, h:number, zoom:number, panX:number, panY:number) {
  const iw=(photo&&'naturalWidth' in photo?photo.naturalWidth:photo?.width)||0;
  const ih=(photo&&'naturalHeight' in photo?photo.naturalHeight:photo?.height)||0;
  if(!photo || !iw || !ih) {
    c.fillStyle=flat(c,0,0,0,h,[[0,'#050d1a'],[.47,'#25384f'],[.88,'#394761'],[1,'#142237']]);
    c.fillRect(0,0,w,h);
    return;
  }
  // Cast photos are composed nearly edge to edge. Inset the group within
  // the glass, extending the outer pixels into a dark rim, without another bitmap.
  if (zoom<1) {
    const size=Math.min(w,h)*clamp(zoom,.75,1)
    const side=(w-size)/2, top=(h-size)/2*(1+clamp(panY,-1,1))
    const bottom=h-size-top
    c.fillStyle='#090811'
    c.fillRect(0,0,w,h)
    c.drawImage(photo,0,0,iw,ih,side,top,size,size)
    c.drawImage(photo,0,0,iw,1,side,0,size,top+1)
    c.drawImage(photo,0,ih-1,iw,1,side,top+size-1,size,bottom+1)
    c.drawImage(photo,0,0,1,ih,0,top,side+1,size)
    c.drawImage(photo,iw-1,0,1,ih,side+size-1,top,side+1,size)
    const stops:Stops=[[0,'#040812fa'],[(1-zoom)/2,'#05061a44'],[.16,'#05061a00'],[.84,'#05061a00'],[(1+zoom)/2,'#05061a44'],[1,'#040812fa']]
    c.fillStyle=flat(c,0,0,w,0,stops)
    c.fillRect(0,0,w,h)
    c.fillStyle=flat(c,0,0,0,h,panY===0?stops:[
      [0,'#040812fa'],[top/h,'#05061a44'],[top/h+.04,'#05061a00'],
      [1-bottom/h-.04,'#05061a00'],[1-bottom/h,'#05061a44'],[1,'#040812fa']
    ])
    c.fillRect(0,0,w,h)
    return
  }
  const scale=Math.max(w/iw,h/ih)*clamp(zoom,1,3);
  const sw=w/scale, sh=h/scale;
  const xx=(iw-sw)*(.5-clamp(panX,-1,1)*.5);
  // Raise the default crop slightly so portraits have more headroom.
  const bias=.12*clamp(ih/iw-1,0,.6);
  const yy=(ih-sh)*clamp(.5-bias*(1-Math.abs(clamp(panY,-1,1)))-clamp(panY,-1,1)*.5);
  c.drawImage(photo,Math.max(0,xx),Math.max(0,yy),sw,sh,0,0,w,h);
}
function lighting(c:Ctx, w:number, h:number, hour:number) {
  const amount = twilight(hour);
  const sunset = Math.max(0,1-Math.abs(18.1-hour)/3.5);
  const dawn = Math.max(0,1-Math.abs(6.6-hour)/2.6);
  if (amount>0) {
    c.globalAlpha=amount;
    c.fillStyle=flat(c,0,0,0,h,[[0,'#081b4070'],[.5,'#16366f13'],[1,'#1007354c']]);
    c.fillRect(0,0,w,h);
    light(c,w*.78,h*.15,w*.55,h*.45,'#7696ff2a');
  }
  if(sunset+dawn>0) {
    c.globalAlpha=sunset+dawn;
    const x=sunset>0? w*.93: w*.03;
    c.fillStyle=flat(c,0,0,0,h,[[0,'#f0685435'],[.52,'#ff954611'],[1,'#7f271b33']]);
    c.fillRect(0,0,w,h);
    light(c,x,h*.27,w*.63,h*.63,'#ffbd6675');
  }
  c.globalAlpha=1;
}
function twilight(hour:number) {
  return Math.max(1-smooth((hour-4.5)/3),smooth((hour-17.5)/3));
}
function reset(c:Ctx,canvas:HTMLCanvasElement,w:number,h:number) {
  c.setTransform(1,0,0,1,0,0);
  c.clearRect(0,0,canvas.width,canvas.height);
  c.globalAlpha=1;
  c.globalCompositeOperation='source-over';
  c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
}

// Curved strips of a reflected softbox. Angles are in screen coordinates.
function glint(c:Ctx,from:number,to:number,r:number,thickness:number,paint:Paint) {
  const a=from*PI/180, b=to*PI/180;
  c.beginPath();
  c.arc(X,Y,r,a,b);
  for(let k=24;k>=0;k--) {
    const t=k/24, angle=a+(b-a)*t;
    const d=r-thickness*Math.pow(Math.sin(PI*t),.75);
    c.lineTo(X+d*Math.cos(angle),Y+d*Math.sin(angle));
  }
  c.closePath();
  c.fillStyle=paint;
  c.fill();
}
function celestial(c:Ctx,hour:number) {
  const dark=twilight(hour);
  const x=709,y=174;
  if(dark>.01) {
    c.save();
    c.globalAlpha=dark;
    light(c,x-13,y+12,136,138,'#ffc99c70');
    light(c,x,y,88,88,'#ffffff48');
    c.translate(x,y); c.rotate(-.11);
    // Intersecting circles give the moon two sharp cusps.
    const a=-PI/4, half=Math.acos(27/136);
    c.beginPath(); c.arc(0,0,68,a+half,a+TAU-half);
    c.arc(27*Math.cos(a),27*Math.sin(a),68,a+PI+half,a+PI-half,true);
    c.closePath();
    c.fillStyle=flat(c,-55,45,15,-54,[[0,'#fffef7'],[.35,'#ffe5d2'],[1,'#fffaff']]);
    c.shadowColor='#ffe3cd'; c.shadowBlur=12; c.fill(); c.shadowBlur=0;
    c.clip();
    for(let i=0;i<60;i++) oval(c,65*Math.sin(i*88),65*Math.cos(i*29),i%6+2,i%4+1,'#96685721');
    c.restore();
  }
  if(dark<1) {
    c.save(); c.globalAlpha=1-dark;
    light(c,x,y,152,152,'#ffeabb80');
    light(c,x,y,61,61,'#fffedcbd');
    oval(c,x,y,27,27,'#fffae6');
    c.restore();
  }
}
function glass(c:Ctx,hour:number,showSky:boolean) {
  c.save(); sphere(c);
  if(showSky) celestial(c,hour);
  // Fresnel edging and internal reflections are kept at the periphery.
  oval(c,X,Y,R,R,radial(c,X,Y,R,[
    [0,'#00000000'],[.63,'#0a1b3100'],[.83,'#12213919'],[.91,'#0d1d3038'],
    [.955,'#afccf434'],[.967,'#e2f1ff66'],[.974,'#16253951'],[.989,'#cee5ff9c'],
    [.996,'#f3faffeb'],[1,'#b6c8de88']]));
  light(c,247,95,204,32,'#ebf3ff8e',-.56);
  light(c,175,162,165,45,'#cce2ff78',-.83);
  light(c,160,824,180,33,'#ffefe868',.9);
  light(c,838,828,174,49,'#ffe2ce80',-.88);
  glint(c,213,269,462,23,flat(c,120,220,445,20,[[0,'#c2dcff00'],[.43,'#f7f9ffdc'],[.63,'#ffffff'],[1,'#8ebdff00']]));
  glint(c,224,252,451,9,'#ffffffb5');
  glint(c,188,216,447,15,flat(c,64,416,114,244,[[0,'#a2d2fa12'],[.3,'#e8f4ff9c'],[.8,'#def0ffee'],[1,'#afccff00']]));
  glint(c,196,211,455,7,'#f7faffb8');
  glint(c,176,193,469,6,'#bee6ff82');
  glint(c,271,304,469,5,'#d2e3fba6');
  glint(c,277,312,454,3,'#d6e8f790');
  glint(c,317,353,460,8,'#d7eaff76');
  glint(c,328,348,447,6,'#e1eeff9a');
  glint(c,330,339,453,2,'#fff');
  glint(c,12,58,465,14,'#ffffff86');
  glint(c,124,160,460,6,'#ffdfbc8e');
  light(c,266,106,46,42,'#ffffff8d');
  light(c,815,837,130,21,'#ffe4cfc5',-.75);
  c.restore();
}

const chrome:Stops=[
  [0,'#162231'],[.012,'#ecc3c1'],[.022,'#47485a'],[.037,'#19263d'],[.045,'#f7fbff'],
  [.055,'#90848f'],[.061,'#313144'],[.076,'#102036'],[.083,'#e4eaff'],[.095,'#35344a'],
  [.116,'#0c1728'],[.132,'#596075'],[.141,'#e6cbbe'],[.155,'#625e6a'],[.18,'#373545'],
  [.203,'#727487'],[.226,'#bbb6b9'],[.27,'#806c67'],[.313,'#34313a'],[.353,'#1c202c'],
  [.395,'#070d15'],[.487,'#2b2c34'],[.567,'#14171f'],[.604,'#090a10'],[.65,'#141521'],
  [.663,'#9b6f4c'],[.701,'#3e3b43'],[.722,'#998f90'],[.74,'#313849'],[.769,'#e4ddd8'],
  [.79,'#fffdf9'],[.824,'#fff7f4'],[.849,'#747786'],[.865,'#263448'],[.889,'#515567'],
  [.914,'#1b2535'],[.942,'#596175'],[.957,'#1b2440'],[.976,'#b4c4d6'],[.984,'#fad5ca'],[1,'#191b2a']
];
function stand(c:Ctx) {
  c.save();
  light(c,500,968,499,94,'#bdccf03a');
  oval(c,500,987,360,59,'#03050ae8');
  c.beginPath();
  c.moveTo(173,879); c.lineTo(827,879); c.lineTo(857,966);
  c.ellipse(500,966,357,58,0,0,PI); c.closePath();
  c.fillStyle=flat(c,144,0,856,0,chrome); c.fill();
  oval(c,500,886,331,43,'#090f16');
  oval(c,500,879,329,39,flat(c,172,0,830,0,chrome));
  // Construct the conical mirror in narrow projected strips.
  const sides=370;
  for(let i=0;i<sides;i++) {
    const u=2*i/sides-1, v=u+2/sides;
    const y=Math.sqrt(Math.max(0,1-u*u));
    const a=500+328*u,b=500+357*u;
    const ay=886+34*y,by=962+55*y;
    const dx=328*(v-u)+.92, ex=357*(v-u)+.92;
    if(!i) c.fillStyle=flat(c,172,0,828,0,chrome);
    c.save();
    c.transform(1,0,(b-a)/(by-ay),1,(a-b)*ay/(by-ay),0);
    c.beginPath();
    c.moveTo(a,ay-1);c.lineTo(a+dx,ay-1);
    c.lineTo(a+ex,by+1);c.lineTo(a,by+1);c.closePath();c.fill();
    c.restore();
  }
  // Cool specular top and warm bounce off the floor.
  for (const [rx,ry,y,w,color] of [
    [328,37,880,8,'#213148'],[328,37,878,6,'#dbe6ff'],[328,38,881,2,'#fffdfa'],
    [357,55,972,11,'#0d1018'],[357,55,968,7,'#584c50'],[357,55,963,3,'#ffd5c4'],
    [357,55,959,2,'#e4e7efb0']
  ] as const) {
    c.beginPath(); c.ellipse(500,y,rx,ry,0,0,PI);
    c.strokeStyle=color; c.lineWidth=w; c.stroke();
  }
  light(c,282,911,72,10,'#fff7e8f0',.065);
  light(c,690,909,66,9,'#d4e3ffd6',-.07);
  light(c,772,993,43,18,'#fffef2ff',-.14);
  c.strokeStyle='#ff3343';
  c.shadowBlur=11; c.shadowColor='#ff0014';
  c.lineWidth=5; c.lineCap='round'; c.lineJoin='round';
  for(const x of [461,508]){
    c.beginPath();
    c.moveTo(x,957);
    c.bezierCurveTo(x+1,935,x+36,936,x+32,957);
    c.bezierCurveTo(x+31,966,x+10,984,x,994);
    c.lineTo(x+33,994);
    c.stroke(); c.stroke();
  }
  c.restore();
}
function makeFlakes() {
  // Stable seed: opening an export or pausing motion never reshuffles the composition.
  let seed=2222;
  function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  return Array.from({length:1200},(_,i)=>{
    const r=Math.sqrt(rnd())*.987, azimuth=rnd()*TAU;
    const x=r*Math.cos(azimuth), z=r*Math.sin(azimuth);
    return {x,z,y:rnd(),height:2*Math.sqrt(1-r*r),size:.65+Math.pow(rnd(),2.3)*2.95,
      rate:.027+rnd()*.085,drift:rnd()*TAU, shine:i%19===0};
  })
}
const flakes = makeFlakes();
function snowfall(c:Ctx,phase:number,motion:number) {
  c.save();
  sphere(c); lip(c);
  c.fillStyle='#f6fbff';
  for(const f of flakes) {
    const a=Math.sin(phase*.83+f.drift);
    const t=wrap(f.y+phase*f.rate/Math.max(.32,f.height)+motion*.23*a);
    let y=(t-.5)*f.height;
    const theta=a*(.037+motion*.88), cos=Math.cos(theta), sin=Math.sin(theta);
    const x=f.x*cos-f.z*sin, z=f.z*cos+f.x*sin;
    // Project the snow inside the sphere and attenuate near the portrait.
    const scale=1+.092*z;
    const xx=X+x*R*scale;
    y*=scale;
    const yy=Y+y*R;
    const clear=smooth(((x+.05)**2*3.7+(y+.2)**2*2.65-.49)*1.4);
    if (clear<.05) continue;
    const intensity=(.74+.2*z+.18*Math.sin(phase*2+f.drift))*clear;
    const s=f.size*(.86+.36*z);
    c.globalAlpha=clamp(intensity);
    c.beginPath();c.arc(xx,yy,s,0,TAU);c.fill();
    if(f.shine) {
      const pulse=Math.pow((Math.cos(phase*2.4+f.drift)+1)*.5,3);
      c.globalAlpha=clamp(intensity*(.3+pulse));
      c.fillRect(xx-.8, yy-6*s,1.6,12*s);
      c.fillRect(xx-4*s,yy-.8,8*s,1.6);
      c.globalAlpha*=.24;
      c.beginPath();c.arc(xx,yy,s*3.5,0,TAU);c.fill();
    }
  }
  c.restore();
}

interface Stage { layer:HTMLCanvasElement; src:string; photo:Photo; key:string }
const stages = new WeakMap<HTMLCanvasElement, Stage>();
export function releaseGlobe(canvas:HTMLCanvasElement) {
  const stage=stages.get(canvas)
  if(stage) {
    stage.layer.width=stage.layer.height=0
    stages.delete(canvas)
  }
  canvas.width=canvas.height=0
}
function prepare(layer:HTMLCanvasElement, photo:Photo,hour:number,zoom:number,panX:number,panY:number,finished:boolean,showSky:boolean) {
  const c=layer.getContext('2d');
  if(!c)return;
  reset(c,layer,1000,1100);
  light(c,X,Y,R*1.09,R*1.09,'#9bbaf6c0');
  light(c,174,178,165,80,'#acc6ef5b',-.81);
  stand(c);
  c.save();
  sphere(c);
  lip(c);
  c.save();
  c.translate(X-R,Y-R);
  cover(c,photo,R*2,R*2,zoom,panX,panY);
  if(!finished) lighting(c,R*2,R*2,hour);
  c.restore();
  // Refract only the thin outer annulus. The face is never distorted.
  if(photo && layer.width>50) {
    const source=document.createElement('canvas');
    source.width=layer.width;source.height=layer.height;
    source.getContext('2d')?.drawImage(layer,0,0);
    for(let i=0;i<8;i++){
      const t=1-i/8;
      const radius=R*(.91+.09*t), s=1+t*t*.026;
      c.save();
      c.beginPath();c.arc(X,Y,radius,0,TAU);c.clip();
      c.drawImage(source,X*(1-s),Y*(1-s),1000*s,1100*s);
      c.restore();
    }
    source.width=source.height=0;
  }
  glass(c,hour,showSky);
  c.restore();
}

/** Draw a frame, with elapsed seconds for phase and shake strength in [0,1]. */
export function drawGlobe(canvas:HTMLCanvasElement,photo:Photo,hour:number,phase:number,motion:number,zoom=1,panX=0,panY=0,finished=false,showSky=true):void {
  const c=canvas.getContext('2d');
  if(!c||!canvas.width||!canvas.height)return;
  const key=[canvas.width,canvas.height,hour,zoom,panX,panY,finished,showSky,photo?.width].join('/');
  let stage=stages.get(canvas);
  const src=photo&&'src' in photo?(photo.currentSrc||photo.src):'';
  if(!stage||stage.key!==key||photo!==stage.photo||src!==stage.src) {
    const layer=stage?.layer || document.createElement('canvas');
    if(layer.width!==canvas.width)layer.width=canvas.width;
    if(layer.height!==canvas.height)layer.height=canvas.height;
    prepare(layer,photo,wrap(hour,24),zoom,panX,panY,finished,showSky);
    stage={layer,photo,src,key};
    stages.set(canvas,stage);
  }
  c.save();
  reset(c,canvas,1000,1100);
  c.drawImage(stage.layer,0,0,1000,1100);
  snowfall(c,phase,clamp(motion));
  c.restore();
}

export async function decode(url: string) {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch {
    throw Error('Couldn’t open that picture. Try another photo or scene.')
  }
  return image
}
