import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  Unsubscribe,
} from 'firebase/firestore';
import { CandidateProfile, GermanLevel, WorkMode } from './types';

interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

const localConfigModules = import.meta.glob<{ default: FirebaseAppletConfig }>(
  '../firebase-applet-config.json',
  { eager: true },
);
const localConfig = localConfigModules['../firebase-applet-config.json']?.default;

const firebaseConfig: FirebaseAppletConfig = {
  apiKey: localConfig?.apiKey || import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: localConfig?.authDomain || import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: localConfig?.projectId || import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: localConfig?.storageBucket || import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId:
    localConfig?.messagingSenderId || import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: localConfig?.appId || import.meta.env.VITE_FIREBASE_APP_ID || '',
  firestoreDatabaseId:
    localConfig?.firestoreDatabaseId || import.meta.env.VITE_FIREBASE_DATABASE_ID || '(default)',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

const app = isFirebaseConfigured ? initializeApp(firebaseConfig) : null;
export const db = app ? getFirestore(app, firebaseConfig.firestoreDatabaseId || '(default)') : null;
export const auth = app ? getAuth(app) : null;

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/presentations',
  'https://www.googleapis.com/auth/documents',
];

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const workspaceGoogleProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  workspaceGoogleProvider.addScope(scope);
}
workspaceGoogleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory cache ONLY for Google Workspace OAuth access token (never localStorage/sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;
let isSigningInWorkspace = false;

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface StoredCvMetadata {
  cvFileName: string;
  cvMimeType: string;
  cvUploadedAt: string;
}

export interface StoredPrivateCvProfile extends CandidateProfile {
  cvFileName: string;
  cvMimeType: string;
  cvUploadedAt: string;
}

const VALID_GERMAN_LEVELS: GermanLevel[] = [
  'None (English Only)',
  'A2',
  'B1',
  'B2',
  'C1',
  'Native',
];

const VALID_WORK_MODES: WorkMode[] = ['Remote', 'Hybrid', 'On-site'];

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, maxLen);
}

function cleanStringList(val: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of val) {
    const cleaned = cleanStr(item, maxItemLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Sanitizes and enforces all firebase-blueprint.json & firestore.rules volumetric bounds
 * before writing a user's private CV profile to Firestore.
 */
export function buildSafeCvProfilePayload(
  uid: string,
  profile: CandidateProfile,
  meta: StoredCvMetadata,
) {
  const germanLevel: GermanLevel = VALID_GERMAN_LEVELS.includes(profile.germanLevel)
    ? profile.germanLevel
    : 'None (English Only)';

  const workModes = cleanStringList(profile.preferredWorkModes, 3, 20).filter((m): m is WorkMode =>
    VALID_WORK_MODES.includes(m as WorkMode),
  );

  return {
    ownerId: uid,
    fullName: cleanStr(profile.fullName, 120, 'Candidate') || 'Candidate',
    headline: cleanStr(profile.headline, 200),
    email: cleanStr(profile.email, 160),
    phone: cleanStr(profile.phone, 40),
    currentLocation: cleanStr(profile.currentLocation, 140),
    linkedinUrl: cleanStr(profile.linkedinUrl, 300),
    cvFileName: cleanStr(meta.cvFileName, 180),
    cvMimeType: cleanStr(meta.cvMimeType, 80),
    cvUploadedAt: cleanStr(meta.cvUploadedAt, 64),
    masterResume: cleanStr(profile.masterResume, 60000),
    skills: cleanStringList(profile.skills, 50, 60),
    targetRoles: cleanStringList(profile.targetRoles, 15, 100),
    targetCities: cleanStringList(profile.targetCities, 15, 60),
    preferredWorkModes: workModes.length > 0 ? workModes : ['Hybrid', 'Remote'],
    yearsExperience: clampInt(profile.yearsExperience, 0, 60, 5),
    germanLevel,
    needsVisaSponsorship: Boolean(profile.needsVisaSponsorship),
    minSalaryEur: clampInt(profile.minSalaryEur, 0, 1000000, 90000),
    cultureWeights: {
      workLifeBalance: clampInt(profile.cultureWeights?.workLifeBalance, 1, 5, 4),
      englishCulture: clampInt(profile.cultureWeights?.englishCulture, 1, 5, 5),
      flatHierarchy: clampInt(profile.cultureWeights?.flatHierarchy, 1, 5, 4),
      remoteFlexibility: clampInt(profile.cultureWeights?.remoteFlexibility, 1, 5, 4),
      engineeringExcellence: clampInt(profile.cultureWeights?.engineeringExcellence, 1, 5, 5),
      visaRelocationSupport: clampInt(profile.cultureWeights?.visaRelocationSupport, 1, 5, 5),
    },
  };
}

export async function signInWithGoogle(): Promise<User> {
  if (!auth || !db) {
    throw new Error(
      'Firebase is not configured in this environment. Add firebase-applet-config.json or VITE_FIREBASE_* environment variables to enable Google Sign-In.',
    );
  }
  const result = await signInWithPopup(auth, googleProvider);
  await ensureUserAccountDoc(result.user);
  return result.user;
}

/**
 * Signs in with Google requesting Google Slides & Google Docs Workspace scopes
 * and caches the returned OAuth access token strictly in memory.
 */
export async function signInForWorkspaceExport(): Promise<{ user: User; accessToken: string }> {
  if (!auth) {
    throw new Error(
      'Google sign-in is not configured in this environment. Please verify Firebase configuration.',
    );
  }
  isSigningInWorkspace = true;
  try {
    const result = await signInWithPopup(auth, workspaceGoogleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Workspace access token. Please try signing in again.');
    }
    cachedWorkspaceAccessToken = credential.accessToken;
    if (db) {
      await ensureUserAccountDoc(result.user).catch(() => {
        // Non-blocking if Firestore rules/doc aren't needed for Workspace export
      });
    }
    return { user: result.user, accessToken: cachedWorkspaceAccessToken };
  } finally {
    isSigningInWorkspace = false;
  }
}

export async function signOutGoogle(): Promise<void> {
  cachedWorkspaceAccessToken = null;
  if (!auth) return;
  await signOut(auth);
}

export function subscribeAuthState(callback: (user: User | null) => void): Unsubscribe {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, (user) => {
    if (!user && !isSigningInWorkspace) {
      cachedWorkspaceAccessToken = null;
    }
    callback(user);
  });
}

export async function ensureUserAccountDoc(user: User): Promise<void> {
  if (!db) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = cleanStr(user.displayName || user.email || 'User', 120, 'User');
    const photoUrl = cleanStr(user.photoURL || '', 512);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        photoUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        photoUrl,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserCvProfile(
  user: User,
  profile: CandidateProfile,
  meta: StoredCvMetadata,
): Promise<void> {
  if (!db) {
    throw new Error('Firebase Firestore is not configured in this environment.');
  }
  await ensureUserAccountDoc(user);
  const path = `users/${user.uid}/cvProfiles/default`;
  const ref = doc(db, 'users', user.uid, 'cvProfiles', 'default');
  const payload = buildSafeCvProfilePayload(user.uid, profile, meta);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerId: _ignoredOwner, ...updatableFields } = payload;
      await updateDoc(ref, {
        ...updatableFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserCvProfile(uid: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/cvProfiles/default`;
  const ref = doc(db, 'users', uid, 'cvProfiles', 'default');
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserCvProfile(
  user: User,
  onData: (profile: StoredPrivateCvProfile | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  if (!db) {
    onData(null);
    return () => {};
  }
  const path = `users/${user.uid}/cvProfiles/default`;
  const ref = doc(db, 'users', user.uid, 'cvProfiles', 'default');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        fullName: cleanStr(d.fullName, 120, user.displayName || 'Candidate'),
        headline: cleanStr(d.headline, 200),
        email: cleanStr(d.email, 160, user.email || ''),
        phone: cleanStr(d.phone, 40),
        currentLocation: cleanStr(d.currentLocation, 140),
        linkedinUrl: cleanStr(d.linkedinUrl, 300),
        resumePdfUrl: '',
        avatarUrl: cleanStr(user.photoURL || '', 512),
        masterResume: cleanStr(d.masterResume, 60000),
        skills: cleanStringList(d.skills, 50, 60),
        targetRoles: cleanStringList(d.targetRoles, 15, 100),
        targetCities: cleanStringList(d.targetCities, 15, 60),
        preferredWorkModes: (Array.isArray(d.preferredWorkModes) && d.preferredWorkModes.length > 0
          ? d.preferredWorkModes
          : ['Hybrid', 'Remote']) as WorkMode[],
        yearsExperience: clampInt(d.yearsExperience, 0, 60, 5),
        germanLevel: VALID_GERMAN_LEVELS.includes(d.germanLevel)
          ? d.germanLevel
          : 'None (English Only)',
        needsVisaSponsorship: Boolean(d.needsVisaSponsorship),
        minSalaryEur: clampInt(d.minSalaryEur, 0, 1000000, 90000),
        cultureWeights: {
          workLifeBalance: clampInt(d.cultureWeights?.workLifeBalance, 1, 5, 4),
          englishCulture: clampInt(d.cultureWeights?.englishCulture, 1, 5, 5),
          flatHierarchy: clampInt(d.cultureWeights?.flatHierarchy, 1, 5, 4),
          remoteFlexibility: clampInt(d.cultureWeights?.remoteFlexibility, 1, 5, 4),
          engineeringExcellence: clampInt(d.cultureWeights?.engineeringExcellence, 1, 5, 5),
          visaRelocationSupport: clampInt(d.cultureWeights?.visaRelocationSupport, 1, 5, 5),
        },
        cvFileName: cleanStr(d.cvFileName, 180),
        cvMimeType: cleanStr(d.cvMimeType, 80),
        cvUploadedAt: cleanStr(d.cvUploadedAt, 64),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    },
  );
}
