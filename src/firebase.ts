import { initializeApp, type FirebaseOptions } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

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
export const db = app ? getFirestore(app) : null
export const provider = new GoogleAuthProvider()
provider.setCustomParameters({ prompt: 'select_account' })
