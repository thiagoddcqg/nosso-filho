import {useEffect,useState} from 'react'
import {loadLoveLocal,loveQueueEvent,seedLoveLocal,type LoveLocal} from './loveOffline'

// A versão da transação evita que uma leitura atrasada reverta o estado da interface.
export function useLoveLocal(scope:string,allow:boolean,initialDates:string[]|null){
  const [snapshot,setSnapshot]=useState<{scope:string;state:LoveLocal}|null>(null)
  const [failure,setFailure]=useState<{scope:string;message:string}|null>(null)
  const accept=(key:string,state:LoveLocal)=>setSnapshot(previous=>
    previous?.scope===key&&previous.state.version>state.version?previous:{scope:key,state}
  )
  useEffect(()=>{
    if(!scope||!allow)return
    let active=true
    const refresh=async()=>{
      try{
        let state=await loadLoveLocal(scope)
        if(state.confirmed===null&&initialDates!==null)state=await seedLoveLocal(scope,initialDates)
        if(active){accept(scope,state);setFailure(null)}
      }catch(e){if(active)setFailure({scope,message:'Não foi possível acessar as favoritas offline. '+(e instanceof Error?e.message:'')})}
    }
    const event=(e:StorageEvent)=>{if(e.key===loveQueueEvent(scope))void refresh()}
    void refresh()
    window.addEventListener('storage',event)
    return()=>{active=false;window.removeEventListener('storage',event)}
  },[scope,allow,initialDates])
  return {state:scope&&allow&&snapshot?.scope===scope?snapshot.state:null,error:scope&&allow&&failure?.scope===scope?failure.message:'',accept}
}
