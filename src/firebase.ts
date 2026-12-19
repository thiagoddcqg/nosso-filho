import { initializeApp, type FirebaseOptions } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, terminate, clearIndexedDbPersistence } from 'firebase/firestore'

let config: FirebaseOptions | null = null
try {
  const raw = import.meta.env.VITE_FIREBASE_CONFIG
  if (raw) {
    const parsed = JSON.parse(raw)
    if (parsed.apiKey && parsed.authDomain && parsed.projectId && parsed.appId &&
      !JSON.stringify(parsed).includes('SUBSTITUA') && !JSON.stringify(parsed).includes('SEU-PROJETO')) config = parsed
  }
} catch { /* The setup screen handles absent or invalid JSON. */ }
const app = config ? initializeApp(config) : null
export const auth = app ? getAuth(app) : null
const cacheKey='nf-trusted-cache'
export const trustedCache=(()=>{try{return localStorage.getItem(cacheKey)==='on'}catch{return false}})()
export const db=app?(trustedCache?initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})}):getFirestore(app)):null
export async function configureTrustedCache(enabled:boolean){
  // A preferência só é ativada mediante consentimento em dispositivo pessoal.
  if(enabled){localStorage.setItem(cacheKey,'on');return}
  localStorage.removeItem(cacheKey)
  if(db){await terminate(db);await clearIndexedDbPersistence(db)}
}
export const provider = new GoogleAuthProvider()
provider.setCustomParameters({ prompt: 'select_account' })
