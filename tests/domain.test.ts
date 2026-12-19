import {describe,it,expect} from 'vitest'
import {nextStatus,canReview,canDelete,inCategory,normalize,nameKey,validate,isSimpleName,filterNames,type NameRecord} from '../src/domain'
describe('fluxo de escolha',()=>{
  it('exige aprovação da mãe antes da decisão final',()=>{
    expect(()=>nextStatus('father','pending','approve')).toThrow()
    expect(()=>nextStatus('father','pending','reject')).toThrow()
    expect(nextStatus('mother','pending','approve')).toBe('mother_approved')
    expect(nextStatus('father','mother_approved','approve')).toBe('approved')
    expect(()=>nextStatus('mother','mother_approved','approve')).toThrow()
  })
  it('registra rejeição de cada perfil',()=>{
    expect(nextStatus('mother','pending','reject')).toBe('rejected_mother')
    expect(nextStatus('father','mother_approved','reject')).toBe('rejected_father')
  })
  it('reabre a primeira etapa e impede edição de nome avaliado',()=>{
    expect(nextStatus('father','approved','reopen')).toBe('pending')
    expect(nextStatus('mother','rejected_mother','reopen')).toBe('pending')
    expect(()=>nextStatus('father','approved','edited')).toThrow()
    expect(canDelete('approved')).toBe(false)
    expect(canDelete('pending')).toBe(true)
    expect(canReview('father','mother_approved')).toBe(true)
  })
  it('filtra rejeitados e busca sem depender de maiúsculas ou acentos',()=>{
    expect(inCategory('rejected_father','rejected')).toBe(true)
    expect(inCategory('rejected_mother','rejected')).toBe(true)
    expect(normalize('  JOÃO  ')).toBe('joao')
    const records=[{name:'João',meaning:'',origin:'',notes:'',status:'pending',createdAt:1},{name:'Gabriel',meaning:'',origin:'',notes:'',status:'approved',createdAt:2}] as NameRecord[]
    expect(filterNames(records,'joao','all','az').map(n=>n.name)).toEqual(['João'])
    expect(filterNames(records,'','all','az').map(n=>n.name)).toEqual(['Gabriel','João'])
  })
  it('valida campos',()=>{
    expect(validate({name:' João ',meaning:'',origin:'',notes:''}).name).toBe('João')
    expect(validate({name:'Joa\u0303o',meaning:'',origin:'',notes:''}).name).toBe('João')
    expect(()=>validate({name:' ',meaning:'',origin:'',notes:''})).toThrow()
  })
})

describe('unicidade de nomes',()=>{
  it('normaliza acentos, caixa, espaços e composição Unicode',()=>{
    expect(['João Pedro',' JOAO  PEDRO ','Joa\u0303o Pedro'].map(nameKey)).toEqual(['joao pedro','joao pedro','joao pedro'])
    expect(nameKey('Gonçalo')).toBe('goncalo')
    expect(nameKey('Mateus')).not.toBe(nameKey('Matheus'))
  })
  it('permite apenas nomes simples, incluindo letras acentuadas',()=>{
    for(const name of ['João','Francisco','Álvaro','André'])expect(isSimpleName(name)).toBe(true)
    for(const name of ['João Pedro','João-Pedro','João\tPedro','João\nPedro','João\u00a0Pedro',"D'Artagnan",'João1','João\n','']) {
      expect(isSimpleName(name)).toBe(false)
      if(name!=='João\n')expect(()=>validate({name,meaning:'',origin:'',notes:''})).toThrow()
    }
  })
  it('rejeita caracteres que não podem compor nomes',()=>{
    for(const name of ['Ana/João','João 1','-Pedro','A  -B'])expect(()=>validate({name,meaning:'',origin:'',notes:''})).toThrow()
  })
})
