import {it,expect} from 'vitest'
import {summarizeLovePeriod} from '../src/loveSummary'
const summary={total:7,undated:2,days:[{day:'2026-12-19',count:1},{day:'2026-12-21',count:2},{day:'2026-12-29',count:2}],asOf:Date.now()}
it('agrega apenas as datas da marcação no intervalo escolhido, inclusive dias sem favoritas',()=>{
  const result=summarizeLovePeriod(summary,'2026-12-21',7)
  expect(result.rows).toHaveLength(7)
  expect(result.rows.at(-2)?.count).toBe(0)
  expect(result.selected).toBe(2)
  expect(result.period).toBe(3)
  expect(summarizeLovePeriod(summary,'2026-12-29',7).period).toBe(2)
  expect(summarizeLovePeriod(summary,'2026-12-29',30).period).toBe(5)
})
