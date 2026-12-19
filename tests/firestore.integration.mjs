import fs from 'node:fs'
import {initializeTestEnvironment, assertSucceeds, assertFails} from '@firebase/rules-unit-testing'
import {doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp} from 'firebase/firestore'
const projectId='demo-nosso-filho'
const env=await initializeTestEnvironment({projectId,firestore:{rules:fs.readFileSync('firestore.rules','utf8')}})
const dbFor=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'}}).firestore()
const mother=dbFor('mother-test'),father=dbFor('father-test'),outsider=dbFor('outsider-test')
const event=(uid,role,action,from,to)=>({uid,role,action,from,to,at:Timestamp.now()})
const data=(uid,role)=>({name:'Francisco',meaning:'',origin:'',notes:'',status:'pending',createdBy:uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),history:[event(uid,role,'created','new','pending')]})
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
  await assertSucceeds(setDoc(m,data('mother-test','mother')))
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
  await assertFails(deleteDoc(f))
  history=(await getDoc(m)).data().history
  await assertSucceeds(updateDoc(m,{status:'pending',updatedAt:serverTimestamp(),history:[...history,event('mother-test','mother','reopen','approved','pending')]}))
  await assertSucceeds(deleteDoc(f))
  console.log('Testes de integração das regras do Firestore passaram.')
} finally { await env.cleanup() }
