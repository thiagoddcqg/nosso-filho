import {describe,it,expect} from 'vitest'
import {makeReview,hasReview,overlayReviews,legacyReviews,validateReviewBackup,nextQuotaRetry,quotaError} from '../src/offline'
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
  it('aguarda limitações temporárias sem a janela diária do Firestore',()=>{
    expect(nextQuotaRetry(1000)).toBe(301000)
    expect(quotaError({status:429})).toBe(true)
  })
  it('recupera decisões antigas por identidade, preserva revisão e reenvia confirmação idempotente',()=>{
    const q=makeReview(n,'m','mother','approve',id,1000)
    const copied=legacyReviews([{...q,state:'committed',lease:99,owner:'old'}],[],'m','mother')
    expect(copied).toHaveLength(1)
    expect(copied[0]).toMatchObject({id,uid:'m',revision:'10:123000',performedAt:1000,state:'pending'})
    expect(copied[0].lease).toBeUndefined()
    expect(legacyReviews([q],copied,'m','mother')).toHaveLength(1)
    expect(legacyReviews([q],[],'f','father')).toHaveLength(0)
    expect(validateReviewBackup({version:1,identity:'m',role:'mother',reviews:[q]},'m','mother')).toEqual([q])
    expect(()=>validateReviewBackup({version:1,identity:'m',role:'mother',reviews:[q]},'f','father')).toThrow()
  })
})
