import { collection, doc, getDocFromServer, onSnapshot, runTransaction, serverTimestamp, Timestamp, type DocumentData, type DocumentReference } from 'firebase/firestore'
import { db } from './firebase'
import { canDelete, nextStatus, validate, nameKey, type Action, type Event, type NameFields, type NameRecord, type NameUpdate, type Role } from './domain'
const database = () => {
  if (!db) throw new Error('Banco de dados não configurado.')
  return db
}
const time = (v: unknown): number => v instanceof Timestamp ? v.toMillis() : 0
function decode(id: string, data: DocumentData): NameRecord {
  return { id, nameKey:data.nameKey, name:data.name, meaning:data.meaning, origin:data.origin, notes:data.notes,
    status:data.status, createdBy:data.createdBy, createdAt:time(data.createdAt), updatedAt:time(data.updatedAt),
    history: (data.history || []).map((e: Omit<Event,'at'> & {at: Timestamp}) => ({...e,at:time(e.at)})) }
}
export function watchNames(onData: (changes:NameUpdate[])=>void, onError: (error:Error)=>void) {
  return onSnapshot(collection(database(),'names'), snapshot => onData(snapshot.docChanges().map(change=>({
    id:change.doc.id,record:change.type==='removed'?null:decode(change.doc.id,change.doc.data())
  }))), onError)
}
// A gravação já foi concluída; se a leitura pontual falhar, o listener fará a reconciliação.
async function readCommitted(ref: DocumentReference): Promise<NameUpdate|undefined> {
  try {
    const snap=await getDocFromServer(ref)
    return {id:ref.id,record:snap.exists()?decode(snap.id,snap.data()):null}
  } catch { return undefined }
}
export class DuplicateNameError extends Error {
  constructor() { super('Esse nome já está cadastrado.'); this.name = 'DuplicateNameError' }
}
const legacy = () => new Error('Há nomes de uma versão antiga. É necessário migrar o banco antes de alterar os dados.')
export async function createName(fields: NameFields, uid: string, role: Role) {
  const d = database(), ref = doc(collection(d,'names')), data = validate(fields), key = nameKey(data.name)
  const lock = doc(d,'nameKeys',key)
  await runTransaction(d, async tx => {
    if ((await tx.get(lock)).exists()) throw new DuplicateNameError()
    tx.set(ref, { ...data, nameKey:key, status:'pending', createdBy:uid, createdAt:serverTimestamp(), updatedAt:serverTimestamp(),
      history:[{ action:'created', role, uid, from:'new', to:'pending', at:Timestamp.now() }] })
    tx.set(lock,{nameId:ref.id})
  })
  return readCommitted(ref)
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
      history:[...data.history,{ action, role, uid, from:data.status, to:status, at:Timestamp.now() }] })
  })
  return readCommitted(ref)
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
