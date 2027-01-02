'use client'
import {useEffect,useState} from 'react'
import {Download} from 'lucide-react'

type AppNavigator = Navigator & {standalone?:boolean; install?:()=>Promise<unknown>}
type InstallOffer = Event & {prompt:()=>Promise<unknown>}

// The browser can make a one-use offer long before Settings opens.
export default function InstallGuide({visible}:{visible:boolean}){
 const [installed,setInstalled]=useState(false)
 const [native,setNative]=useState(false)
 const [offer,setOffer]=useState<InstallOffer|null>(null)
 const [requesting,setRequesting]=useState(false)
 const [manual,setManual]=useState(false)
 useEffect(()=>{
  const nav=navigator as AppNavigator
  const display=window.matchMedia('(display-mode: standalone)')
  const complete=()=>{setInstalled(true);setOffer(null)}
  if(window.studioInstalled||nav.standalone||display.matches){complete();return}
  setNative(typeof nav.install==='function')
  if(window.studioOffer)setOffer(window.studioOffer)
  const ready=(e:Event)=>{
   if(typeof (e as InstallOffer).prompt!=='function')return
   e.preventDefault()
   setOffer(e as InstallOffer)
  }
  window.addEventListener('beforeinstallprompt',ready)
  window.addEventListener('appinstalled',complete)
  return ()=>{
   window.removeEventListener('beforeinstallprompt',ready)
   window.removeEventListener('appinstalled',complete)
  }
 },[])
 async function request(){
  if(requesting||installed)return
  const nav=navigator as AppNavigator
  setRequesting(true)
  setManual(false)
  try{
   if(native&&nav.install){
    await nav.install()
    if(window.studioInstalled||nav.standalone||window.matchMedia('(display-mode: standalone)').matches)setInstalled(true)
    else setManual(true)
   }else if(offer){
    delete window.studioOffer
    setOffer(null)
    await offer.prompt()
   }
  }catch(e){
   if((e as Error)?.name!=='AbortError'){
    setNative(false)
    setManual(true)
   }
  }finally{setRequesting(false)}
 }
 if(!visible)return null
 return <section className="installGuide">
  <div className="installTitle">
   <img src="/apple-touch-icon.png" width={48} height={48} alt=""/>
   <h3>{installed?'Studio 22 is installed':'Add Studio 22 to your phone'}</h3>
  </div>
  {installed?<p>Open Studio 22 to return to this gallery. You’ll need an internet connection to start the studio.</p>:<>
   {(native||offer)&&<button className="primary" disabled={requesting} onClick={request}><Download size={19}/>Install Studio 22</button>}
   {manual&&<p role="status">Use your browser menu to finish installing.</p>}
   <p><strong>Android</strong> · In Chrome, open ⋮ → Add to Home screen → Install. Some phones show Install app directly.</p>
   <p>Open the new icon before you save photos. The browser and the app can have separate galleries. Keep your private access code handy in case the app asks for it.</p>
  </>}
 </section>
}
