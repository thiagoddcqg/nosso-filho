import {describe,it,expect} from 'vitest'
import {nextStatus,canEditName,editDetailsOnly,canReview,canApprove,canReject,canDelete,canDefer,canReopen,initialReviewResolved,categories,defaultCategory,defaultPageSize,validPageSize,paginate,applyNameUpdates,inCategory,normalize,nameKey,validate,isSimpleName,filterNames,type NameRecord} from '../src/domain'
describe('fluxo de escolha',()=>{
  it('exige aprovação da mãe antes da decisão final',()=>{
    expect(()=>nextStatus('father','pending','approve')).toThrow()
    expect(()=>nextStatus('father','pending','reject')).toThrow()
    expect(canReject('father','pending')).toBe(false)
    expect(canApprove('father','pending')).toBe(false)
    expect(canReject('father','mother_approved')).toBe(true)
    expect(canApprove('father','mother_approved')).toBe(true)
    expect(nextStatus('mother','pending','approve')).toBe('mother_approved')
    expect(nextStatus('father','mother_approved','approve')).toBe('approved')
    expect(()=>nextStatus('mother','mother_approved','approve')).toThrow()
  })
  it('permite que apenas a mãe coloque um nome pendente em análise',()=>{
    expect(canDefer('mother','pending')).toBe(true)
    expect(canDefer('father','pending')).toBe(false)
    expect(nextStatus('mother','pending','defer')).toBe('in_analysis')
    expect(()=>nextStatus('father','pending','defer')).toThrow()
    for(const status of ['in_analysis','approved','mother_approved','rejected_mother','rejected_father'] as const){
      expect(()=>nextStatus('mother',status,'defer')).toThrow()
    }
  })
  it('permite rejeição pelo pai em análise sem liberar aprovação',()=>{
    expect(canReview('mother','in_analysis')).toBe(true)
    expect(canReview('father','in_analysis')).toBe(true)
    expect(canReject('father','in_analysis')).toBe(true)
    expect(canApprove('father','in_analysis')).toBe(false)
    expect(canApprove('mother','in_analysis')).toBe(true)
    expect(canReject('mother','in_analysis')).toBe(true)
    expect(nextStatus('father','in_analysis','reject')).toBe('rejected_father')
    expect(canReopen('mother','in_analysis')).toBe(true)
    expect(canReopen('father','in_analysis')).toBe(false)
    expect(canDelete('in_analysis')).toBe(false)
    expect(nextStatus('mother','in_analysis','approve')).toBe('mother_approved')
    expect(nextStatus('mother','in_analysis','reject')).toBe('rejected_mother')
    expect(nextStatus('mother','in_analysis','reopen')).toBe('pending')
    for(const action of ['approve','reopen','defer'] as const)expect(()=>nextStatus('father','in_analysis',action)).toThrow()
    expect(nextStatus('mother','in_analysis','edited')).toBe('in_analysis')
    expect(nextStatus('father','mother_approved','approve')).toBe('approved')
  })
  it('permite enriquecimento sem mudar a etapa de avaliação',()=>{
    expect(canEditName('mother','in_analysis')).toBe(true)
    expect(canEditName('father','in_analysis')).toBe(true)
    expect(nextStatus('father','in_analysis','edited')).toBe('in_analysis')
    for(const role of ['mother','father'] as const){
      expect(canEditName(role,'pending')).toBe(true)
      expect(nextStatus(role,'pending','edited')).toBe('pending')
      expect(canEditName(role,'approved')).toBe(true)
      expect(nextStatus(role,'approved','edited')).toBe('approved')
      expect(editDetailsOnly('approved')).toBe(true)
      expect(editDetailsOnly('in_analysis')).toBe(true)
      expect(editDetailsOnly('pending')).toBe(false)
      for(const status of ['mother_approved','rejected_mother','rejected_father'] as const){
        expect(canEditName(role,status)).toBe(false)
        expect(()=>nextStatus(role,status,'edited')).toThrow()
      }
    }
  })
  it('filtra nomes em análise sem contá-los como avaliações concluídas',()=>{
    expect(inCategory('in_analysis','in_analysis')).toBe(true)
    expect(inCategory('in_analysis','pending')).toBe(false)
    expect(inCategory('in_analysis','rejected')).toBe(false)
    expect(initialReviewResolved('pending')).toBe(false)
    expect(initialReviewResolved('in_analysis')).toBe(false)
    expect(initialReviewResolved('mother_approved')).toBe(true)
    expect(initialReviewResolved('approved')).toBe(true)
    expect(initialReviewResolved('rejected_mother')).toBe(true)
    expect(initialReviewResolved('rejected_father')).toBe(true)
    const records=[{name:'João',meaning:'',origin:'',notes:'',status:'in_analysis',createdAt:1},{name:'Gabriel',meaning:'',origin:'',notes:'',status:'pending',createdAt:2}] as NameRecord[]
    expect(filterNames(records,'','in_analysis','az').map(n=>n.name)).toEqual(['João'])
  })
  it('registra rejeição de cada perfil',()=>{
    expect(nextStatus('mother','pending','reject')).toBe('rejected_mother')
    expect(nextStatus('father','mother_approved','reject')).toBe('rejected_father')
  })
  it('reabre a primeira etapa e impede excluir nome aprovado',()=>{
    expect(nextStatus('father','approved','reopen')).toBe('pending')
    expect(nextStatus('mother','rejected_mother','reopen')).toBe('pending')
    expect(nextStatus('father','approved','edited')).toBe('approved')
    expect(()=>nextStatus('father','rejected_father','edited')).toThrow()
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

describe('sincronização e paginação da lista',()=>{
  const record=(id:string,name:string,status:NameRecord['status']='pending',updatedAt=1):NameRecord=>({
    id,name,nameKey:nameKey(name),meaning:'',origin:'',notes:'',status,updatedAt,createdAt:1,createdBy:'mother-test',history:[]
  })
  it('exibe Não analisados primeiro e Todos em seguida',()=>{
    expect(categories.map(c=>c.id)).toEqual(['pending','all','in_analysis','rejected','mother_approved','approved'])
  })
  it('abre a lista na etapa de avaliação de cada perfil',()=>{
    expect(defaultCategory('mother')).toBe('pending')
    expect(defaultCategory('father')).toBe('mother_approved')
  })
  it('remove imediatamente aprovados, rejeitados e em análise da lista de não analisados',()=>{
    const records=[record('a','Abel'),record('b','Bernardo'),record('c','Carlos'),record('d','Daniel'),record('e','Eduardo')]
    const after=applyNameUpdates(records,[
      {id:'a',record:record('a','Abel','mother_approved',2)},
      {id:'b',record:record('b','Bernardo','rejected_mother',2)},
      {id:'c',record:record('c','Carlos','in_analysis',2)}
    ])
    expect(filterNames(after,'','pending','az').map(n=>n.id)).toEqual(['d','e'])
    expect(filterNames(after,'','mother_approved','az').map(n=>n.id)).toEqual(['a'])
    expect(filterNames(after,'','rejected','az').map(n=>n.id)).toEqual(['b'])
    expect(filterNames(after,'','in_analysis','az').map(n=>n.id)).toEqual(['c'])
    expect(filterNames(after,'','all','az')).toHaveLength(5)
  })
  it('preenche a página com o próximo nome após uma avaliação',()=>{
    const names=[record('a','Abel'),record('b','Bernardo'),record('c','Carlos'),record('d','Daniel')]
    expect(paginate(filterNames(names,'','pending','az'),1,2).items.map(n=>n.id)).toEqual(['a','b'])
    const after=applyNameUpdates(names,[{id:'a',record:record('a','Abel','mother_approved',2)}])
    expect(paginate(filterNames(after,'','pending','az'),1,2).items.map(n=>n.id)).toEqual(['b','c'])
    const remaining=applyNameUpdates(after,[{id:'c',record:null},{id:'d',record:null}])
    const page=paginate(filterNames(remaining,'','pending','az'),2,2)
    expect(page.page).toBe(1);expect(page.pages).toBe(1);expect(page.items.map(n=>n.id)).toEqual(['b'])
  })
  it('reconcilia cadastros, edições, reaberturas e exclusões, ignorando versões antigas',()=>{
    const initial=[record('a','Abel','approved',3)]
    const stale=record('a','Abel','mother_approved',2)
    expect(applyNameUpdates(initial,[{id:'a',record:stale}])[0].status).toBe('approved')
    let current=applyNameUpdates(initial,[{id:'b',record:record('b','Bernardo')}])
    current=applyNameUpdates(current,[{id:'b',record:record('b','Bruno','pending',2)},{id:'a',record:record('a','Abel','pending',4)}])
    expect(filterNames(current,'','pending','az').map(n=>n.name)).toEqual(['Abel','Bruno'])
    current=applyNameUpdates(current,[{id:'b',record:null}])
    expect(current.map(n=>n.name)).toEqual(['Abel'])
  })
  it('aceita quantidade personalizada e calcula primeira, última e página vazia corretamente',()=>{
    expect(defaultPageSize).toBe(20)
    expect(validPageSize('37')).toBe(37)
    for(const invalid of [0,-1,501,2.5,'','abc',null,undefined,true])expect(validPageSize(invalid)).toBeNull()
    const items=Array.from({length:846},(_,i)=>i+1)
    const first=paginate(items,1,37),last=paginate(items,99,37)
    expect(first).toMatchObject({page:1,pages:23,start:1,end:37})
    expect(last).toMatchObject({page:23,pages:23,start:815,end:846})
    expect(last.items).toHaveLength(32)
    expect(paginate([],3,20)).toEqual({page:1,pages:1,start:0,end:0,items:[]})
  })
})
