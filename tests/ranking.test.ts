import {describe,it,expect} from 'vitest'
import {rankingOrder,moveRank,canConfirmRanking,canProposeRanking,type RankingSnapshot} from '../src/ranking'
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
