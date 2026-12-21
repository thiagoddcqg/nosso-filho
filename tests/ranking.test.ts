import {describe,it,expect} from 'vitest'
import {rankingOrder,moveRank,canConfirmRanking,canProposeRanking,rankingPreview,sortByRanking,rankTier,type RankingSnapshot} from '../src/ranking'
import {paginate} from '../src/domain'
const empty:RankingSnapshot={revision:0,candidates:[{id:'v',name:'Victor'},{id:'m',name:'Miguel'},{id:'j',name:'João'}],candidateToken:'token',order:[],proposedBy:null,proposedAt:null,approvedBy:null,approvedAt:null,stale:false}
const proposed:RankingSnapshot={...empty,revision:1,order:['m','j','v'],proposedBy:'father',proposedAt:1}
describe('ranking dos nomes aprovados',()=>{
  it('inclui todos os candidatos e move posições sem modificar a ordem de origem',()=>{
    const order=rankingOrder(empty)
    expect(order).toEqual(['v','m','j'])
    expect(moveRank(order,2,0)).toEqual(['j','v','m'])
    expect(order).toEqual(['v','m','j'])
    expect(moveRank(order,1,-1)).toEqual(order)
    expect(canProposeRanking(empty,order)).toBe(true)
    expect(canProposeRanking(empty,['v','v','j'])).toBe(false)
  })
  it('não permite confirmar a própria proposta ou confirmar uma ordem alterada',()=>{
    expect(canConfirmRanking(proposed,'father',proposed.order)).toBe(false)
    expect(canConfirmRanking(proposed,'mother',proposed.order)).toBe(true)
    const alternative=moveRank(proposed.order,2,0)
    expect(canConfirmRanking(proposed,'mother',alternative)).toBe(false)
    expect(canProposeRanking(proposed,alternative)).toBe(true)
    expect(canProposeRanking(proposed,proposed.order)).toBe(false)
    expect(canConfirmRanking({...proposed,approvedBy:'mother'},'mother',proposed.order)).toBe(false)
  })
  it('reconcilia a lista desatualizada e exige nova proposta mesmo com a mesma ordem',()=>{
    const stale:RankingSnapshot={...proposed,stale:true,candidates:[{id:'v',name:'Victor'},{id:'j',name:'João'},{id:'r',name:'Rafael'}]}
    expect(rankingOrder(stale)).toEqual(['j','v','r'])
    expect(canProposeRanking(stale,rankingOrder(stale))).toBe(true)
    expect(canConfirmRanking(stale,'mother',rankingOrder(stale))).toBe(false)
    expect(canProposeRanking({...proposed,stale:true},proposed.order)).toBe(true)
    expect(canProposeRanking({...proposed,candidates:[]},[])).toBe(false)
  })
})

describe('ordenação principal pelo ranking compartilhado',()=>{
  const ids=empty.candidates.map(n=>n.id)
  const confirmed={...proposed,approvedBy:'mother' as const,approvedAt:2}
  it('ordena pela proposta antes da confirmação e marca o estado separadamente',()=>{
    const preview=rankingPreview(proposed,ids)
    expect(preview.kind).toBe('proposed')
    expect(sortByRanking([...empty.candidates].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')),preview.positions).map(n=>n.id)).toEqual(['m','j','v'])
    expect(preview.positions.get('m')).toBe(1)
  })
  it('preserva as posições globais mesmo depois de filtrar ou paginar a lista',()=>{
    const preview=rankingPreview(confirmed,ids)
    expect(preview.kind).toBe('confirmed')
    const filtered=sortByRanking(empty.candidates.filter(n=>n.id!=='m'),preview.positions)
    expect(filtered.map(n=>[n.id,preview.positions.get(n.id)])).toEqual([['j',2],['v',3]])
    expect(paginate(filtered,2,1).items[0].id).toBe('v')
    expect(rankTier(preview.positions.get('v')!)).toBe('bronze')
  })
  it('mantém a ordem original sem proposta, acesso ou quando a lista mudou',()=>{
    const alphabetical=[{id:'j'},{id:'m'},{id:'v'}]
    for(const snapshot of [null,empty,{...confirmed,stale:true},{...confirmed,order:['j','j','v']}]){
      const preview=rankingPreview(snapshot,ids)
      expect(preview.positions.size).toBe(0)
      expect(sortByRanking(alphabetical,preview.positions)).toEqual(alphabetical)
    }
    expect(rankingPreview(confirmed,['j','v','r']).kind).toBe('stale')
    expect(rankingPreview(confirmed,['j','v']).positions.size).toBe(0)
    expect(rankingPreview(confirmed,['j','v','m','r']).positions.size).toBe(0)
    expect(rankingPreview(null,ids).kind).toBe('unavailable')
    expect(rankingPreview(empty,ids).kind).toBe('none')
  })
  it('diferencia visualmente apenas as três primeiras posições',()=>{
    expect([1,2,3,4,0].map(rankTier)).toEqual(['gold','silver','bronze',undefined,undefined])
  })
})
