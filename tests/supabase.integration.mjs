import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
const db=new PGlite()
const m='11111111-1111-4111-8111-111111111111',f='22222222-2222-4222-8222-222222222222',o='33333333-3333-4333-8333-333333333333'
await db.exec(`
create schema auth; create role anon; create role authenticated;
create table auth.users(id uuid primary key);
insert into auth.users values('${m}'),('${f}'),('${o}');
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to anon,authenticated;
grant execute on function auth.uid() to anon,authenticated;
`)
try {
 await db.exec(await fs.readFile(new URL('../supabase/schema.sql',import.meta.url),'utf8'))
 async function role(uid){
  await db.exec('reset role;')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid??''])
  await db.exec('set role '+(uid?'authenticated':'anon'))
 }
 async function rpc(fn,args=[]){const q=await db.query('select public.'+fn+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args);return q.rows[0].result}
 const denied=async(fn)=>assert.rejects(fn)
 await role(o);assert.equal(await rpc('nf_profile'),null)
 await denied(()=>rpc('nf_delta',[0,250]))
 await role(null);await denied(()=>rpc('nf_profile'))
 await db.exec('reset role')
 await db.query('insert into nf_members values($1,$2,$3),($4,$5,$6)',[m,'legacy-m','mother',f,'legacy-f','father'])
 await role(m);assert.deepEqual(await rpc('nf_profile'),{identity:'legacy-m',role:'mother',ready:false})
 await denied(()=>rpc('nf_import',[JSON.stringify([{name:'Abel'}])]))
 await db.exec('reset role; update nf_sync set ready=true')
 await role(o);await denied(()=>rpc('nf_import',[JSON.stringify([{name:'Abel'}])]))
 await role(m);await denied(()=>db.query('select * from nf_names'))
 await denied(()=>db.query("update nf_members set role='father'"))
 await denied(()=>rpc('nf_tick'))
 const write=await rpc('nf_import',[JSON.stringify([{name:'João'},{name:'JOAO'},{name:'Abel'},{name:'Érico',meaning:'Governante'}])])
 assert.deepEqual(write,{created:3,duplicates:1})
 await denied(()=>rpc('nf_import',[JSON.stringify([{name:'Miguel'},{name:'João Pedro'}])]))
 const first=await rpc('nf_delta',[0,2]);assert.equal(first.changes.length,2);assert.ok(first.more)
 const second=await rpc('nf_delta',[first.cursor,2]);assert.equal(second.changes.length,1);assert.equal(second.more,false)
 const names=[...first.changes,...second.changes].map(v=>v.record)
 assert.equal(names.length,3)
 const abel=names.find(n=>n.name==='Abel'),joao=names.find(n=>n.name==='João'),erico=names.find(n=>n.name==='Érico')
 assert.equal(joao.nameKey,'joao')
 await role(f);assert.equal((await rpc('nf_mutate',[abel.id,abel.revision,'pending','approve'])).state,'conflict')
 await role(m)
 const op='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',at=Date.now()-12345
 const args=[abel.id,abel.revision,'pending','approve',null,op,at,'mother_approved']
 assert.equal((await rpc('nf_mutate',args)).state,'committed')
 assert.equal((await rpc('nf_mutate',args)).state,'committed')
 assert.equal((await rpc('nf_mutate',[erico.id,erico.revision,'pending','approve',null,op,at,'mother_approved'])).state,'conflict')
 assert.equal((await rpc('nf_mutate',[abel.id,abel.revision,'pending','reject'])).state,'conflict')
 const updated=(await rpc('nf_delta',[second.cursor,250])).changes[0].record
 assert.equal(updated.history.length,2);assert.equal(updated.history[1].performedAt,at)
 await role(f);assert.equal((await rpc('nf_mutate',[updated.id,updated.revision,'mother_approved','approve'])).state,'committed')
 assert.equal((await rpc('nf_delete',[updated.id,updated.revision,'mother_approved'])).state,'conflict')
 await role(m)
 assert.equal((await rpc('nf_mutate',[erico.id,erico.revision,'pending','defer'])).state,'committed')
 assert.equal((await rpc('nf_delete',[joao.id,joao.revision,'pending'])).state,'committed')
 const newer=await rpc('nf_delta',[second.cursor,250])
 assert.equal(newer.changes.length,3)
 assert.equal(newer.changes.find(x=>x.id===joao.id).record,null)
 assert.equal(newer.changes.find(x=>x.id===abel.id).record.status,'approved')
 assert.equal(newer.changes.find(x=>x.id===erico.id).record.status,'in_analysis')
 assert.deepEqual((await rpc('nf_delta',[newer.cursor,250])).changes,[])
 const batch={start:0,end:100,received:100,created:30,duplicates:69,invalid:1,finished:false}
 assert.equal(await rpc('nf_ingestion_complete',[JSON.stringify(batch)]),true)
 assert.equal(await rpc('nf_ingestion_complete',[JSON.stringify(batch)]),false)
 assert.equal((await rpc('nf_ingestion_get')).nextOffset,100)
 await denied(()=>rpc('nf_ingestion_complete',[JSON.stringify({...batch,start:200,end:300})]))
 await role(o);await denied(()=>rpc('nf_ingestion_get'))
 // Atualiza uma base já populada, sem modificar nomes, membros ou cursor.
 await db.exec('reset role')
 const before=(await db.query('select * from public.nf_sync')).rows
 const recordsBefore=(await db.query('select * from public.nf_names order by id')).rows
 const migration=await fs.readFile(new URL('../supabase/upgrade-2.2.0.sql',import.meta.url),'utf8')
 await db.exec(migration);await db.exec("insert into public.nf_gestation(singleton,start_date,due_date,restriction_date) values(true,'2036-09-16','2037-06-23','2037-01-20') on conflict(singleton) do nothing");await db.exec(migration)
 await role(o);await denied(()=>rpc('nf_gestation_get'));await denied(()=>rpc('nf_gestation_save',['2036-09-16','2037-06-30','2037-01-20',1]))
 await role(m);await denied(()=>db.query('select * from public.nf_gestation'))
 const dates=await rpc('nf_gestation_get')
 assert.deepEqual(dates,{startDate:'2036-09-16',dueDate:'2037-06-23',restrictionDate:'2037-01-20',revision:1})
 assert.deepEqual((await rpc('nf_profile')).gestation,dates)
 const changedDates=await rpc('nf_gestation_save',['2036-09-16','2037-06-30','2037-01-20',1])
 assert.equal(changedDates.revision,2)
 await role(f);assert.deepEqual(await rpc('nf_gestation_get'),changedDates)
 await denied(()=>rpc('nf_gestation_save',['2036-09-16','2037-06-23','2037-01-20',1]))
 await denied(()=>rpc('nf_gestation_save',['2036-09-16','2037-06-23','2037-07-20',2]))
 await db.exec('reset role');await db.exec(migration)
 await role(m);assert.deepEqual(await rpc('nf_gestation_get'),changedDates)
 const timerId='99999999-9999-4999-8999-999999999999'
 const timerArgs=[timerId,'Consulta','2037-01-20T13:15:00Z','Observação',false,null]
 await role(null);await denied(()=>rpc('nf_timer_list'))
 await role(o);await denied(()=>rpc('nf_timer_list'));await denied(()=>rpc('nf_timer_save',timerArgs))
 await role(m);await denied(()=>db.query('select * from public.nf_timers'));await denied(()=>db.query('delete from public.nf_timers'))
 assert.deepEqual(await rpc('nf_timer_list'),[])
 const created=await rpc('nf_timer_save',timerArgs)
 assert.equal(created.length,1);assert.equal(created[0].revision,1);assert.equal(created[0].title,'Consulta')
 await role(f);assert.equal((await rpc('nf_timer_list'))[0].id,timerId)
 const edited=[timerId,'Consulta revisada','2027-01-21T13:15:00Z','',false,1]
 assert.equal((await rpc('nf_timer_save',edited))[0].revision,2)
 await role(m);await denied(()=>rpc('nf_timer_save',edited))
 assert.equal((await rpc('nf_timer_save',[...edited.slice(0,4),true,2]))[0].completed,true)
 await role(f);assert.equal((await rpc('nf_timer_save',[...edited.slice(0,4),false,3]))[0].completed,false)
 await denied(()=>rpc('nf_timer_delete',[timerId,3]))
 assert.deepEqual(await rpc('nf_timer_delete',[timerId,4]),[])
 await denied(()=>rpc('nf_timer_save',[timerId,'','2037-01-20T13:15:00Z','',false,null]))
 // Atualização aditiva para recorrência e confirmação.
 await role(m)
 const onceId='11111111-1111-4111-8111-111111111111',dailyId='22222222-2222-4222-8222-222222222222',futureId='33333333-3333-4333-8333-333333333333'
 const pendingArgs=[onceId,'Tarefa única','2025-01-20T13:15:00Z','',false,null]
 assert.equal((await rpc('nf_timer_save',pendingArgs))[0].revision,1)
 await db.exec('reset role')
 const upgrade=await fs.readFile(new URL('../supabase/upgrade-2.3.0.sql',import.meta.url),'utf8')
 await db.exec(upgrade);await db.exec(upgrade)
 await role(m)
 assert.equal((await rpc('nf_timer_list'))[0].repeatDaily,false)
 assert.equal((await rpc('nf_timer_list'))[0].id,onceId)
 const past='2025-01-20T13:15:00Z'
 await role(o)
 assert.equal(await rpc('nf_profile'),null)
 await denied(()=>rpc('nf_timer_save_v2',[dailyId,'Rotina',past,'',false,null,true]))
 await denied(()=>rpc('nf_timer_confirm',[onceId,1]))
 await role(null);await denied(()=>rpc('nf_timer_confirm',[onceId,1]));await denied(()=>rpc('nf_timer_save_v2',[dailyId,'Rotina',past,'',false,null,true]))
 await role(f);assert.deepEqual((await rpc('nf_profile')).gestation,changedDates)
 assert.equal((await rpc('nf_profile')).timers.length,1)
 const listAfterOnce=await rpc('nf_timer_confirm',[onceId,1])
 assert.equal(listAfterOnce[0].completed,true);assert.ok(listAfterOnce[0].lastConfirmedAt)
 await denied(()=>rpc('nf_timer_confirm',[onceId,1]))
 const listAfterDaily=await rpc('nf_timer_save_v2',[dailyId,'Rotina',past,'',false,null,true])
 assert.equal(listAfterDaily.find(t=>t.id===dailyId).repeatDaily,true)
 await role(m);await denied(()=>rpc('nf_timer_save',[dailyId,'Tentativa antiga',past,'',false,1]))
 const confirmed=await rpc('nf_timer_confirm',[dailyId,1])
 const daily=confirmed.find(t=>t.id===dailyId)
 assert.equal(daily.completed,false);assert.ok(daily.lastConfirmedAt)
 assert.ok(Date.parse(daily.targetAt)>Date.parse(daily.lastConfirmedAt))
 assert.ok(Date.parse(daily.targetAt)-Date.parse(daily.lastConfirmedAt)<=86400000)
 assert.equal(new Date(daily.targetAt).toISOString().slice(11,16),'13:15')
 await role(f);await denied(()=>rpc('nf_timer_confirm',[dailyId,1]))
 assert.deepEqual((await rpc('nf_profile')).timers.find(t=>t.id===dailyId),daily)
 await rpc('nf_timer_save_v2',[futureId,'Futuro','2099-01-01T13:15:00Z','',false,null,true])
 await denied(()=>rpc('nf_timer_confirm',[futureId,1]))
 const paused=(await rpc('nf_timer_save_v2',[dailyId,'Rotina',daily.targetAt,'',true,daily.revision,true])).find(t=>t.id===dailyId)
 assert.equal(paused.completed,true);assert.equal(paused.lastConfirmedAt,daily.lastConfirmedAt)
 await denied(()=>rpc('nf_timer_confirm',[dailyId,paused.revision]))
 await db.exec('reset role');await db.exec(upgrade)
 await role(m);assert.equal((await rpc('nf_profile')).timers.find(t=>t.id===dailyId).completed,true)
 await db.exec('reset role')
 assert.deepEqual((await db.query('select * from public.nf_sync')).rows,before)
 assert.deepEqual((await db.query('select * from public.nf_names order by id')).rows,recordsBefore)
 // Atualização 2.4.0: edição de dados em análise sem alterar decisões nem registros existentes.
 const timersBefore=(await db.query('select * from public.nf_timers order by id')).rows
 const gestationBefore=(await db.query('select * from public.nf_gestation')).rows
 const detailsUpgrade=await fs.readFile(new URL('../supabase/upgrade-2.4.0.sql',import.meta.url),'utf8')
 await db.exec(detailsUpgrade);await db.exec(detailsUpgrade)
 assert.deepEqual((await db.query('select * from public.nf_sync')).rows,before)
 assert.deepEqual((await db.query('select * from public.nf_names order by id')).rows,recordsBefore)
 assert.deepEqual((await db.query('select * from public.nf_timers order by id')).rows,timersBefore)
 assert.deepEqual((await db.query('select * from public.nf_gestation')).rows,gestationBefore)
 const analysis=newer.changes.find(x=>x.id===erico.id).record
 const payload={name:analysis.name,meaning:'Governante revisado',origin:'Germânica',notes:'Nome em consideração'}
 const editArgs=[analysis.id,analysis.revision,'in_analysis','edited',JSON.stringify(payload)]
 await role(null);await denied(()=>rpc('nf_mutate',editArgs))
 await role(o);await denied(()=>rpc('nf_mutate',editArgs))
 await role(f);assert.equal((await rpc('nf_mutate',editArgs)).state,'conflict')
 await role(m)
 assert.equal((await rpc('nf_mutate',[...editArgs.slice(0,4),JSON.stringify({...payload,name:'Miguel'})])).state,'conflict')
 await denied(()=>rpc('nf_mutate',[...editArgs.slice(0,4),JSON.stringify({...payload,notes:'x'.repeat(1001)})]))
 assert.equal((await rpc('nf_mutate',editArgs)).state,'committed')
 assert.equal((await rpc('nf_mutate',editArgs)).state,'conflict')
 await role(f)
 const edits=await rpc('nf_delta',[newer.cursor,250])
 assert.equal(edits.changes.length,1)
 const enriched=edits.changes[0].record
 assert.equal(enriched.name,analysis.name)
 assert.equal(enriched.nameKey,analysis.nameKey)
 assert.equal(enriched.status,'in_analysis')
 assert.equal(enriched.meaning,payload.meaning)
 assert.equal(enriched.origin,payload.origin)
 assert.equal(enriched.notes,payload.notes)
 assert.deepEqual(enriched.history.slice(0,-1),analysis.history)
 assert.equal(enriched.history.at(-1).action,'edited')
 assert.equal(enriched.history.at(-1).from,'in_analysis')
 assert.equal(enriched.history.at(-1).to,'in_analysis')
 assert.equal(enriched.history.at(-1).role,'mother')
 assert.deepEqual(enriched.history.at(-1).fieldsAdded,{meaning:false,origin:true,notes:true})
 assert.equal((await rpc('nf_mutate',[enriched.id,enriched.revision,'in_analysis','approve'])).state,'conflict')
 await role(m);assert.equal((await rpc('nf_mutate',[enriched.id,enriched.revision,'in_analysis','approve'])).state,'committed')
 await role(f)
 const motherApproved=(await rpc('nf_delta',[edits.cursor,250])).changes[0].record
 assert.equal(motherApproved.status,'mother_approved')
 assert.equal(motherApproved.notes,payload.notes)
 assert.equal((await rpc('nf_mutate',[motherApproved.id,motherApproved.revision,'mother_approved','approve'])).state,'committed')
 const coupleApproved=(await rpc('nf_delta',[edits.cursor,250])).changes[0].record
 assert.equal(coupleApproved.status,'approved')
 assert.equal(coupleApproved.origin,payload.origin)
 assert.equal((await rpc('nf_mutate',[coupleApproved.id,coupleApproved.revision,'approved','edited',JSON.stringify(payload)])).state,'conflict')
 // A edição convencional dos nomes pendentes continua disponível para ambos.
 await rpc('nf_import',[JSON.stringify([{name:'Miguel'}])])
 const pending=(await rpc('nf_delta',[0,250])).changes.find(x=>x.record?.name==='Miguel').record
 assert.equal((await rpc('nf_mutate',[pending.id,pending.revision,'pending','edited',JSON.stringify({...payload,name:'Miguel'})])).state,'committed')
 // Atualização 2.5.0: somente a rejeição do pai passa a ser permitida em análise.
 await db.exec('reset role')
 const tables=['nf_names','nf_members','nf_sync','nf_timers','nf_gestation','nf_review_operations']
 const snapshot=async()=>Object.fromEntries(await Promise.all(tables.map(async table=>[table,(await db.query('select * from public.'+table+' order by 1')).rows])))
 const beforeRejectUpgrade=await snapshot()
 const rejectUpgrade=await fs.readFile(new URL('../supabase/upgrade-2.5.0.sql',import.meta.url),'utf8')
 await db.exec(rejectUpgrade);await db.exec(rejectUpgrade)
 assert.deepEqual(await snapshot(),beforeRejectUpgrade)
 await role(m)
 await rpc('nf_import',[JSON.stringify([{name:'Lucas',meaning:'Luminoso',origin:'Latim',notes:'Preservar'},{name:'Mateus'},{name:'Rafael'}])])
 const initial=(await rpc('nf_delta',[0,250])).changes.map(x=>x.record).filter(Boolean)
 const lucas=initial.find(n=>n.name==='Lucas'),mateus=initial.find(n=>n.name==='Mateus'),rafael=initial.find(n=>n.name==='Rafael')
 for(const n of [lucas,mateus])assert.equal((await rpc('nf_mutate',[n.id,n.revision,'pending','defer'])).state,'committed')
 const beforeFather=(await rpc('nf_delta',[0,250]))
 const inAnalysis=beforeFather.changes.filter(x=>[lucas.id,mateus.id].includes(x.id)).map(x=>x.record)
 const firstReject=inAnalysis.find(n=>n.id===lucas.id),secondReject=inAnalysis.find(n=>n.id===mateus.id)
 const rejectArgs=[firstReject.id,firstReject.revision,'in_analysis','reject']
 await role(null);await denied(()=>rpc('nf_mutate',rejectArgs))
 await role(o);await denied(()=>rpc('nf_mutate',rejectArgs))
 await role(f);await denied(()=>rpc('nf_next_status',['father','in_analysis','reject']))
 assert.equal((await rpc('nf_mutate',[rafael.id,rafael.revision,'pending','reject'])).state,'conflict')
 for(const action of ['approve','reopen','defer','edited'])assert.equal((await rpc('nf_mutate',[firstReject.id,firstReject.revision,'in_analysis',action])).state,'conflict')
 assert.equal((await rpc('nf_mutate',rejectArgs)).state,'committed')
 assert.equal((await rpc('nf_mutate',rejectArgs)).state,'conflict')
 const offlineId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',offlineAt=Date.now()-1000
 const offlineArgs=[secondReject.id,secondReject.revision,'in_analysis','reject',null,offlineId,offlineAt,'rejected_father']
 assert.equal((await rpc('nf_mutate',offlineArgs)).state,'committed')
 assert.equal((await rpc('nf_mutate',offlineArgs)).state,'committed')
 await role(m)
 const nowRejected=(await rpc('nf_delta',[beforeFather.cursor,250])).changes.map(x=>x.record)
 assert.equal(nowRejected.length,2)
 const rejectedLucas=nowRejected.find(n=>n.id===lucas.id),rejectedMateus=nowRejected.find(n=>n.id===mateus.id)
 for(const [prior,after] of [[firstReject,rejectedLucas],[secondReject,rejectedMateus]]){
   assert.equal(after.status,'rejected_father')
   for(const field of ['name','nameKey','meaning','origin','notes'])assert.equal(after[field],prior[field])
   assert.deepEqual(after.history.slice(0,-1),prior.history)
   assert.deepEqual([after.history.at(-1).role,after.history.at(-1).action,after.history.at(-1).from,after.history.at(-1).to],['father','reject','in_analysis','rejected_father'])
 }
 assert.equal(rejectedMateus.history.at(-1).operationId,offlineId)
 assert.equal(rejectedMateus.history.at(-1).performedAt,offlineAt)
 // Uma aprovação concorrente utilizando a revisão anterior não sobrescreve a rejeição.
 assert.equal((await rpc('nf_mutate',[firstReject.id,firstReject.revision,'in_analysis','approve'])).state,'conflict')
 assert.equal((await rpc('nf_mutate',[rejectedLucas.id,rejectedLucas.revision,'rejected_father','reopen'])).state,'committed')
 const reopened=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===lucas.id).record
 assert.equal(reopened.status,'pending')
 await role(f);assert.equal((await rpc('nf_mutate',[reopened.id,reopened.revision,'pending','approve'])).state,'conflict')
 await role(m);assert.equal((await rpc('nf_mutate',[reopened.id,reopened.revision,'pending','approve'])).state,'committed')
 const firstApproved=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===lucas.id).record
 await role(f);assert.equal((await rpc('nf_mutate',[firstApproved.id,firstApproved.revision,'mother_approved','approve'])).state,'committed')
 assert.equal((await rpc('nf_delta',[0,250])).changes.find(x=>x.id===lucas.id).record.status,'approved')
 // Regra de edição em análise da versão anterior continua preservada.
 await role(m);assert.equal((await rpc('nf_mutate',[rafael.id,rafael.revision,'pending','defer'])).state,'committed')
 const rafaelAnalysis=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===rafael.id).record
 assert.equal((await rpc('nf_mutate',[rafael.id,rafaelAnalysis.revision,'in_analysis','edited',JSON.stringify({name:'Rafael',origin:'Hebraica'})])).state,'committed')
 // Atualização 2.6.0: edição pelos dois perfis e proposta de ranking com revisão independente.
 await db.exec('reset role')
 const beforeRankingUpgrade=await snapshot()
 const rankingUpgrade=await fs.readFile(new URL('../supabase/upgrade-2.6.0.sql',import.meta.url),'utf8')
 await db.exec(rankingUpgrade);await db.exec(rankingUpgrade)
 assert.deepEqual(await snapshot(),beforeRankingUpgrade)
 await role(null);await denied(()=>rpc('nf_ranking_get'));await denied(()=>rpc('nf_ranking_propose',['[]',0,'']))
 await role(o);await denied(()=>rpc('nf_ranking_get'));await denied(()=>rpc('nf_ranking_approve',[0,'']))
 await role(f);await denied(()=>db.query('select * from public.nf_couple_ranking'));await denied(()=>db.query("update public.nf_couple_ranking set approved_role='father'"));await denied(()=>rpc('nf_ranking_candidates'))
 const analysisForEdit=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===rafael.id).record
 const fatherEditArgs=[analysisForEdit.id,analysisForEdit.revision,'in_analysis','edited']
 assert.equal((await rpc('nf_mutate',[...fatherEditArgs,JSON.stringify({name:'Rafaelo',meaning:'Teste'})])).state,'conflict')
 assert.equal((await rpc('nf_mutate',[...fatherEditArgs,JSON.stringify({name:'Rafael',meaning:'Deus cura',origin:'Hebraica',notes:'Atualizado pelo pai'})])).state,'committed')
 const fatherEdited=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===rafael.id).record
 assert.equal(fatherEdited.status,'in_analysis')
 assert.equal(fatherEdited.meaning,'Deus cura');assert.equal(fatherEdited.origin,'Hebraica');assert.equal(fatherEdited.notes,'Atualizado pelo pai')
 assert.equal(fatherEdited.history.at(-1).role,'father')
 assert.deepEqual(fatherEdited.history.slice(0,-1),analysisForEdit.history)
 assert.equal((await rpc('nf_mutate',[fatherEdited.id,fatherEdited.revision,'in_analysis','approve'])).state,'conflict')
 const startRanking=await rpc('nf_ranking_get')
 assert.equal(startRanking.revision,0);assert.equal(startRanking.proposedBy,null)
 assert.deepEqual(startRanking.candidates.map(n=>n.name).sort(),['Abel','Lucas','Érico'].sort())
 assert.ok(!startRanking.candidates.some(n=>n.id===rafael.id))
 const ordered=startRanking.candidates.map(n=>n.id).reverse()
 const propose=(ids,base)=>rpc('nf_ranking_propose',[JSON.stringify(ids),base.revision,base.candidateToken])
 const approve=base=>rpc('nf_ranking_approve',[base.revision,base.candidateToken])
 await denied(()=>propose(ordered.slice(1),startRanking))
 await denied(()=>propose([ordered[0],ordered[0],ordered[1]],startRanking))
 await denied(()=>propose([ordered[0],ordered[1],rafael.id],startRanking))
 await denied(()=>propose([...ordered,null],startRanking))
 await denied(()=>propose(ordered,{...startRanking,candidateToken:'bad'}))
 const fatherProposed=await propose(ordered,startRanking)
 assert.equal(fatherProposed.revision,1);assert.deepEqual(fatherProposed.order,ordered)
 assert.equal(fatherProposed.proposedBy,'father');assert.equal(fatherProposed.approvedBy,null)
 await denied(()=>approve(fatherProposed))
 await role(m);assert.deepEqual(await rpc('nf_ranking_get'),fatherProposed)
 await denied(()=>propose(ordered,startRanking))
 const confirmedRanking=await approve(fatherProposed)
 assert.equal(confirmedRanking.approvedBy,'mother');assert.equal(confirmedRanking.proposedBy,'father');assert.equal(confirmedRanking.revision,2)
 assert.ok(confirmedRanking.approvedAt)
 await denied(()=>approve(fatherProposed));await denied(()=>approve(confirmedRanking))
 // A confirmação não altera a avaliação individual e o SQL pode ser reexecutado.
 await db.exec('reset role');await db.exec(rankingUpgrade)
 await role(f);assert.deepEqual(await rpc('nf_ranking_get'),confirmedRanking)
 // A mãe pode propor nova ordem; somente o pai pode confirmá-la.
 await role(m)
 const motherProposed=await propose([...ordered].reverse(),confirmedRanking)
 assert.equal(motherProposed.proposedBy,'mother');assert.equal(motherProposed.approvedBy,null)
 await denied(()=>approve(motherProposed))
 await role(f);const fatherConfirmed=await approve(motherProposed);assert.equal(fatherConfirmed.approvedBy,'father')
 // Atualização 2.6.3: preserva exatamente o ranking vigente, sem escrever nomes nem mexer no cursor.
 await db.exec('reset role')
 const beforeApprovedEdit=(await db.query('select to_jsonb(n) as row from public.nf_names n order by id')).rows
 const rankRowBefore=(await db.query('select * from public.nf_couple_ranking')).rows
 const cursorBeforeEdit=(await db.query('select * from public.nf_sync')).rows
 const approvedEditUpgrade=await fs.readFile(new URL('../supabase/upgrade-2.6.3.sql',import.meta.url),'utf8')
 await db.exec(approvedEditUpgrade);await db.exec(approvedEditUpgrade)
 assert.deepEqual((await db.query("select to_jsonb(n)-'ranking_revision' as row from public.nf_names n order by id")).rows,beforeApprovedEdit)
 assert.deepEqual((await db.query('select * from public.nf_couple_ranking')).rows,rankRowBefore)
 assert.deepEqual((await db.query('select * from public.nf_sync')).rows,cursorBeforeEdit)
 await role(f)
 assert.deepEqual(await rpc('nf_ranking_get'),fatherConfirmed)
 const approvedAbel=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===abel.id).record
 const approvedPayload={name:approvedAbel.name,meaning:'Novo significado',origin:'Hebraica',notes:'Dados registrados pelo pai'}
 const approvedArgs=[approvedAbel.id,approvedAbel.revision,'approved','edited',JSON.stringify(approvedPayload)]
 await role(o);await denied(()=>rpc('nf_mutate',approvedArgs))
 await role(null);await denied(()=>rpc('nf_mutate',approvedArgs))
 await role(f)
 assert.equal((await rpc('nf_mutate',[...approvedArgs.slice(0,4),JSON.stringify({...approvedPayload,name:'Abelardo'})])).state,'conflict')
 await denied(()=>rpc('nf_mutate',[...approvedArgs.slice(0,4),JSON.stringify({...approvedPayload,meaning:'x'.repeat(251)})]))
 const beforeApprovedDelta=await rpc('nf_delta',[0,250])
 assert.equal((await rpc('nf_mutate',approvedArgs)).state,'committed')
 assert.equal((await rpc('nf_mutate',approvedArgs)).state,'conflict')
 const approvedDelta=await rpc('nf_delta',[beforeApprovedDelta.cursor,250])
 assert.equal(approvedDelta.changes.length,1)
 const editedAbel=approvedDelta.changes[0].record
 assert.notEqual(editedAbel.revision,approvedAbel.revision)
 for(const k of ['name','nameKey','status','createdBy','createdAt'])assert.equal(editedAbel[k],approvedAbel[k])
 for(const k of ['meaning','origin','notes'])assert.equal(editedAbel[k],approvedPayload[k])
 assert.deepEqual(editedAbel.history.slice(0,-1),approvedAbel.history)
 assert.deepEqual([editedAbel.history.at(-1).role,editedAbel.history.at(-1).action,editedAbel.history.at(-1).from,editedAbel.history.at(-1).to],['father','edited','approved','approved'])
 assert.deepEqual(await rpc('nf_ranking_get'),fatherConfirmed)
 await role(m)
 assert.equal((await rpc('nf_mutate',[editedAbel.id,editedAbel.revision,'approved','edited',JSON.stringify({...approvedPayload,notes:'Dados revisados pela mãe'})])).state,'committed')
 const editedByMother=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===abel.id).record
 assert.equal(editedByMother.notes,'Dados revisados pela mãe')
 assert.equal(editedByMother.history.at(-1).role,'mother')
 assert.deepEqual(await rpc('nf_ranking_get'),fatherConfirmed)
 // Também preserva proposta pendente e permite confirmá-la usando a mesma assinatura.
 const newProposed=await propose(ordered,fatherConfirmed)
 await role(f)
 const approvedLucas=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===lucas.id).record
 assert.equal((await rpc('nf_mutate',[approvedLucas.id,approvedLucas.revision,'approved','edited',JSON.stringify({name:approvedLucas.name,meaning:approvedLucas.meaning,origin:approvedLucas.origin,notes:'Complemento com proposta pendente'})])).state,'committed')
 assert.deepEqual(await rpc('nf_ranking_get'),newProposed)
 const confirmedAfterDetails=await approve(newProposed)
 assert.equal(confirmedAfterDetails.approvedBy,'father')
 // Reaplicar o SQL não apaga a revisão de ranking preservada por uma edição.
 await db.exec('reset role');await db.exec(approvedEditUpgrade)
 await role(f);assert.deepEqual(await rpc('nf_ranking_get'),confirmedAfterDetails)
 // Cadastro de novos nomes continua funcionando mesmo com a coluna adicional.
 assert.deepEqual(await rpc('nf_import',[JSON.stringify([{name:'Augusto'}])]),{created:1,duplicates:0})
 // Um novo nome aprovado invalida a confirmação; a aprovação de ranking antigo é recusada.
 await role(m);assert.equal((await rpc('nf_mutate',[fatherEdited.id,fatherEdited.revision,'in_analysis','approve'])).state,'committed')
 const motherRafael=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===rafael.id).record
 await role(f);assert.equal((await rpc('nf_mutate',[motherRafael.id,motherRafael.revision,'mother_approved','approve'])).state,'committed')
 const staleRanking=await rpc('nf_ranking_get')
 assert.equal(staleRanking.stale,true);assert.equal(staleRanking.candidates.length,4);assert.equal(staleRanking.revision,confirmedAfterDetails.revision)
 assert.notEqual(staleRanking.candidateToken,confirmedAfterDetails.candidateToken)
 await denied(()=>approve(confirmedAfterDetails));await denied(()=>propose(ordered,staleRanking))
 const revised=await propose([...ordered,rafael.id],staleRanking)
 assert.equal(revised.stale,false);assert.equal(revised.approvedBy,null)
 await role(m);const revisedConfirmed=await approve(revised);assert.equal(revisedConfirmed.approvedBy,'mother')
 // Reabrir e voltar ao mesmo conjunto também invalida o ranking anterior.
 const approvedForReopen=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===abel.id).record
 assert.equal((await rpc('nf_mutate',[approvedForReopen.id,approvedForReopen.revision,'approved','reopen'])).state,'committed')
 const reopenedForReopen=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===abel.id).record
 assert.equal((await rpc('nf_mutate',[reopenedForReopen.id,reopenedForReopen.revision,'pending','approve'])).state,'committed')
 const firstForReopen=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===abel.id).record
 await role(f);assert.equal((await rpc('nf_mutate',[firstForReopen.id,firstForReopen.revision,'mother_approved','approve'])).state,'committed')
 const sameCandidates=(await rpc('nf_ranking_get'))
 assert.equal(sameCandidates.stale,true);assert.equal(sameCandidates.candidates.length,4)
 assert.notEqual(sameCandidates.candidateToken,revisedConfirmed.candidateToken)
 // Uma edição complementar não revalida um ranking que já estava desatualizado.
 const rafaelAfterReapprove=(await rpc('nf_delta',[0,250])).changes.find(x=>x.id===rafael.id).record
 assert.equal((await rpc('nf_mutate',[rafaelAfterReapprove.id,rafaelAfterReapprove.revision,'approved','edited',JSON.stringify({name:rafaelAfterReapprove.name,meaning:rafaelAfterReapprove.meaning,origin:rafaelAfterReapprove.origin,notes:'Editado após nova aprovação'})])).state,'committed')
 assert.deepEqual(await rpc('nf_ranking_get'),sameCandidates)
 await db.exec('reset role');await db.exec(approvedEditUpgrade)
 await role(m);assert.deepEqual(await rpc('nf_ranking_get'),sameCandidates)
 // Favoritas privadas, idempotentes e independentes da lista de nomes.
 await db.exec('reset role')
 const favoritesUpgrade=await fs.readFile(new URL('../supabase/upgrade-2.6.5.sql',import.meta.url),'utf8')
 const namesBeforeFavorites=(await db.query('select * from nf_names order by id')).rows
 const cursorBeforeFavorites=(await db.query('select * from nf_sync')).rows
 await db.exec(favoritesUpgrade)
 const currentBrasilia=(await db.query("select to_char((now() at time zone 'America/Sao_Paulo')::date,'YYYY-MM-DD') as day")).rows[0].day
 await role(m)
 assert.deepEqual((await rpc('nf_profile')).loveFavorites,[])
 await denied(()=>rpc('nf_love_favorite_set',['2026-12-18',true]))
 await denied(()=>rpc('nf_love_favorite_set',['9999-12-31',true]))
 await denied(()=>rpc('nf_love_favorite_set',[null,true]))
 await denied(()=>db.query('select * from nf_love_favorites'))
 await denied(()=>rpc('nf_love_favorite_dates',[m]))
 if(currentBrasilia>='2026-12-19'){
   assert.deepEqual(await rpc('nf_love_favorite_set',['2026-12-19',true]),['2026-12-19'])
   assert.deepEqual(await rpc('nf_love_favorite_set',['2026-12-19',true]),['2026-12-19'])
   assert.deepEqual((await rpc('nf_profile')).loveFavorites,['2026-12-19'])
   await db.exec('reset role');await db.exec(favoritesUpgrade)
   await role(m);assert.deepEqual((await rpc('nf_profile')).loveFavorites,['2026-12-19'])
   await role(f);assert.equal((await rpc('nf_profile')).loveFavorites,undefined)
   await denied(()=>rpc('nf_love_favorite_set',['2026-12-19',true]))
   await denied(()=>db.query('select * from nf_love_favorites'))
   await denied(()=>rpc('nf_love_favorite_dates',[m]))
   await role(m);assert.deepEqual(await rpc('nf_love_favorite_set',['2026-12-19',false]),[])
   assert.deepEqual(await rpc('nf_love_favorite_set',['2026-12-19',false]),[])
 }
 await role(o);await denied(()=>rpc('nf_love_favorite_set',['2026-12-19',true]))
 await role(null);await denied(()=>rpc('nf_love_favorite_set',['2026-12-19',true]))
 await db.exec('reset role')
 assert.deepEqual((await db.query('select * from nf_names order by id')).rows,namesBeforeFavorites)
 assert.deepEqual((await db.query('select * from nf_sync')).rows,cursorBeforeFavorites)
 await role(m);assert.deepEqual(await rpc('nf_ranking_get'),sameCandidates)
 console.log('Favoritas: privacidade, bloqueio de datas, idempotência e preservação de nomes/ranking OK.')
 console.log('PostgreSQL: autorização, avaliações, sincronização, cronômetros, edição de ambos, ranking com aprovação bilateral e preservação após enriquecimento OK.')
}finally{await db.close()}
