// Sign-in: Firebase Authentication (firebase mode) or a simple demo token (demo mode).
import { S } from './state.js';

const FB_VERSION = '10.12.2';
const TOKEN_KEY = 'skillsync_demo_token';
let fb = null;

export async function initAuth() {
  if (S.cfg.mode !== 'firebase') return;
  const cfg = S.cfg.firebase;
  if (!cfg || !cfg.apiKey || !cfg.projectId) {
    throw new Error('Firebase web settings are missing. Fill FIREBASE_API_KEY, FIREBASE_AUTH_DOMAIN, FIREBASE_PROJECT_ID ... in backend/.env and restart the server.');
  }
  const base = `https://www.gstatic.com/firebasejs/${FB_VERSION}`;
  const appMod = await import(`${base}/firebase-app.js`);
  const authMod = await import(`${base}/firebase-auth.js`);
  fb = { m: authMod, auth: authMod.getAuth(appMod.initializeApp(cfg)) };
}

export async function getToken() {
  if (S.cfg && S.cfg.mode === 'firebase') {
    const u = fb && fb.auth.currentUser;
    return u ? u.getIdToken() : null;           // Firebase refreshes it automatically
  }
  return sessionStorage.getItem(TOKEN_KEY);
}

export const setDemoToken = t => sessionStorage.setItem(TOKEN_KEY, t);
export const clearDemoToken = () => sessionStorage.removeItem(TOKEN_KEY);

export function waitForFirebaseUser() {
  return new Promise(resolve => {
    const off = fb.m.onAuthStateChanged(fb.auth, u => { off(); resolve(u); });
  });
}
export const firebaseSignIn = (email, pw) => fb.m.signInWithEmailAndPassword(fb.auth, email, pw);
export const firebaseSignUp = (email, pw) => fb.m.createUserWithEmailAndPassword(fb.auth, email, pw);
export const firebaseSignOut = () => fb.m.signOut(fb.auth);
export const firebaseReset = email => fb.m.sendPasswordResetEmail(fb.auth, email);

export function friendlyAuthError(e) {
  const map = {
    'auth/invalid-credential': 'Wrong e-mail or password.',
    'auth/wrong-password': 'Wrong e-mail or password.',
    'auth/user-not-found': 'No account with this e-mail. Use "Create account".',
    'auth/email-already-in-use': 'This e-mail already has an account. Try signing in.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/invalid-email': 'Please enter a valid e-mail address.',
    'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.',
    'auth/operation-not-allowed': 'Enable "Email/Password" in Firebase Console > Authentication > Sign-in method.',
  };
  return map[e.code] || e.message || 'Sign-in failed';
}
