import {nextStatus,type NameRecord,type Role,type Status} from './domain.ts'
import type {SyncCheckpoint} from './syncCursor.ts'
export type ReviewAction='approve'|'reject'|'defer'|'reopen'
export type Review={id:string;nameId:string;name:string;uid:string;role:Role;action:ReviewAction;from:Status;to:Status;revision:string;performedAt:number;state:'pending'|'conflict'|'committed';reason?:string;attempted?:boolean;lease?:number;owner?:string}
export type OfflineBase={role:Role;names:NameRecord[];savedAt:number;checkpoint?:SyncCheckpoint}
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
  return !!e&&((e as {status?:number}).status===429||/rate limit|too many requests/i.test(String(e)))
}
export function permissionError(e:unknown){return !!e&&(/42501|PGRST301|PGRST302|permission-denied|unauthenticated/.test(String((e as {code?:string}).code??''))||(e as {status?:number}).status===401||(e as {status?:number}).status===403)}
// Supabase não tem a janela diária de leituras do Firestore; aguarda em caso de limitação temporária.
export function nextQuotaRetry(now=Date.now()){return now+5*60000}
const open=()=>new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open('nosso-filho-offline-v1',1)
  r.onupgradeneeded=()=>{r.result.createObjectStore('base');r.result.createObjectStore('queue')}
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
})
export async function transact<T>(store:'base'|'queue',scope:string,mode:IDBTransactionMode,transform:(value:any)=>{result:T;write?:unknown;remove?:boolean}):Promise<T>{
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

export function legacyReviews(old:Review[],current:Review[],identity:string,role:Role):Review[]{
  const result=[...current],ids=new Set(current.map(r=>r.id)),names=new Set(current.map(r=>r.nameId))
  for(const r of old){
    if(r.uid!==identity||r.role!==role||ids.has(r.id))continue
    // Conflitos de duplicidade não podem ser silenciosamente sobrescritos.
    const conflict=names.has(r.nameId)
    result.push({...r,owner:undefined,lease:undefined,state:conflict?'conflict':r.state==='committed'?'pending':r.state,reason:conflict?'Existe outra avaliação local para este nome. Confira as duas decisões.':r.reason})
    ids.add(r.id);names.add(r.nameId)
  }
  return result
}
export async function migrateLegacyReviews(scope:string,oldScope:string,identity:string,role:Role):Promise<number>{
  const database=await open()
  return new Promise((resolve,reject)=>{
    const tx=database.transaction('queue','readwrite'),store=tx.objectStore('queue')
    const marker=store.get('migration:'+scope+':'+oldScope),original=store.get(oldScope),current=store.get(scope)
    let count=0
    current.onsuccess=()=>{
      if(marker.result)return
      const previous:Review[]=current.result??[]
      const result=legacyReviews(original.result??[],previous,identity,role)
      count=result.length-previous.length
      if(count)store.put(result,scope)
      store.put(true,'migration:'+scope+':'+oldScope)
    }
    tx.oncomplete=()=>{database.close();resolve(count)}
    tx.onabort=tx.onerror=()=>{database.close();reject(tx.error??new Error('Não foi possível recuperar avaliações da versão anterior.'))}
  })
}

export function validateReviewBackup(payload:unknown,identity:string,role:Role):Review[]{
  if(!payload||typeof payload!=='object')throw new Error('Arquivo de backup inválido.')
  const v=payload as {version?:number;identity?:string;role?:Role;reviews?:Review[]}
  if(v.version!==1||v.identity!==identity||v.role!==role||!Array.isArray(v.reviews)||v.reviews.length>10000)throw new Error('Backup incompatível com este perfil ou arquivo inválido.')
  for(const r of v.reviews){
    if(!r||r.uid!==identity||r.role!==role||typeof r.id!=='string'||!/^[0-9a-fA-F-]{36}$/.test(r.id)||typeof r.nameId!=='string'||!r.nameId||typeof r.name!=='string'||typeof r.revision!=='string'||!/^([0-9]+:[0-9]+|s:[0-9]+)$/.test(r.revision)||!Number.isSafeInteger(r.performedAt)||r.performedAt<0||!['pending','committed','conflict'].includes(r.state)||!['approve','reject','reopen','defer'].includes(r.action)||nextStatus(role,r.from,r.action)!==r.to)throw new Error('Há uma avaliação inválida no backup.')
  }
  return v.reviews
}
export async function restoreReviewBackup(scope:string,payload:unknown,identity:string,role:Role){
  const reviews=validateReviewBackup(payload,identity,role)
  return updateQueue(scope,q=>{const queue=legacyReviews(reviews,q,identity,role);return {queue,result:queue}})
}
