import fs from 'node:fs'
import {syncReview} from '../src/reviewWrites.ts'
import {createNamesGroup,importWriteGroupSize} from '../src/firestoreWrites.ts'
import {seedNames} from './fixtures/initialNames.ts'
import {nameKey,isSimpleName,applyNameUpdates,filterNames,paginate,fieldAdditions} from '../src/domain.ts'
import {initializeTestEnvironment, assertSucceeds, assertFails} from '@firebase/rules-unit-testing'
import {doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp, writeBatch, runTransaction, getDocs, collection,onSnapshot,getDocFromServer} from 'firebase/firestore'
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
  // Controle de ingestão compartilhado, sequencial, append-only e exclusivo dos membros.
  const ciM=doc(mother,'ingestions','ibge2022'),ciF=doc(father,'ingestions','ibge2022'),ciO=doc(outsider,'ingestions','ibge2022')
  const batch1={start:0,end:100,received:100,created:30,duplicates:69,invalid:1,finished:false,at:Timestamp.now(),uid:'mother-test',role:'mother'}
  const makeControl=(history,uid,finished=false)=>({nextOffset:history.at(-1).end,history,finished,updatedBy:uid,updatedAt:serverTimestamp()})
  await assertSucceeds(getDoc(ciM))
  await assertFails(getDoc(ciO))
  await assertFails(setDoc(ciO,makeControl([batch1],'outsider-test')))
  await assertFails(setDoc(ciM,makeControl([{...batch1,start:10,end:110}],'mother-test')))
  await assertFails(setDoc(ciM,makeControl([{...batch1,created:31}],'mother-test')))
  const legacyBatch={...batch1,end:1000,received:1000,created:300,duplicates:699}
  await assertFails(setDoc(ciM,makeControl([legacyBatch],'mother-test')))
  await assertFails(setDoc(ciM,makeControl([{...batch1,end:101,received:101,created:31,finished:true}],'mother-test',true)))
  await assertFails(setDoc(ciM,makeControl([{...batch1,end:99,received:99,created:29}],'mother-test')))
  await assertSucceeds(setDoc(ciM,makeControl([batch1],'mother-test')))
  await assertSucceeds(getDoc(ciF))
  await assertFails(deleteDoc(ciM))
  const batch2={start:100,end:200,received:100,created:80,duplicates:20,invalid:0,finished:false,at:Timestamp.now(),uid:'father-test',role:'father'}
  await assertFails(setDoc(ciF,makeControl([batch2],'father-test')))
  await assertFails(setDoc(ciF,makeControl([batch1,{...batch2,start:110,end:210}],'father-test')))
  await assertSucceeds(setDoc(ciF,makeControl([batch1,batch2],'father-test')))
  const lastBatch={start:200,end:202,received:2,created:1,duplicates:1,invalid:0,finished:true,at:Timestamp.now(),uid:'mother-test',role:'mother'}
  await assertSucceeds(setDoc(ciM,makeControl([batch1,batch2,lastBatch],'mother-test',true)))
  await assertFails(setDoc(ciM,makeControl([batch1,batch2,lastBatch,{...lastBatch,start:202,end:204}],'mother-test',true)))
  // Um controle antigo com lote de 1.000 posições continua válido, sem reescrever seu histórico.
  await env.withSecurityRulesDisabled(async context=>{
    await setDoc(doc(context.firestore(),'ingestions','ibge2022'),makeControl([legacyBatch],'mother-test'))
  })
  const nextLegacyBatch={...batch2,start:1000,end:1100}
  await assertSucceeds(setDoc(ciF,makeControl([legacyBatch,nextLegacyBatch],'father-test')))
  const legacyControl=(await getDoc(ciF)).data()
  if(legacyControl.nextOffset!==1100 || legacyControl.history[0].received!==1000 || legacyControl.history.length!==2) throw new Error('Histórico anterior não preservado.')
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
  // A mãe decide sozinha quando o nome fica em análise ou sai dessa etapa.
  await assertSucceeds(create(mother,'analysis','mother-test','mother','Rafael','rafael'))
  const am=doc(mother,'names','analysis'),af=doc(father,'names','analysis')
  const transition=async(dbref,uid,role,action,to,extra={})=>{
    const before=(await getDoc(dbref)).data()
    return updateDoc(dbref,{status:to,updatedAt:serverTimestamp(),history:[...before.history,event(uid,role,action,before.status,to)],...extra})
  }
  await assertFails(transition(af,'father-test','father','defer','in_analysis'))
  await assertFails(transition(af,'father-test','mother','defer','in_analysis'))
  await assertFails(transition(am,'mother-test','mother','defer','in_analysis',{notes:'alteração indevida'}))
  await assertSucceeds(transition(am,'mother-test','mother','defer','in_analysis'))
  await assertSucceeds(getDoc(af))
  await assertFails(transition(af,'father-test','father','approve','approved'))
  await assertFails(transition(af,'father-test','father','reject','rejected_father'))
  await assertFails(transition(af,'father-test','father','reopen','pending'))
  await assertFails(remove(father,'analysis','rafael'))
  await assertFails(remove(mother,'analysis','rafael'))
  await assertFails(transition(am,'mother-test','mother','defer','in_analysis'))
  await assertFails(transition(am,'mother-test','mother','approve','approved'))
  await assertSucceeds(transition(am,'mother-test','mother','reopen','pending'))
  await assertSucceeds(transition(am,'mother-test','mother','defer','in_analysis'))
  await assertSucceeds(transition(am,'mother-test','mother','reject','rejected_mother'))
  await assertSucceeds(transition(am,'mother-test','mother','reopen','pending'))
  await assertSucceeds(transition(am,'mother-test','mother','defer','in_analysis'))
  await assertSucceeds(transition(am,'mother-test','mother','approve','mother_approved'))
  await assertFails(transition(am,'mother-test','mother','defer','in_analysis'))
  await assertSucceeds(transition(af,'father-test','father','approve','approved'))
  const approvedAnalysis=(await getDoc(am)).data()
  if(approvedAnalysis.status!=='approved'||approvedAnalysis.history.length!==9||approvedAnalysis.history.filter(e=>e.action==='defer').length!==3)throw new Error('Histórico da análise incorreto.')
  // Nem a mãe nem o pai podem cadastrar um documento diretamente em análise.
  for(const [db,uid,role] of [[mother,'mother-test','mother'],[father,'father-test','father']]){
    const batch=writeBatch(db)
    const id='bad-'+role,key='leonardo'
    batch.set(doc(db,'names',id),{...data(uid,role,'Leonardo',key),status:'in_analysis',history:[event(uid,role,'created','new','in_analysis')]})
    batch.set(doc(db,'nameKeys',key),{nameId:id})
    await assertFails(batch.commit())
  }
  // Dois dispositivos: a alteração confirmada alimenta os filtros e a paginação.
  await assertSucceeds(create(mother,'synca','mother-test','mother','Abel','abel'))
  await assertSucceeds(create(mother,'syncb','mother-test','mother','Adriano','adriano'))
  let syncRecords=[],lastSnapshotError
  const unsubscribe=onSnapshot(collection(father,'names'), snapshot=>{
    syncRecords=applyNameUpdates(syncRecords,snapshot.docChanges().map(c=>({
      id:c.doc.id,record:c.type==='removed'?null:{id:c.doc.id,...c.doc.data(),createdAt:c.doc.data().createdAt.toMillis(),updatedAt:c.doc.data().updatedAt.toMillis()}
    })))
  },error=>{lastSnapshotError=error})
  async function until(predicate){
    for(let attempt=0;attempt<100;attempt++){
      if(lastSnapshotError)throw lastSnapshotError
      if(predicate())return
      await new Promise(resolve=>setTimeout(resolve,30))
    }
    throw new Error('O listener não atualizou os dados a tempo.')
  }
  try{
    await until(()=>syncRecords.some(n=>n.id==='synca')&&syncRecords.some(n=>n.id==='syncb'))
    const docA=doc(mother,'names','synca'),docB=doc(mother,'names','syncb')
    await assertSucceeds(transition(docA,'mother-test','mother','approve','mother_approved'))
    await assertSucceeds(transition(docB,'mother-test','mother','defer','in_analysis'))
    const saved=await getDocFromServer(docA)
    if(saved.data().status!=='mother_approved')throw new Error('A leitura pontual não confirmou a gravação.')
    await until(()=>syncRecords.some(n=>n.id==='synca'&&n.status==='mother_approved')&&syncRecords.some(n=>n.id==='syncb'&&n.status==='in_analysis'))
    if(filterNames(syncRecords,'','pending','az').some(n=>['synca','syncb'].includes(n.id)))throw new Error('Um nome avaliado permaneceu na lista de pendentes.')
    if(!paginate(filterNames(syncRecords,'Abel','mother_approved','az'),1,20).items.some(n=>n.id==='synca'))throw new Error('O nome aprovado não apareceu na lista do pai.')
    await assertSucceeds(transition(docB,'mother-test','mother','reject','rejected_mother'))
    await assertSucceeds(remove(mother,'syncb','adriano'))
    await until(()=>!syncRecords.some(n=>n.id==='syncb'))
    console.log('Sincronização entre dois perfis validada no emulador.')
  }finally{unsubscribe()}
  // A mesma função da aplicação cria grupos atômicos, preserva duplicatas e registra campos.
  const candidate=(name,meaning='',origin='',notes='')=>{
    const fields={name,meaning,origin,notes}
    return {fields,key:nameKey(name),fieldsAdded:fieldAdditions({},fields)}
  }
  const group=[candidate('Guilherme','Protetor'),candidate('Hugo','','Germânico'),candidate('Isaac'),candidate('Ismael','','','Observação')]
  const saved=await assertSucceeds(createNamesGroup(mother,group,'mother-test','mother'))
  if(saved.created!==4||saved.duplicates!==0)throw new Error('Grupo não criado integralmente.')
  const collision=await assertSucceeds(createNamesGroup(father,[candidate('GUILHERME'),candidate('Ivo'),candidate('HUGO'),candidate('Iuri')],'father-test','father'))
  if(collision.created!==2||collision.duplicates!==2)throw new Error('Colisão no grupo não reconciliada.')
  const concurrentGroups=await Promise.all([
    createNamesGroup(mother,[candidate('Igor'),candidate('Levi')],'mother-test','mother'),
    createNamesGroup(father,[candidate('IGOR'),candidate('Enzo')],'father-test','father')
  ])
  if(concurrentGroups.reduce((n,x)=>n+x.created,0)!==3||concurrentGroups.reduce((n,x)=>n+x.duplicates,0)!==1)throw new Error('Unicidade concorrente dos grupos violada.')
  await assertFails(createNamesGroup(outsider,[candidate('Nilo')],'outsider-test','father'))
  const guilhermeKey=(await getDoc(doc(mother,'nameKeys','guilherme'))).data()
  const guilhermeRef=doc(mother,'names',guilhermeKey.nameId)
  const guilherme=(await getDoc(guilhermeRef)).data()
  if(guilherme.meaning!=='Protetor'||!guilherme.history[0].fieldsAdded.meaning)throw new Error('Origem do preenchimento perdida.')
  const editedEvent=event('mother-test','mother','edited','pending','pending')
  await assertFails(updateDoc(guilhermeRef,{origin:'Germânico',updatedAt:serverTimestamp(),history:[...guilherme.history,editedEvent]}))
  await assertFails(updateDoc(guilhermeRef,{origin:'Germânico',updatedAt:serverTimestamp(),history:[...guilherme.history,{...editedEvent,fieldsAdded:{meaning:true,origin:false,notes:false}}]}))
  await assertSucceeds(updateDoc(guilhermeRef,{origin:'Germânico',updatedAt:serverTimestamp(),history:[...guilherme.history,{...editedEvent,fieldsAdded:{meaning:false,origin:true,notes:false}}]}))
  console.log('Inclusão atômica, concorrência e histórico de campos validados.')
  // Fila offline: transação idempotente, data original e conflito concorrente.
  await assertSucceeds(create(mother,'offline-test','mother-test','mother','Valentim','valentim'))
  const refOffline=doc(mother,'names','offline-test')
  const v=(await getDoc(refOffline)).data()
  const entry={id:'11111111-1111-4111-8111-111111111111',nameId:'offline-test',uid:'mother-test',role:'mother',action:'approve',from:'pending',to:'mother_approved',revision:v.updatedAt.seconds+':'+v.updatedAt.nanoseconds,performedAt:Date.now()-86400000,state:'pending'}
  const other={...entry,id:'22222222-2222-4222-8222-222222222222',action:'reject',to:'rejected_mother'}
  if((await syncReview(mother,entry,'mother-test','mother')).state!=='committed')throw new Error('Falha ao sincronizar avaliação offline.')
  if((await syncReview(mother,entry,'mother-test','mother')).state!=='committed')throw new Error('Reenvio não idempotente.')
  if((await syncReview(mother,other,'mother-test','mother')).state!=='conflict')throw new Error('Mudança concorrente sobrescrita.')
  const savedOffline=(await getDoc(refOffline)).data()
  if(savedOffline.history.length!==2||savedOffline.status!=='mother_approved'||savedOffline.history[1].performedAt.toMillis()!==entry.performedAt)throw new Error('Histórico offline incorreto.')
  if((await syncReview(father,entry,'father-test','father')).state!=='conflict')throw new Error('Perfil conflitante aceito.')
  await assertFails(syncReview(outsider,{...entry,uid:'outsider-test',role:'father'},'outsider-test','father'))
  console.log('Sincronização offline idempotente, data original e conflitos validados.')
  // Carga real no emulador: apenas os 425 nomes simples da fixture histórica.
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore()
    await setDoc(doc(db,'members','mother-test'),{role:'mother'})
    await setDoc(doc(db,'members','father-test'),{role:'father'})
  })
  const simpleNames=seedNames.filter(isSimpleName)
  for(let i=0;i<simpleNames.length;i+=importWriteGroupSize){
    const group=simpleNames.slice(i,i+importWriteGroupSize).map(n=>candidate(n))
    const saved=await createNamesGroup(mother,group,'mother-test','mother')
    if(saved.created!==group.length||saved.duplicates)throw new Error('Sugestão repetida durante a carga.')
  }
  const result=await getDocs(collection(father,'names'))
  if(result.size!==425 || result.docs.some(d=>d.data().status!=='pending'))throw new Error('Carga incompleta.')
  const duplicate=await createNamesGroup(father,[candidate('JOAO')],'father-test','father')
  if(duplicate.created||duplicate.duplicates!==1)throw new Error('Carga aceitou João duplicado.')
  console.log('Testes de integração das regras do Firestore passaram, incluindo carga de 425 nomes simples.')
} finally { await env.cleanup() }
