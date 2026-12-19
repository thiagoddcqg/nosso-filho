import { collection, doc, runTransaction, serverTimestamp, Timestamp, type Firestore, type Transaction } from 'firebase/firestore'
import type { NameFields, Role, FieldAdditions } from './domain'

// Cada nome ocupa dois documentos. O grupo pequeno respeita os limites de
// acesso das regras e compartilha a verificação do perfil entre as gravações.
export const importWriteGroupSize = 4
export type NameCandidate = {fields:NameFields;key:string;fieldsAdded:FieldAdditions}
export type WriteResult = {created:number;duplicates:number}
const isPermissionDenied = (error:unknown) => typeof error==='object' && error!==null && 'code' in error && error.code==='permission-denied'

/** Inclui nomes atomicamente. No caminho normal não consulta nenhum índice antes de gravar:
 * as regras já exigem que nameKeys não exista e que os dois documentos sejam coerentes.
 * Só diante de uma possível colisão consulta os índices e tenta os nomes ainda livres.
 * Não repete automaticamente um lote que falhou por cota ou falta de conexão.
 */
export async function createNamesGroup(db:Firestore,candidates:NameCandidate[],uid:string,role:Role):Promise<WriteResult>{
  if(candidates.length>importWriteGroupSize)throw new Error('Grupo de inclusão excede o limite.')
  const unique=new Map<string,NameCandidate>()
  for(const item of candidates)if(!unique.has(item.key))unique.set(item.key,item)
  const entries=[...unique.values()].map(item=>({...item,ref:doc(collection(db,'names')),lock:doc(db,'nameKeys',item.key)}))
  const repeated=candidates.length-entries.length
  if(!entries.length)return {created:0,duplicates:repeated}
  const write=(tx:Transaction,available:typeof entries)=>{
    for(const {fields,key,ref,lock,fieldsAdded} of available){
      tx.set(ref,{...fields,nameKey:key,status:'pending',createdBy:uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),
        history:[{action:'created',role,uid,from:'new',to:'pending',at:Timestamp.now(),fieldsAdded}]})
      tx.set(lock,{nameId:ref.id})
    }
  }
  try{
    // Transação sem leituras: o servidor rejeita todo o grupo se algum índice já existir.
    await runTransaction(db,async tx=>{write(tx,entries)},{maxAttempts:1})
    return {created:entries.length,duplicates:repeated}
  }catch(error){
    if(!isPermissionDenied(error))throw error
    return runTransaction(db,async tx=>{
      const locks=await Promise.all(entries.map(item=>tx.get(item.lock)))
      const available=entries.filter((_,i)=>!locks[i].exists())
      // Sem colisão real, o erro era de autorização/validação: não o mascare.
      if(available.length===entries.length)throw error
      write(tx,available)
      return {created:available.length,duplicates:candidates.length-available.length}
    },{maxAttempts:2})
  }
}
