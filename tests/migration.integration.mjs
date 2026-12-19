import {PGlite} from '@electric-sql/pglite'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
const db=new PGlite()
try{
 await db.exec(`create schema auth;create role anon;create role authenticated;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`)
 await db.exec(await fs.readFile(new URL('../supabase/schema.sql',import.meta.url),'utf8'))
 const sql=execFileSync('python3',['tests/migration.fixture.py'],{encoding:'utf8'})
 await db.exec(sql)
 const names=(await db.query('select * from nf_names')).rows
 assert.equal(names.length,1);assert.equal(names[0].id,'old-id');assert.equal(names[0].status,'mother_approved')
 assert.match(names[0].revision,/:123456789$/);assert.equal(names[0].history.length,2)
 const cursor=(await db.query('select version,ready from nf_sync')).rows[0];assert.equal(Number(cursor.version),2);assert.equal(cursor.ready,false)
 assert.equal((await db.query('select next_offset from nf_ingestion')).rows[0].next_offset,100)
 await assert.rejects(()=>db.exec(sql))
 // A rejeição de uma segunda importação é atômica, sem alterar a base.
 await db.exec('rollback')
 assert.equal((await db.query('select count(*)::int as n from nf_names')).rows[0].n,1)
 const member='11111111-1111-4111-8111-111111111111'
 await db.query('insert into auth.users values($1)',[member])
 await db.query('insert into nf_members values($1,$2,$3)',[member,'legacy-m','mother'])
 await db.exec('update nf_sync set ready=true')
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[member])
 await db.exec('set role authenticated')
 const revision=names[0].revision
 const result=(await db.query("select nf_mutate('old-id',$1,'pending','approve',null,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',$2,'mother_approved') as r",[revision,names[0].history[1].performedAt])).rows[0].r
 assert.equal(result.state,'committed') // replay da fila anterior, apesar do estado já ter avançado
 await db.exec('reset role')
 assert.equal((await db.query("select jsonb_array_length(history) as n from nf_names where id='old-id'")).rows[0].n,2)
 console.log('Migração: IDs, revisão nanosegundos, histórico, exclusão e ingestão preservados; reimportação bloqueada.')
}finally{await db.close()}
