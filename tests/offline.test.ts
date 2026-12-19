import {describe,it,expect} from 'vitest'
import {makeReview,hasReview,overlayReviews,nextQuotaRetry,quotaError} from '../src/offline'
import type {NameRecord} from '../src/domain'
const n:NameRecord={id:'x',name:'Abel',nameKey:'abel',meaning:'',origin:'',notes:'',status:'pending',revision:'10:123000',createdBy:'m',createdAt:1,updatedAt:10000,history:[]}
const id='11111111-1111-4111-8111-111111111111'
describe('fila de avaliações offline',()=>{
  it('move somente a visualização; mantém estado confirmado e histórico intactos',()=>{
    const q=makeReview(n,'m','mother','approve',id,1000)
    expect(overlayReviews([n],[q])[0].status).toBe('mother_approved')
    expect(n.status).toBe('pending')
    expect(n.history).toHaveLength(0)
    expect(q.performedAt).toBe(1000)
  })
  it('não permite aprovação pelo pai antes da mãe',()=>{
    expect(()=>makeReview(n,'f','father','approve',id)).toThrow()
  })
  it('não sobrepõe uma versão alterada nem um conflito',()=>{
    const q=makeReview(n,'m','mother','reject',id)
    expect(overlayReviews([{...n,revision:'10:123001'}],[q])[0].status).toBe('pending')
    expect(overlayReviews([n],[{...q,state:'conflict'}])[0].status).toBe('pending')
  })
  it('reconhece confirmação por identificador sem repetir a operação',()=>{
    const q=makeReview(n,'m','mother','defer',id)
    const confirmed:NameRecord={...n,status:'in_analysis',history:[{operationId:id,action:q.action,uid:q.uid,role:q.role,from:q.from,to:q.to,at:Date.now()}]}
    expect(hasReview(confirmed,q)).toBe(true)
    expect(hasReview(confirmed,{...q,uid:'f'})).toBe(false)
  })
  it('renova após meia-noite do Pacífico, com horário de verão',()=>{
    expect(new Date(nextQuotaRetry(Date.parse('2026-12-19T22:00:00Z'))).toISOString()).toBe('2026-12-20T08:05:00.000Z')
    expect(new Date(nextQuotaRetry(Date.parse('2026-07-19T22:00:00Z'))).toISOString()).toBe('2026-07-20T07:05:00.000Z')
    expect(new Date(nextQuotaRetry(Date.parse('2026-12-20T08:08:00Z'))).toISOString()).toBe('2026-12-20T08:23:00.000Z')
    expect(quotaError({code:'resource-exhausted'})).toBe(true)
  })
})
