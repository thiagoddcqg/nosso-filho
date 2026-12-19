import {it,expect} from 'vitest'
import {confirmedSnapshotMode} from '../src/confirmedSnapshots'
it('ignora cache e gravação provisória, reconcilia deleções e segue incrementalmente',()=>{
  const mode=confirmedSnapshotMode(),confirmed={fromCache:false,hasPendingWrites:false}
  expect(mode({fromCache:true,hasPendingWrites:false})).toBe('wait')
  expect(mode(confirmed)).toBe('replace')
  expect(mode(confirmed)).toBe('incremental')
  expect(mode({fromCache:false,hasPendingWrites:true})).toBe('wait')
  expect(mode(confirmed)).toBe('replace')
  expect(mode(confirmed)).toBe('incremental')
  expect(mode({fromCache:true,hasPendingWrites:false})).toBe('wait')
  expect(mode(confirmed)).toBe('replace')
})
