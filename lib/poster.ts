import {decode} from './globe'
import {lines} from './lines'

const cream='#fff6e0'
const dark='#100d19'
const hot='#ff608f'
const marker='400 98px Ink, cursive'
const condensed='800 102px Rink, sans-serif'
const serif='italic 700 96px Georgia, serif'

export async function posterFonts(){
  await Promise.all([marker,condensed].map(font=>document.fonts.load(font).catch(()=>[])))
}

// Draw from clean source each time. On a globe the lettering must fit above
// the plinth and within the glass. Never shrink the original portrait.
export function lettered(photo:HTMLImageElement,id:number,globe=false) {
  const billing=lines[id]
  if(!billing) throw Error('This photo has no poster.')
  const [setup,payoff,style]=billing
  const canvas=document.createElement('canvas')
  canvas.width=photo.naturalWidth
  canvas.height=photo.naturalHeight
  const c=canvas.getContext('2d')
  if(!c) throw Error('Try opening the poster again.')
  c.drawImage(photo,0,0)
  c.scale(canvas.width/1024,canvas.height/1024)
  // The CD and the ribbon sit in the bottom quarter of their respective photos.
  // Keep the lettering clear of the object that explains each reaction.
  const lowCaption=id===59||id===62||id===66
  const shade=c.createLinearGradient(0,id===55?843:id===57?535:lowCaption?765:globe?556:650,0,id===55||lowCaption?1024:id===57?845:globe?858:1024)
  shade.addColorStop(0,'#07061100')
  shade.addColorStop(.55,'#090612b5')
  shade.addColorStop(1,id===57?'#05040b00':'#05040bf5')
  c.fillStyle=shade
  c.fillRect(0,0,1024,1024)
  c.translate(512,id===57?706:lowCaption?(globe?849:913):globe?771:885)
  if(globe){const scale=id>=36 ? .82 : .71; c.scale(scale,scale)}
  c.textAlign='center'
  c.lineJoin='round'
  function fit(text:string,font:string,mid:number,height:number,color:string,outline=0,width=918){
    const ctx=c!
    ctx.save()
    ctx.font=font
    const ink=ctx.measureText(text)
    const high=ink.actualBoundingBoxAscent||76
    const low=ink.actualBoundingBoxDescent||0
    const scale=Math.min(width/Math.max(ink.width,ink.actualBoundingBoxLeft+ink.actualBoundingBoxRight),height/(high+low))
    ctx.translate(0,mid)
    ctx.scale(scale,scale)
    ctx.fillStyle=color
    if(outline){
      ctx.strokeStyle=dark
      ctx.lineWidth=outline
      ctx.strokeText(text,0,(high-low)/2)
    }
    ctx.fillText(text,0,(high-low)/2)
    ctx.restore()
  }
  if(id===55){
    // One line above the cast and one below the jewel case.
    const origin=globe?771:885
    const scale=globe ? .82 : 1
    fit(setup,condensed,((globe?111:64)-origin)/scale,72,cream,7,globe?708:766)
    fit(payoff,serif,((globe?906:940)-origin)/scale,globe?73:84,'#ffde91',6,globe?724:932)
  }else if(lowCaption){
    fit(setup,condensed,-41,58,cream,6,globe?780:904)
    fit(payoff,serif,38,76,id===59?'#ffe3ee':id===66?'#b9eaff':'#ffde91',6,globe?716:936)
  }else if(style==='graded'){
    c.rotate(-.038)
    c.fillStyle='#fff9ea'
    c.fillRect(-406,-100,812,203)
    c.fillStyle='#a9c9d4'
    for(let y=-76;y<102;y+=32)c.fillRect(-406,y,812,2)
    c.fillStyle='#ed989b'
    c.fillRect(-349,-100,3,203)
    fit(setup,condensed,-49,60,'#142035',0,677)
    fit(payoff,marker,36,80,'#c0182c',0,667)
    c.strokeStyle='#bd0d26'
    c.lineWidth=5
    c.beginPath()
    c.moveTo(-186,85);c.quadraticCurveTo(7,70,216,85);c.stroke()
  }else if(style==='receipt'){
    c.rotate(-.032)
    c.fillStyle=cream
    c.fillRect(-439,-118,878,228)
    for(let i=-438;i<439;i+=16){
      c.beginPath()
      c.moveTo(i,109); c.lineTo(i+8,119);c.lineTo(i+16,109)
      c.fill()
    }
    c.fillStyle=dark
    for(let x=-409;x<409;x+=20)c.fillRect(x,-52,11,2)
    fit('CLOTHES OVER BRO’S     /     RETURN     /     #0022','bold 60px monospace',-83,25,dark,0,780)
    fit(setup,condensed,-7,57,dark)
    fit(payoff,marker,61,65,'#b6123d',0,800)
  }else if(style==='ink'){
    c.rotate(-.043)
    const color=id===39?'#a5dcff':id===50||id===56?'#ffdf46':hot
    fit(setup,condensed,-55,76,cream,6)
    fit(payoff,marker,39,87,color,6)
    c.beginPath()
    c.moveTo(-348,108);c.quadraticCurveTo(0,73,372,103)
    c.quadraticCurveTo(-28,91,-348,108);c.fillStyle=color;c.fill()
  }else if(style==='marquee'){
    const color=id===36?'#ff5d61':id===48?'#82f0d4':id===51?'#ecff99':id===57?'#ffbc7a':'#ff95d3'
    c.shadowColor=color
    c.shadowBlur=globe?8:16
    fit(setup,marker,-62,59,cream,4)
    c.shadowBlur=0
    fit(payoff,condensed,29,99,color,6)
    c.fillStyle=color
    for(let n=0;n<2;n++) for(const side of [-1,1]){
      c.fillRect(side*195,93+n*7,side*(241-n*60),3)
    }
    fit('★    ★    ★','bold 55px sans-serif',95,23,cream)
  }else if(style==='varsity'){
    c.rotate(-.036)
    const color=id===38?'#a5d9ff':'#ff818c'
    c.fillStyle=color
    c.fillRect(-419,-111,838,6)
    c.fillRect(-419,105,838,6)
    fit(setup,serif,-56,59,cream,6)
    fit(payoff,condensed,37,88,color,5)
  }else{
    const color=id===46?'#ffc17b':id===47?'#b9eaff':id===58?'#7bd5ff':id===53?'#ffe3ee':id===60?'#ff97cb':'#ffde91'
    fit(setup,condensed,-58,69,cream,5)
    fit(payoff,serif,42,104,color,4)
    if(id===49||id===30||id===53||id===60||id===61||id===63||id===64){
      ;['#ff3b47','#46cbff','#ffde49','#ff3b47','#39a8ff','#ffd250'].forEach((tone,i)=>{
        c.fillStyle=tone;c.beginPath();c.arc((i-2.5)*34,-117,7,0,Math.PI*2);c.fill()
      })
    }
  }
  return canvas
}
export async function poster(data:string,id:number) {
  const [image]=await Promise.all([decode(data),posterFonts()])
  const canvas=lettered(image,id)
  try{return canvas.toDataURL('image/jpeg',.96)}
  finally{canvas.width=canvas.height=0}
}
