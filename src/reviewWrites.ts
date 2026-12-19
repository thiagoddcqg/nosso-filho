import {doc,runTransaction,serverTimestamp,Timestamp,type Firestore} from 'firebase/firestore'
import {nextStatus} from './domain.ts'
import type {Review} from './offline.ts'
export async function syncReview(db:Firestore,entry:Review,uid:string,role:Review['role']):Promise<{state:'committed'|'conflict';reason?:string}>{
  if(entry.uid!==uid||entry.role!==role)return {state:'conflict',reason:'O perfil autorizado mudou.'}
  return runTransaction(db,async tx=>{
    const ref=doc(db,'names',entry.nameId),snap=await tx.get(ref)
    if(!snap.exists())return {state:'conflict',reason:'O nome foi excluído em outro dispositivo.'}
    const data=snap.data()
    const previous=data.history.find((e:any)=>e.operationId===entry.id)
    if(previous)return previous.uid===uid&&previous.role===role&&previous.from===entry.from&&previous.to===entry.to&&previous.action===entry.action?{state:'committed'}:{state:'conflict',reason:'Identificador de operação já utilizado.'}
    const revision=data.updatedAt instanceof Timestamp?data.updatedAt.seconds+':'+data.updatedAt.nanoseconds:''
    if(!data.nameKey||revision!==entry.revision||data.status!==entry.from)return {state:'conflict',reason:'O nome mudou em outro dispositivo. Confira a avaliação atual.'}
    let status
    try{status=nextStatus(role,data.status,entry.action)}catch{return {state:'conflict',reason:'A ação não é permitida na etapa atual.'}}
    if(status!==entry.to)return {state:'conflict',reason:'A decisão não corresponde à etapa atual.'}
    const now=Timestamp.now()
    tx.update(ref,{status,updatedAt:serverTimestamp(),history:[...data.history,{action:entry.action,role,uid,from:entry.from,to:status,at:now,operationId:entry.id,performedAt:Timestamp.fromMillis(entry.performedAt)}]})
    return {state:'committed'}
  },{maxAttempts:2})
}
