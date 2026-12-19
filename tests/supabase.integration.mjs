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
 console.log('PostgreSQL: autorização, unicidade, transições, histórico, idempotência, exclusões, cursor e ingestão OK.')
}finally{await db.close()}
