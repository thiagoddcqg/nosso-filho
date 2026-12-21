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
 console.log('PostgreSQL: autorização, unicidade, transições, histórico, idempotência, exclusões, cursor, ingestão, cronômetros e edição em análise OK.')
}finally{await db.close()}
