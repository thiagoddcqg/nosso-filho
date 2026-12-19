import {describe,it,expect} from 'vitest'
import {readDelta,validCheckpoint} from '../src/syncCursor'
import type {NameRecord} from '../src/domain'
const n=(id:string,revision:string):NameRecord=>({id,name:id,nameKey:id,meaning:'',origin:'',notes:'',status:'pending',createdBy:'m',createdAt:1,updatedAt:2,revision,history:[]})
describe('cursor PostgreSQL',()=>{
 it('carrega páginas e mantém a versão mais recente se um registro mudar durante a leitura',async()=>{
  const pages=[{changes:[{seq:1,id:'x',record:n('x','s:1')},{seq:2,id:'y',record:n('y','s:2')}],cursor:2,more:true},{changes:[{seq:3,id:'x',record:null},{seq:4,id:'z',record:n('z','s:4')}],cursor:4,more:false}]
  const cursors:number[]=[]
  const r=await readDelta(0,async c=>{cursors.push(c);return pages.shift()!})
  expect(cursors).toEqual([0,2]);expect(r.cursor).toBe(4);expect(r.changes.find(c=>c.id==='x')?.record).toBeNull()
 })
 it('rejeita cursor inválido e não avança após erro',async()=>{
  await expect(readDelta(5,async()=>({changes:[],cursor:4,more:false}))).rejects.toThrow()
  await expect(readDelta(5,async()=>({changes:[],cursor:5,more:true}))).rejects.toThrow()
  expect(validCheckpoint({version:2,cursor:0,fullAt:1,lastSyncAt:1})).toBe(true)
 })
})
