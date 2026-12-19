import fs from 'node:fs'
import {seedNames} from './fixtures/initialNames.ts'
import {nameKey,isSimpleName} from '../src/domain.ts'
import {initializeTestEnvironment, assertSucceeds, assertFails} from '@firebase/rules-unit-testing'
import {doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp, writeBatch, runTransaction, getDocs, collection} from 'firebase/firestore'
const projectId='demo-nosso-filho'
const env=await initializeTestEnvironment({projectId,firestore:{rules:fs.readFileSync('firestore.rules','utf8')}})
const dbFor=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'}}).firestore()
const mother=dbFor('mother-test'),father=dbFor('father-test'),outsider=dbFor('outsider-test')
const event=(uid,role,action,from,to)=>({uid,role,action,from,to,at:Timestamp.now()})
const data=(uid,role,name='Francisco',nameKey='francisco')=>({name,nameKey,meaning:'',origin:'',notes:'',status:'pending',createdBy:uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),history:[event(uid,role,'created','new','pending')]})
const create=(db,id,uid,role,name='Francisco',key='francisco')=>{
  const b=writeBatch(db)
  b.set(doc(db,'names',id),data(uid,role,name,key))
  b.set(doc(db,'nameKeys',key),{nameId:id})
  return b.commit()
}
const remove=(db,id,key)=>{
  const b=writeBatch(db)
  b.delete(doc(db,'names',id))
  b.delete(doc(db,'nameKeys',key))
  return b.commit()
}
try {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore()
    await setDoc(doc(db,'members','mother-test'),{role:'mother'})
    await setDoc(doc(db,'members','father-test'),{role:'father'})
  })
  const m=doc(mother,'names','n1'), f=doc(father,'names','n1'), o=doc(outsider,'names','n1')
  await assertFails(setDoc(doc(outsider,'members','outsider-test'),{role:'mother'}))
  await assertFails(setDoc(o,data('outsider-test','mother')))
  await assertFails(getDoc(o))
  await assertFails(setDoc(m,data('mother-test','mother')))
  await assertFails(setDoc(doc(mother,'nameKeys','orfao'),{nameId:'nao-existe'}))
  await assertFails(create(mother,'fake','mother-test','mother','Francisco','falso'))
  await assertFails(create(mother,'fake2','mother-test','mother',' João','joao'))
  await assertFails(create(mother,'compound1','mother-test','mother','João Pedro','joao pedro'))
  await assertFails(create(father,'compound2','father-test','father','João-Pedro','joao-pedro'))
  await assertFails(create(mother,'compound3','mother-test','mother',"D'Artagnan","d'artagnan"))
  await assertSucceeds(create(mother,'n1','mother-test','mother'))
  await assertFails(create(father,'n2','father-test','father','FRANCISCO','francisco'))
  await assertSucceeds(create(mother,'joao','mother-test','mother','JOÃO','joao'))
  await assertFails(create(father,'joao2','father-test','father','Joao','joao'))
  const concurrent=await Promise.allSettled([
    create(mother,'c1','mother-test','mother','André','andre'),
    create(father,'c2','father-test','father','ANDRE','andre')
  ])
  if(concurrent.filter(r=>r.status==='fulfilled').length!==1) throw new Error('Unicidade concorrente violada.')
  await assertFails(deleteDoc(doc(mother,'nameKeys','joao')))
  await assertFails(deleteDoc(doc(mother,'names','joao')))
  const j=doc(mother,'names','joao'), jh=(await getDoc(j)).data().history
  await assertFails(updateDoc(j,{name:'Gabriel',nameKey:'gabriel',updatedAt:serverTimestamp(),history:[...jh,event('mother-test','mother','edited','pending','pending')]}))
  const rename=(name,key)=>{
    const b=writeBatch(mother)
    b.update(j,{name,nameKey:key,updatedAt:serverTimestamp(),history:[...jh,event('mother-test','mother','edited','pending','pending')]})
    b.set(doc(mother,'nameKeys',key),{nameId:'joao'})
    b.delete(doc(mother,'nameKeys','joao'))
    return b.commit()
  }
  await assertFails(rename('Francisco','francisco'))
  await assertFails(rename('João Pedro','joao pedro'))
  await assertSucceeds(rename('Gabriel','gabriel'))
  await assertSucceeds(create(father,'joao3','father-test','father','João','joao'))
  await assertSucceeds(remove(mother,'joao','gabriel'))
  await assertSucceeds(create(father,'gabriel2','father-test','father','Gabriel','gabriel'))
  await assertSucceeds(getDoc(f))
  await assertFails(getDoc(doc(father,'members','mother-test')))
  let history=(await getDoc(f)).data().history
  await assertFails(updateDoc(f,{status:'approved',updatedAt:serverTimestamp(),history:[...history,event('father-test','father','approve','pending','approved')]}))
  await assertFails(updateDoc(f,{status:'mother_approved',updatedAt:serverTimestamp(),history:[...history,event('father-test','mother','approve','pending','mother_approved')]}))
  await assertSucceeds(updateDoc(m,{status:'mother_approved',updatedAt:serverTimestamp(),history:[...history,event('mother-test','mother','approve','pending','mother_approved')]}))
  history=(await getDoc(f)).data().history
  await assertFails(updateDoc(f,{status:'approved',name:'Outro',updatedAt:serverTimestamp(),history:[...history,event('father-test','father','approve','mother_approved','approved')]}))
  await assertFails(updateDoc(m,{status:'approved',updatedAt:serverTimestamp(),history:[...history,event('mother-test','mother','approve','mother_approved','approved')]}))
  await assertSucceeds(updateDoc(f,{status:'approved',updatedAt:serverTimestamp(),history:[...history,event('father-test','father','approve','mother_approved','approved')]}))
  await assertFails(remove(father,'n1','francisco'))
  history=(await getDoc(m)).data().history
  await assertSucceeds(updateDoc(m,{status:'pending',updatedAt:serverTimestamp(),history:[...history,event('mother-test','mother','reopen','approved','pending')]}))
  await assertFails(deleteDoc(f))
  await assertSucceeds(remove(father,'n1','francisco'))
  await assertSucceeds(create(father,'n3','father-test','father','Francisco','francisco'))
  // Carga real no emulador: apenas os 425 nomes simples da fixture histórica.
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore()
    await setDoc(doc(db,'members','mother-test'),{role:'mother'})
    await setDoc(doc(db,'members','father-test'),{role:'father'})
  })
  const transactionalCreate=(db,id,uid,role,name)=>{
    const key=nameKey(name),lock=doc(db,'nameKeys',key)
    return runTransaction(db,async tx=>{
      if((await tx.get(lock)).exists())return false
      tx.set(doc(db,'names',id),data(uid,role,name,key))
      tx.set(lock,{nameId:id})
      return true
    })
  }
  const simpleNames=seedNames.filter(isSimpleName)
  for(let i=0;i<simpleNames.length;i+=6){
    const results=await Promise.all(simpleNames.slice(i,i+6).map((n,j)=>transactionalCreate(mother,'seed-'+(i+j),'mother-test','mother',n)))
    if(results.some(v=>!v))throw new Error('Sugestão repetida durante a carga.')
  }
  const result=await getDocs(collection(father,'names'))
  if(result.size!==425 || result.docs.some(d=>d.data().status!=='pending'))throw new Error('Carga incompleta.')
  if(await transactionalCreate(father,'repeat','father-test','father','JOAO'))throw new Error('Carga aceitou João duplicado.')
  console.log('Testes de integração das regras do Firestore passaram, incluindo carga de 425 nomes simples.')
} finally { await env.cleanup() }
