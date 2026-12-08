import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth, signInAnonymously } from 'firebase/auth'
import { getDatabase } from 'firebase/database'

// 1. Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyDC1Lgmn_O67HvUh5xTiB-tGV9h398pwUU", // <--- YAHAN NAYI KEY DAALNA
  authDomain: "saarthi-ai-d0847.firebaseapp.com",
  databaseURL: "https://saarthi-ai-d0847-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "saarthi-ai-d0847",
  storageBucket: "saarthi-ai-d0847.firebasestorage.app",
  messagingSenderId: "567125151809",
  appId: "1:567125151809:web:17665945277277938476c0"
};

// 2. Check if config exists (Safety check)
const requiredConfig = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'appId']
const missingConfig = requiredConfig.filter((key) => !firebaseConfig[key])

if (missingConfig.length > 0) {
  throw new Error(`Missing Firebase configuration: ${missingConfig.join(', ')}.`)
}

// 3. Initialize Firebase App (Singleton pattern taaki baar-baar init na ho)
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig)

// 4. Export Auth and Database instances
export const auth = getAuth(app)
export const database = getDatabase(app)

// 5. Anonymous Auth Logic (Taaki bina login ke bhi testing ho sake)
let anonymousSignInPromise

export async function ensureAnonymousSession() {
  await auth.authStateReady()
  if (auth.currentUser) return auth.currentUser

  if (!anonymousSignInPromise) {
    anonymousSignInPromise = signInAnonymously(auth)
      .then(({ user }) => user)
      .finally(() => {
        anonymousSignInPromise = undefined
      })
  }

  return anonymousSignInPromise
}