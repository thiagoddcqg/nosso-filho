import {rpc} from './supabase'
import {readDelta,validCheckpoint,type DeltaPage,type SyncCheckpoint} from './syncCursor'
import {validate,type Action,type NameFields,type NameRecord,type NameUpdate,type Role} from './domain'
import type {Review} from './offline'
import type {IbgeIngestion,IbgeBatchSummary} from './ibgeNames'
export const importWriteGroupSize=100
export type WriteResult={created:number;duplicates:number}
type Outcome={state:'committed'|'conflict';reason?:string}
const listeners=new Set<()=>void>()
function notify(){for(const f of listeners)f()}
export const requestSync=notify
// Busca incremental apenas com a aba visível, na reconexão ou após uma gravação.
// A primeira carga é integral, paginada; depois são consultados só os registros alterados.
export function watchNames(checkpoint:SyncCheckpoint|undefined,forceFull:boolean,onData:(changes:NameUpdate[],replace:boolean,checkpoint:SyncCheckpoint)=>void,onError:(err:Error)=>void,onOffline:()=>void){
  let active=true,running=false,pending=false,timer:ReturnType<typeof setTimeout>|undefined
  let first=forceFull||!validCheckpoint(checkpoint),cursor=first?0:checkpoint!.cursor,fullAt=first?0:checkpoint!.fullAt
  const schedule=()=>{clearTimeout(timer);if(active)timer=setTimeout(wake,15000)}
  async function wake(){
    if(!active)return
    if(running){pending=true;return}
    clearTimeout(timer)
    if(!navigator.onLine){onOffline();schedule();return}
    if(document.visibilityState!=='visible'){schedule();return}
    running=true
    try{
      const delta=await readDelta(cursor,c=>rpc<DeltaPage>('nf_delta',{p_after:c,p_limit:250}),()=>active)
      if(!active)return
      cursor=delta.cursor
      const now=Date.now();if(first)fullAt=now
      onData(delta.changes,first,{version:2,cursor,fullAt,lastSyncAt:now});first=false
    }catch(e){if(active)onError(e instanceof Error?e:new Error(String(e)))}
    finally{running=false;if(active){if(pending){pending=false;void wake()}else schedule()}}
  }
  const wakeListener=()=>void wake()
  const offline=()=>onOffline()
  listeners.add(wakeListener)
  window.addEventListener('online',wakeListener);window.addEventListener('offline',offline);document.addEventListener('visibilitychange',wakeListener)
  void wake()
  return()=>{active=false;clearTimeout(timer);listeners.delete(wakeListener);window.removeEventListener('online',wakeListener);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',wakeListener)}
}
export async function importNamesGroup(fields:NameFields[],_uid:string,_role:Role):Promise<WriteResult>{
  const r=await rpc<WriteResult>('nf_import',{p_rows:fields.map(validate)});notify();return r
}
export async function createName(fields:NameFields,uid:string,role:Role){
  const r=await importNamesGroup([fields],uid,role);if(r.duplicates)throw new Error('Esse nome já está cadastrado.')
}
export async function mutateName(id:string,status:NameRecord['status'],revision:string|undefined,action:Exclude<Action,'created'>,_uid:string,_role:Role,fields?:NameFields){
  if(!revision)throw new Error('Aguarde a sincronização.')
  const r=await rpc<Outcome>('nf_mutate',{p_id:id,p_from:status,p_revision:revision,p_action:action,p_fields:fields?validate(fields):null})
  if(r.state!=='committed')throw new Error(r.reason||'Conflito de atualização.')
  notify()
}
export async function deleteName(id:string,status:NameRecord['status'],revision:string|undefined){
  if(!revision)throw new Error('Aguarde a sincronização.')
  const r=await rpc<Outcome>('nf_delete',{p_id:id,p_from:status,p_revision:revision})
  if(r.state!=='committed')throw new Error(r.reason||'Conflito de atualização.')
  notify()
}
export async function syncReview(entry:Review,uid:string,role:Role):Promise<Outcome>{
  if(entry.uid!==uid||entry.role!==role)return {state:'conflict',reason:'O perfil autorizado mudou.'}
  const r=await rpc<Outcome>('nf_mutate',{p_id:entry.nameId,p_from:entry.from,p_revision:entry.revision,p_action:entry.action,p_operation_id:entry.id,p_performed_at:entry.performedAt,p_to:entry.to})
  if(r.state==='committed')notify()
  return r
}
export function watchIbgeIngestion(onData:(record:IbgeIngestion)=>void,onError:(err:Error)=>void){
  let active=true,running=false
  async function fetchRecord(){if(running||!active||!navigator.onLine||document.visibilityState!=='visible')return;running=true;try{const r=await rpc<IbgeIngestion>('nf_ingestion_get');if(active)onData(r)}catch(e){if(active)onError(e as Error)}finally{running=false}}
  const kick=()=>void fetchRecord()
  const timer=setInterval(kick,15000);listeners.add(kick);void fetchRecord()
  return()=>{active=false;clearInterval(timer);listeners.delete(kick)}
}
export async function completeIbgeBatch(batch:Omit<IbgeBatchSummary,'at'|'uid'|'role'>,_uid:string,_role:Role){
  const r=await rpc<boolean>('nf_ingestion_complete',{p_batch:batch});notify();return r
}
