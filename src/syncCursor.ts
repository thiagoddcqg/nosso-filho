import type {NameUpdate} from './domain'
export type SyncCheckpoint={version:2;cursor:number;fullAt:number;lastSyncAt:number}
export type DeltaPage={changes:(NameUpdate&{seq:number})[];cursor:number;more:boolean}
export const validCheckpoint=(v:SyncCheckpoint|undefined)=>v?.version===2&&Number.isSafeInteger(v.cursor)&&v.cursor>=0&&Number.isFinite(v.lastSyncAt)&&Number.isFinite(v.fullAt)
export async function readDelta(start:number,fetchPage:(cursor:number)=>Promise<DeltaPage>,active:()=>boolean=()=>true){
  let cursor=start
  const changes=new Map<string,NameUpdate>()
  for(let page=0;page<1000;page++){
    if(!active())throw new Error('Sincronização cancelada.')
    const data=await fetchPage(cursor)
    if(!data||!Array.isArray(data.changes)||!Number.isSafeInteger(data.cursor)||data.cursor<cursor||typeof data.more!=='boolean')throw new Error('Resposta incremental inválida.')
    let last=cursor
    for(const change of data.changes){
      if(!Number.isSafeInteger(change.seq)||change.seq<=last||typeof change.id!=='string'||!change.id||(change.record!==null&&change.record?.id!==change.id))throw new Error('Registro incremental inválido.')
      last=change.seq;changes.set(change.id,{id:change.id,record:change.record})
    }
    if(last!==data.cursor||(data.more&&last===cursor))throw new Error('Cursor incremental inválido.')
    cursor=last
    if(!data.more)return {changes:[...changes.values()],cursor}
  }
  throw new Error('Limite de páginas da sincronização. Tente novamente.')
}
