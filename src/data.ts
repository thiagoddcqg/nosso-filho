import { collection, doc, onSnapshot, runTransaction, serverTimestamp, Timestamp, type DocumentData } from 'firebase/firestore'
import { db } from './firebase'
import { canDelete, nextStatus, validate, type Action, type Event, type NameFields, type NameRecord, type Role } from './domain'
const database = () => {
  if (!db) throw new Error('Banco de dados não configurado.')
  return db
}
const time = (v: unknown): number => v instanceof Timestamp ? v.toMillis() : 0
function decode(id: string, data: DocumentData): NameRecord {
  return { id, name:data.name, meaning:data.meaning, origin:data.origin, notes:data.notes,
    status:data.status, createdBy:data.createdBy, createdAt:time(data.createdAt), updatedAt:time(data.updatedAt),
    history: (data.history || []).map((e: Omit<Event,'at'> & {at: Timestamp}) => ({...e,at:time(e.at)})) }
}
export function watchNames(onData: (names:NameRecord[])=>void, onError: (error:Error)=>void) {
  return onSnapshot(collection(database(),'names'), snapshot => onData(snapshot.docs.map(d=>decode(d.id,d.data()))), onError)
}
export async function createName(fields: NameFields, uid: string, role: Role) {
  const d = database(), ref = doc(collection(d,'names'))
  await runTransaction(d, async tx => {
    tx.set(ref, { ...validate(fields), status:'pending', createdBy:uid, createdAt:serverTimestamp(), updatedAt:serverTimestamp(),
      history:[{ action:'created', role, uid, from:'new', to:'pending', at:Timestamp.now() }] })
  })
}
export async function mutateName(id: string, expectedStatus: NameRecord['status'], expectedUpdatedAt: number, action: Exclude<Action,'created'>, uid: string, role: Role, fields?: NameFields) {
  const d = database(), ref = doc(d,'names',id)
  await runTransaction(d, async tx=>{
    const snap = await tx.get(ref)
    if (!snap.exists()) throw new Error('Este nome não existe mais.')
    const data = snap.data()
    if (data.status !== expectedStatus || time(data.updatedAt) !== expectedUpdatedAt) throw new Error('Este nome mudou em outro dispositivo. Confira a avaliação atual e tente novamente.')
    const status = nextStatus(role,data.status,action)
    tx.update(ref, { ...(action === 'edited' && fields ? validate(fields) : {}), status, updatedAt:serverTimestamp(),
      history:[...data.history,{ action, role, uid, from:data.status, to:status, at:Timestamp.now() }] })
  })
}
export async function deleteName(id: string, expectedStatus: NameRecord['status'], expectedUpdatedAt: number) {
  const d = database(), ref = doc(d,'names',id)
  await runTransaction(d,async tx=>{
    const snap = await tx.get(ref)
    if (!snap.exists()) return
    if (snap.data().status !== expectedStatus || time(snap.data().updatedAt) !== expectedUpdatedAt || !canDelete(snap.data().status)) throw new Error('Este nome mudou em outro dispositivo. Confira a situação atual.')
    tx.delete(ref)
  })
}
