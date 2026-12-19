import 'fake-indexeddb/auto'
import {it,expect} from 'vitest'
import {enqueue,loadQueue,migrateLegacyReviews,acknowledge,saveBase,loadBase,restoreReviewBackup,makeReview} from '../src/offline'
import type {NameRecord} from '../src/domain'
const n:NameRecord={id:'n1',name:'Abel',nameKey:'abel',meaning:'',origin:'',notes:'',status:'pending',createdBy:'m',createdAt:10,updatedAt:11,revision:'10:123456789',history:[]}
it('migra a fila IndexedDB original uma única vez, preserva a origem e permite recuperação de backup',async()=>{
 const old='firebase-test:m',current='supabase:test:m'
 const r=makeReview(n,'m','mother','approve','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1000)
 await enqueue(old,r)
 expect(await migrateLegacyReviews(current,old,'m','mother')).toBe(1)
 expect(await loadQueue(current)).toEqual([r])
 expect(await loadQueue(old)).toEqual([r])
 const checkpoint={version:2 as const,cursor:42,fullAt:1000,lastSyncAt:2000}
 await saveBase(current,{role:'mother',names:[n],savedAt:2000,checkpoint})
 expect((await loadBase(current))?.checkpoint).toEqual(checkpoint)
 await acknowledge(current,[r.id])
 expect(await migrateLegacyReviews(current,old,'m','mother')).toBe(0)
 expect(await loadQueue(current)).toEqual([])
 expect(await loadQueue(old)).toEqual([r])
 await restoreReviewBackup(current,{version:1,identity:'m',role:'mother',reviews:[r]},'m','mother')
 expect(await loadQueue(current)).toHaveLength(1)
 await restoreReviewBackup(current,{version:1,identity:'m',role:'mother',reviews:[r]},'m','mother')
 expect(await loadQueue(current)).toHaveLength(1)
})
