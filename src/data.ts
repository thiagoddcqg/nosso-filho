import { collection, doc, onSnapshot, getDocsFromCache, runTransaction, serverTimestamp, Timestamp, type DocumentData } from 'firebase/firestore'
import { db } from './firebase'
import {createNamesGroup} from './firestoreWrites'
import {confirmedSnapshotMode} from './confirmedSnapshots'
import { canDelete, nextStatus, validate, nameKey, fieldAdditions, type Action, type Event, type NameFields, type NameRecord, type NameUpdate, type Role } from './domain'
const database = () => {
  if (!db) throw new Error('Banco de dados não configurado.')
  return db
}
const time = (v: unknown): number => v instanceof Timestamp ? v.toMillis() : 0
export const revisionOf=(v:unknown)=>v instanceof Timestamp?v.seconds+':'+v.nanoseconds:''
function decode(id: string, data: DocumentData): NameRecord {
  return { id, nameKey:data.nameKey, name:data.name, meaning:data.meaning, origin:data.origin, notes:data.notes,
    status:data.status, createdBy:data.createdBy, createdAt:time(data.createdAt), updatedAt:time(data.updatedAt), revision:revisionOf(data.updatedAt),
    history: (data.history || []).map((e: Omit<Event,'at'|'performedAt'> & {at: Timestamp;performedAt?:Timestamp}) => ({...e,at:time(e.at),performedAt:e.performedAt?time(e.performedAt):undefined})) }
}
export async function cachedNames(){const snap=await getDocsFromCache(collection(database(),'names'));return snap.docs.filter(d=>!d.metadata.hasPendingWrites).map(d=>decode(d.id,d.data()))}
export function watchNames(onData:(changes:NameUpdate[],replace:boolean)=>void,onError:(error:Error)=>void,onOffline:()=>void){
  const mode=confirmedSnapshotMode()
  return onSnapshot(collection(database(),'names'),{includeMetadataChanges:true},snapshot=>{
    const state=mode(snapshot.metadata)
    if(state==='wait'){
      if(snapshot.metadata.fromCache)onOffline()
      return
    }
    if(state==='replace'){
      onData(snapshot.docs.map(d=>({id:d.id,record:decode(d.id,d.data())})),true)
    }else{
      onData(snapshot.docChanges().map(change=>({
        id:change.doc.id,record:change.type==='removed'?null:decode(change.doc.id,change.doc.data())
      })),false)
    }
  },onError)
}
export class DuplicateNameError extends Error {
  constructor() { super('Esse nome já está cadastrado.'); this.name = 'DuplicateNameError' }
}
const legacy = () => new Error('Há nomes de uma versão antiga. É necessário migrar o banco antes de alterar os dados.')
export async function importNamesGroup(fields:NameFields[],uid:string,role:Role){
  return createNamesGroup(database(),fields.map(row=>{
    const data=validate(row)
    return {fields:data,key:nameKey(data.name),fieldsAdded:fieldAdditions({},data)}
  }),uid,role)
}
export async function createName(fields:NameFields,uid:string,role:Role){
  const result=await importNamesGroup([fields],uid,role)
  if(result.duplicates)throw new DuplicateNameError()
}
export async function mutateName(id: string, expectedStatus: NameRecord['status'], expectedUpdatedAt: number, action: Exclude<Action,'created'>, uid: string, role: Role, fields?: NameFields) {
  const d = database(), ref = doc(d,'names',id)
  await runTransaction(d, async tx=>{
    const snap = await tx.get(ref)
    if (!snap.exists()) throw new Error('Este nome não existe mais.')
    const data = snap.data()
    if (!data.nameKey) throw legacy()
    if (data.status !== expectedStatus || time(data.updatedAt) !== expectedUpdatedAt) throw new Error('Este nome mudou em outro dispositivo. Confira a avaliação atual e tente novamente.')
    const status = nextStatus(role,data.status,action)
    const changed = action === 'edited' && fields ? validate(fields) : undefined
    const key = changed ? nameKey(changed.name) : data.nameKey
    if (key !== data.nameKey) {
      const lock = doc(d,'nameKeys',key)
      if ((await tx.get(lock)).exists()) throw new DuplicateNameError()
      tx.set(lock,{nameId:id})
      tx.delete(doc(d,'nameKeys',data.nameKey))
    }
    tx.update(ref, { ...(changed ? {...changed,nameKey:key} : {}), status, updatedAt:serverTimestamp(),
      history:[...data.history,{ action, role, uid, from:data.status, to:status, at:Timestamp.now(), ...(changed?{fieldsAdded:fieldAdditions(data as NameFields,changed)}:{}) }] })
  })
}
export async function deleteName(id: string, expectedStatus: NameRecord['status'], expectedUpdatedAt: number) {
  const d = database(), ref = doc(d,'names',id)
  await runTransaction(d,async tx=>{
    const snap = await tx.get(ref)
    if (!snap.exists()) return
    const data = snap.data()
    if (!data.nameKey) throw legacy()
    if (data.status !== expectedStatus || time(data.updatedAt) !== expectedUpdatedAt || !canDelete(data.status)) throw new Error('Este nome mudou em outro dispositivo. Confira a situação atual.')
    tx.delete(ref)
    tx.delete(doc(d,'nameKeys',data.nameKey))
  })
}

// Controle compartilhado da ingestão do ranking masculino de 2022.
import {emptyIbgeIngestion,ibgeBatchSize,type IbgeIngestion,type IbgeBatchSummary} from './ibgeNames'
function decodeIngestion(data:DocumentData|undefined):IbgeIngestion{
  if(!data)return emptyIbgeIngestion()
  return {nextOffset:data.nextOffset,finished:data.finished,history:data.history.map((entry:Omit<IbgeBatchSummary,'at'>&{at:Timestamp})=>({...entry,at:time(entry.at)}))}
}
export function watchIbgeIngestion(onData:(record:IbgeIngestion)=>void,onError:(error:Error)=>void){
  return onSnapshot(doc(database(),'ingestions','ibge2022'),{includeMetadataChanges:true},snapshot=>{
    if(!snapshot.metadata.fromCache&&!snapshot.metadata.hasPendingWrites)onData(decodeIngestion(snapshot.data()))
  },onError)
}
/** O cursor avança apenas após todas as inclusões/duplicatas/invalidos do lote serem resolvidos. */
export async function completeIbgeBatch(batch:Omit<IbgeBatchSummary,'at'|'uid'|'role'>,uid:string,role:Role){
  if(batch.received!==batch.end-batch.start||batch.received>ibgeBatchSize||batch.created+batch.duplicates+batch.invalid!==batch.received||(!batch.finished&&batch.received!==ibgeBatchSize))
    throw new Error('O lote não foi integralmente processado.')
  const d=database(),ref=doc(d,'ingestions','ibge2022')
  return runTransaction(d,async tx=>{
    const current=(await tx.get(ref)).data()
    const offset=current?.nextOffset??0
    if(current?.finished||offset>batch.start)return false
    if(offset!==batch.start)throw new Error('O controle de ingestão mudou. Consulte o próximo lote.')
    tx.set(ref,{nextOffset:batch.end,finished:batch.finished,history:[...(current?.history??[]),{...batch,uid,role,at:Timestamp.now()}],updatedBy:uid,updatedAt:serverTimestamp()})
    return true
  })
}
