import {nextStatus,type NameRecord,type Role,type Status} from './domain.ts'
export type ReviewAction='approve'|'reject'|'defer'|'reopen'
export type Review={id:string;nameId:string;name:string;uid:string;role:Role;action:ReviewAction;from:Status;to:Status;revision:string;performedAt:number;state:'pending'|'conflict'|'committed';reason?:string;attempted?:boolean;lease?:number;owner?:string}
export type OfflineBase={role:Role;names:NameRecord[];savedAt:number}
export function makeReview(name:NameRecord,uid:string,role:Role,action:ReviewAction,id=crypto.randomUUID(),now=Date.now()):Review{
  if(!name.revision||!name.nameKey)throw new Error('O nome ainda não possui uma versão confirmada. Aguarde a sincronização.')
  return {id,nameId:name.id,name:name.name,uid,role,action,from:name.status,to:nextStatus(role,name.status,action),revision:name.revision,performedAt:now,state:'pending'}
}
export function hasReview(name:NameRecord|undefined,review:Review){
  return !!name?.history.some(e=>e.operationId===review.id&&e.uid===review.uid&&e.action===review.action&&e.from===review.from&&e.to===review.to)
}
export function overlayReviews(names:NameRecord[],queue:Review[]){
  const byName=new Map(queue.map(q=>[q.nameId,q]))
  return names.map(n=>{
    const r=byName.get(n.id)
    return r&&r.state!=='conflict'&&!hasReview(n,r)&&n.revision===r.revision&&n.status===r.from?{...n,status:r.to}:n
  })
}
export function quotaError(e:unknown){
  return !!e&&(/resource-exhausted|quota exceeded|resource.exhausted/i.test(String((e as {code?:string}).code??'')+' '+String(e)))
}
export function permissionError(e:unknown){return !!e&&/permission-denied|unauthenticated/.test(String((e as {code?:string}).code??''))}
export function nextQuotaRetry(now=Date.now()){
  const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  const p=Object.fromEntries(fmt.formatToParts(now).map(t=>[t.type,t.value]))
  // A cota pode demorar um pouco a renovar. Na janela inicial do dia,
  // tente novamente em 15 min em vez de aguardar outras 24 h.
  if(p.hour==='00'||p.hour==='01')return now+15*60000
  const tomorrow=Date.UTC(+p.year,+p.month-1,+p.day+1)
  for(const hour of [7,8]){
    const candidate=tomorrow+hour*3600000+300000
    const parts=Object.fromEntries(fmt.formatToParts(candidate).map(t=>[t.type,t.value]))
    if(parts.hour==='00'&&parts.minute==='05')return candidate
  }
  return tomorrow+8*3600000+300000
}
const open=()=>new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open('nosso-filho-offline-v1',1)
  r.onupgradeneeded=()=>{r.result.createObjectStore('base');r.result.createObjectStore('queue')}
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
})
async function transact<T>(store:'base'|'queue',scope:string,mode:IDBTransactionMode,transform:(value:any)=>{result:T;write?:unknown;remove?:boolean}):Promise<T>{
  const db=await open()
  return new Promise<T>((resolve,reject)=>{
    const tx=db.transaction(store,mode),s=tx.objectStore(store),req=s.get(scope)
    let result:T,failed:unknown
    req.onsuccess=()=>{try{const t=transform(req.result);result=t.result;if(t.remove)s.delete(scope);else if(t.write!==undefined)s.put(t.write,scope)}catch(e){failed=e;tx.abort()}}
    tx.oncomplete=()=>{db.close();resolve(result)}
    tx.onabort=tx.onerror=()=>{db.close();reject(failed??tx.error??new Error('Armazenamento local indisponível.'))}
  })
}
export const loadBase=(scope:string)=>transact<OfflineBase|undefined>('base',scope,'readonly',v=>({result:v}))
export const saveBase=(scope:string,base:OfflineBase)=>transact('base',scope,'readwrite',()=>({result:undefined,write:base}))
export const clearBase=(scope:string)=>transact('base',scope,'readwrite',()=>({result:undefined,remove:true}))
export const loadQueue=(scope:string)=>transact<Review[]>('queue',scope,'readonly',v=>({result:v??[]}))
function updateQueue<T>(scope:string,fn:(q:Review[])=>{queue:Review[];result:T}){
  return transact<T>('queue',scope,'readwrite',v=>{const t=fn(v??[]);return {result:t.result,write:t.queue}}).then(result=>{
    try{localStorage.setItem('nf-queue-change:'+scope,crypto.randomUUID())}catch{}
    return result
  })
}
export const enqueue=(scope:string,entry:Review)=>updateQueue(scope,q=>{
  if(q.some(r=>r.nameId===entry.nameId))throw new Error('Já existe uma avaliação local para este nome. Consulte a fila.')
  const queue=[...q,entry];return {queue,result:queue}
})
export const claim=(scope:string,owner:string)=>updateQueue(scope,q=>{
  const entry=q.find(r=>r.state==='pending'&&(!r.lease||r.lease<Date.now()))
  const next=entry?{...entry,owner,lease:Date.now()+120000,attempted:true}:undefined
  return {queue:next?q.map(r=>r.id===next.id?next:r):q,result:next}
})
export const settle=(scope:string,id:string,owner:string,state:Review['state'],reason?:string)=>updateQueue(scope,q=>{
  const queue=q.map(r=>r.id===id&&r.owner===owner?{...r,state,reason,lease:undefined,owner:undefined}:r)
  return {queue,result:queue}
})
export const discard=(scope:string,id:string)=>updateQueue(scope,q=>{
  const queue=q.filter(r=>r.id!==id||!(r.state==='conflict'||(r.state==='pending'&&!r.attempted)))
  return {queue,result:queue}
})
export const acknowledge=(scope:string,ids:string[])=>updateQueue(scope,q=>{
  const queue=q.filter(r=>!ids.includes(r.id));return {queue,result:queue}
})
