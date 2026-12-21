import {brasiliaDate,loveStart} from './dailyLove'
import {transact} from './offline'

// Compartilha o IndexedDB existente, sem migração nem alteração da fila de nomes.
export type LoveChange={id:string;date:string;favorite:boolean;favoritedOn?:string}
type Lease={entry:LoveChange;owner:string;until:number}
export type LoveLocal={version:number;serverRevision:number;confirmed:string[]|null;pending:LoveChange[];lease?:Lease}
export const emptyLoveLocal=():LoveLocal=>({version:0,serverRevision:0,confirmed:null,pending:[]})
export const loveQueueKey=(scope:string)=>'love-favorites:'+scope
export const loveQueueEvent=(scope:string)=>'nf-love-queue-change:'+scope
export const loadLoveLocal=(scope:string)=>transact<LoveLocal>('queue',loveQueueKey(scope),'readonly',v=>({result:v??emptyLoveLocal()}))

function changeLocal<T>(scope:string,change:(state:LoveLocal)=>{state:LoveLocal;result:(saved:LoveLocal)=>T}){
  return transact<T>('queue',loveQueueKey(scope),'readwrite',v=>{
    const current:LoveLocal=v??emptyLoveLocal()
    const {state,result}=change(current)
    const saved=state===current?current:{...state,version:current.version+1}
    return {result:result(saved),write:saved===current?undefined:saved}
  }).then(result=>{
    // Notifica outras abas; o IndexedDB é a fonte confiável.
    try{localStorage.setItem(loveQueueEvent(scope),crypto.randomUUID())}catch{}
    return result
  })
}

export function isReleasedLoveDate(date:string,today=brasiliaDate(new Date())){
  return /^\d{4}-\d{2}-\d{2}$/.test(date)&&date>=loveStart&&date<=today&&
    Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date
}

export function overlayLoveFavorites(confirmed:readonly string[]|null,queue:readonly LoveChange[]){
  if(confirmed===null)return null
  const selected=new Set(confirmed)
  for(const entry of queue)entry.favorite?selected.add(entry.date):selected.delete(entry.date)
  return [...selected].sort()
}

// Semeia somente a primeira cópia. Uma confirmação antiga não substitui a nova.
export const seedLoveLocal=(scope:string,dates:string[])=>changeLocal(scope,s=>({
  state:s.confirmed===null?{...s,confirmed:dates}:s,result:s=>s
}))

// O perfil periódico atualiza a base sem descartar as escolhas pendentes.
// Se outra aba confirmou uma operação após o início da consulta, ignora o snapshot antigo.
export const updateLoveConfirmed=(scope:string,dates:string[],expectedRevision:number)=>changeLocal(scope,s=>({
  state:s.serverRevision===expectedRevision&&!s.lease?{...s,confirmed:dates,serverRevision:s.serverRevision+1}:s,result:s=>s
}))

export function enqueueLove(scope:string,date:string,favorite:boolean,id:string=crypto.randomUUID(),today=brasiliaDate(new Date())){
  if(!isReleasedLoveDate(date,today))throw new Error('Mensagem ainda não disponibilizada.')
  return changeLocal(scope,s=>{
    if(s.confirmed===null)throw new Error('Prepare as favoritas com internet antes de usar o modo offline.')
    // Preserva apenas a intenção mais recente por mensagem, inclusive durante um envio.
    const pending=[...s.pending.filter(e=>e.date!==date),{id,date,favorite,favoritedOn:today}]
    return {state:{...s,pending},result:s=>s}
  })
}

export const claimLove=(scope:string,owner:string,now=Date.now())=>changeLocal(scope,s=>{
  if(s.lease&&s.lease.until>now)return {state:s,result:()=>undefined}
  const entry=s.pending[0]
  if(!entry)return {state:s.lease?{...s,lease:undefined}:s,result:()=>undefined}
  return {state:{...s,lease:{entry,owner,until:now+120000}},result:()=>entry}
})

// Confirma a base e remove apenas a intenção enviada, na mesma transação.
// Se a mãe mudou de ideia durante a requisição, a nova intenção fica na fila.
export const confirmLove=(scope:string,owner:string,id:string,dates:string[])=>changeLocal(scope,s=>{
  if(s.lease?.owner!==owner||s.lease.entry.id!==id)return {state:s,result:s=>s}
  return {state:{...s,confirmed:dates,serverRevision:s.serverRevision+1,pending:s.pending.filter(e=>e.id!==id),lease:undefined},result:s=>s}
})
export const releaseLove=(scope:string,owner:string,id:string)=>changeLocal(scope,s=>({
  state:s.lease?.owner===owner&&s.lease.entry.id===id?{...s,lease:undefined}:s,result:s=>s
}))
export const clearLoveLocal=(scope:string)=>transact<void>('queue',loveQueueKey(scope),'readwrite',v=>{
  if(v?.pending?.length||v?.lease)throw new Error('Existem favoritas aguardando sincronização. Conecte-se antes de limpar o cache.')
  return {result:undefined,remove:true}
})
