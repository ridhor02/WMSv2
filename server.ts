import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express, type Request, type Response } from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  Behavior,
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Cost, performance & security controls for Live AI Inspection
const MAX_CONCURRENT_SESSIONS_PER_USER = 1;
const MIN_FRAME_INTERVAL_MS = 900; // Enforce max ~1 FPS
const MAX_FRAME_BASE64_BYTES = 700 * 1024; // ~700KB max encoded JPEG string
const SESSION_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes max session lifetime
const IDLE_TIMEOUT_MS = 90 * 1000; // 90 seconds max idle without frames while running
const GEMINI_SETUP_TIMEOUT_MS = 15 * 1000; // 15 seconds max wait for Gemini Live setupComplete
const GEMINI_RESPONSE_TIMEOUT_MS = 25 * 1000; // 25 seconds max wait for Gemini response after sending frames
const ACTIVE_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours max active login session age
const LIVE_MODEL = (process.env.GEMINI_LIVE_MODEL || 'gemini-4-live').trim();
const LIVE_API_VERSION = 'v1beta';
const ANALYST_MODEL = 'gemini-4-hydrogen';

export const INSPECTION_ZONES_SERVER = [
  'FRONT_BODY',
  'LEFT_BODY',
  'RIGHT_BODY',
  'REAR_BODY',
  'VALVE',
  'SHOULDER_AND_MARKINGS',
] as const;

const FORBIDDEN_IMAGE_KEYS = new Set([
  'photoUrl',
  'imageBase64',
  'frameBase64',
  'frameData',
  'videoUrl',
  'snapshot',
  'imageData',
  'blob',
  'dataUrl',
]);

interface FirebaseConfigFile {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseConfigFile {
  try {
    const configPath = path.join(__dirname, 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf-8');
    return JSON.parse(raw) as FirebaseConfigFile;
  } catch {
    return {};
  }
}

const FIREBASE_CFG = loadFirebaseConfig();

export const EXPECTED_FIREBASE_PROJECT_ID =
  FIREBASE_CFG.projectId || 'dynamic-anthem-18kj5';
export const EXPECTED_FIRESTORE_DATABASE_ID =
  FIREBASE_CFG.firestoreDatabaseId || 'ai-studio-cylinderinventor-4c335ef9-62ce-4f51-b5c2-d434b115c212';

export interface VerifiedFirebaseTokenUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  disabled?: boolean;
  role?: string;
  authMethod?: 'FIREBASE_ID_TOKEN' | 'FIRESTORE_ACTIVE_SESSION';
}

export interface LiveInspectionAuthPayload {
  firebaseIdToken?: string;
  sessionId?: string;
  username?: string;
}

export interface BackendDeps {
  firebaseApiKey: string;
  firebaseProjectId: string;
  firestoreDatabaseId: string;
  verifyIdTokenFn?: (idToken: string) => Promise<VerifiedFirebaseTokenUser>;
  verifyActiveSessionFn?: (
    sessionId: string,
    username?: string
  ) => Promise<VerifiedFirebaseTokenUser>;
  probeAuthRestFn?: () => Promise<{ reachable: boolean; statusCode: string }>;
}

export class HttpApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function decodeJwtClaimsUnsafe(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const json = Buffer.from(base64 + pad, 'base64').toString('utf-8');
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Verifies a Firebase ID Token through the official Firebase Auth REST API (`accounts:lookup`)
 * without requiring Firebase Admin SDK or service account IAM privileges (Starter Tier compatible).
 */
export async function verifyIdTokenViaFirebaseRest(
  idToken: string,
  firebaseApiKey: string,
  expectedProjectId: string = EXPECTED_FIREBASE_PROJECT_ID
): Promise<VerifiedFirebaseTokenUser> {
  const token = (idToken || '').trim();
  if (!token) {
    throw new HttpApiError(401, 'Token autentikasi Firebase (Bearer ID Token) wajib disertakan.', 'UNAUTHENTICATED');
  }
  if (!firebaseApiKey) {
    throw new HttpApiError(500, 'Konfigurasi Firebase API Key tidak tersedia untuk verifikasi token.', 'AUTH_CONFIG_MISSING');
  }

  // Validate basic JWT project/issuer structure before contacting Identity Toolkit
  const claims = decodeJwtClaimsUnsafe(token);
  if (!claims || typeof claims.sub !== 'string' || !claims.sub.trim()) {
    throw new HttpApiError(401, 'Format Token autentikasi Firebase tidak valid.', 'INVALID_ID_TOKEN');
  }
  if (claims.aud !== expectedProjectId || claims.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new HttpApiError(401, 'Token Firebase tidak berasal dari project yang diizinkan.', 'TOKEN_PROJECT_MISMATCH');
  }
  if (typeof claims.exp === 'number' && claims.exp * 1000 <= Date.now()) {
    throw new HttpApiError(401, 'Token autentikasi Firebase telah kedaluwarsa. Silakan login ulang.', 'TOKEN_EXPIRED');
  }

  const lookupUrl = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`;
  let res: globalThis.Response;
  try {
    res = await fetch(lookupUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
    });
  } catch (networkErr: unknown) {
    throw new HttpApiError(
      503,
      `Gagal menghubungi Firebase Auth verification service: ${networkErr instanceof Error ? networkErr.message : String(networkErr)}`,
      'AUTH_REST_UNAVAILABLE'
    );
  }

  const payload = (await res.json().catch(() => ({}))) as {
    users?: Array<{
      localId?: string;
      email?: string;
      emailVerified?: boolean;
      displayName?: string;
      disabled?: boolean;
    }>;
    error?: { message?: string };
  };

  if (!res.ok || !Array.isArray(payload.users) || payload.users.length === 0) {
    throw new HttpApiError(
      401,
      'Token autentikasi Firebase tidak valid, kedaluwarsa, atau telah dicabut.',
      'INVALID_ID_TOKEN'
    );
  }

  const user = payload.users[0];
  if (!user.localId || user.localId !== claims.sub) {
    throw new HttpApiError(401, 'Identitas pengguna pada token Firebase tidak cocok.', 'INVALID_TOKEN_UID');
  }
  if (user.disabled === true) {
    throw new HttpApiError(403, 'Akun Firebase Anda sedang dinonaktifkan.', 'ACCOUNT_DISABLED');
  }

  return {
    uid: user.localId,
    email: String(user.email || ''),
    emailVerified: Boolean(user.emailVerified),
    displayName: typeof user.displayName === 'string' ? user.displayName : undefined,
    disabled: Boolean(user.disabled),
  };
}

export async function probeFirebaseAuthRestService(firebaseApiKey: string): Promise<{
  reachable: boolean;
  statusCode: string;
}> {
  if (!firebaseApiKey) {
    return { reachable: false, statusCode: 'API_KEY_MISSING' };
  }
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: '__diag_probe__' }),
      }
    );
    const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    const errMsg = String(data?.error?.message || '');
    // Expected 400 INVALID_ID_TOKEN confirms Identity Toolkit REST API is reachable and API key is valid
    if (res.status === 400 && (errMsg.includes('INVALID_ID_TOKEN') || errMsg.includes('TOO_MANY_ATTEMPTS'))) {
      return { reachable: true, statusCode: 'REST_VERIFIER_READY' };
    }
    if (res.ok) {
      return { reachable: true, statusCode: 'REST_VERIFIER_READY' };
    }
    return { reachable: false, statusCode: errMsg || `HTTP_${res.status}` };
  } catch {
    return { reachable: false, statusCode: 'NETWORK_ERROR' };
  }
}

export function initStarterTierDeps(): BackendDeps {
  const projectId = (FIREBASE_CFG.projectId || EXPECTED_FIREBASE_PROJECT_ID).trim();
  const dbId = (FIREBASE_CFG.firestoreDatabaseId || EXPECTED_FIRESTORE_DATABASE_ID).trim();
  const apiKey = (FIREBASE_CFG.apiKey || '').trim();

  if (!projectId || !dbId || projectId === dbId) {
    throw new Error(
      `Invalid Firebase configuration: projectId "${projectId}" and firestoreDatabaseId "${dbId}" must both be defined and distinct.`
    );
  }

  return {
    firebaseApiKey: apiKey,
    firebaseProjectId: projectId,
    firestoreDatabaseId: dbId,
  };
}

export function removeUndefinedDeep<T>(obj: T): T {
  if (obj === null || obj === undefined || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => removeUndefinedDeep(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = removeUndefinedDeep(v);
    }
  }
  return out as T;
}

export function assertNoForbiddenImagePayload(input: unknown): void {
  if (input === null || input === undefined) return;
  if (typeof input === 'string') {
    if (input.trim().toLowerCase().startsWith('data:image/')) {
      throw new HttpApiError(
        400,
        'Kebijakan Keamanan: Payload inspeksi dilarang mengandung data gambar/base64.',
        'FORBIDDEN_IMAGE_DATA'
      );
    }
    return;
  }
  if (typeof input !== 'object') return;
  if (Array.isArray(input)) {
    for (const item of input) assertNoForbiddenImagePayload(item);
    return;
  }
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_IMAGE_KEYS.has(key) && val !== undefined && val !== null && val !== '') {
      throw new HttpApiError(
        400,
        `Kebijakan Keamanan: Field terlarang '${key}' tidak diizinkan pada metadata inspeksi.`,
        'FORBIDDEN_IMAGE_FIELD'
      );
    }
    assertNoForbiddenImagePayload(val);
  }
}

export function stripForbiddenImageKeysServer<T>(input: T): T {
  if (input === null || typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map((item) => stripForbiddenImageKeysServer(item)) as unknown as T;
  }
  const output: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_IMAGE_KEYS.has(key) || val === undefined) continue;
    output[key] = stripForbiddenImageKeysServer(val);
  }
  return output as T;
}

function getAllowedOrigins(hostHeader?: string): Set<string> {
  const allowed = new Set<string>([
    'http://localhost:3000',
    'https://localhost:3000',
    'http://localhost',
    'https://localhost',
    'http://127.0.0.1:3000',
    'https://127.0.0.1:3000',
    'capacitor://localhost',
    'ionic://localhost',
  ]);

  const addOrigin = (raw?: string) => {
    if (!raw) return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      allowed.add(parsed.origin);
    } catch {
      if (/^[a-z]+:\/\/[^/]+$/i.test(trimmed)) {
        allowed.add(trimmed.toLowerCase());
      }
    }
  };

  addOrigin(process.env.APP_URL);
  if (process.env.ALLOWED_ORIGINS) {
    for (const entry of process.env.ALLOWED_ORIGINS.split(',')) {
      addOrigin(entry);
    }
  }
  if (hostHeader) {
    addOrigin(`https://${hostHeader}`);
    addOrigin(`http://${hostHeader}`);
  }
  return allowed;
}

export function isAllowedWebSocketOrigin(originHeader: string | undefined, hostHeader?: string): boolean {
  if (!originHeader || !originHeader.trim()) return false;
  let normalized = '';
  try {
    normalized = new URL(originHeader.trim()).origin;
  } catch {
    normalized = originHeader.trim().toLowerCase();
  }
  const allowed = getAllowedOrigins(hostHeader);
  return allowed.has(normalized);
}

/**
 * Verifies the caller's Firebase ID Token using the injected test double or Firebase Auth REST API.
 */
export async function verifyFirebaseBearerToken(
  deps: BackendDeps,
  idToken: string | undefined
): Promise<VerifiedFirebaseTokenUser> {
  const token = (idToken || '').trim();
  if (!token) {
    throw new HttpApiError(401, 'Token autentikasi Firebase (Bearer ID Token) wajib disertakan.', 'UNAUTHENTICATED');
  }
  const verified = deps.verifyIdTokenFn
    ? await deps.verifyIdTokenFn(token)
    : await verifyIdTokenViaFirebaseRest(token, deps.firebaseApiKey, deps.firebaseProjectId);
  return {
    ...verified,
    authMethod: 'FIREBASE_ID_TOKEN',
  };
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies an active login session created by the application's existing username/password login
 * workflow against the production Firestore `users` collection via Starter-Tier REST `runQuery`
 * (read-only, zero Admin SDK, never trusting a bare client-supplied UID).
 */
export async function verifyActiveFirestoreSession(
  deps: BackendDeps,
  sessionIdRaw: string | undefined,
  usernameRaw?: string
): Promise<VerifiedFirebaseTokenUser> {
  const sessionId = (sessionIdRaw || '').trim();
  if (!sessionId || !/^ses_[a-zA-Z0-9_.-]{8,128}$/.test(sessionId)) {
    throw new HttpApiError(
      401,
      'Sesi login tidak valid atau telah berakhir. Silakan login ulang sebelum memulai Live AI Inspection.',
      'INVALID_SESSION'
    );
  }

  if (deps.verifyActiveSessionFn) {
    return deps.verifyActiveSessionFn(sessionId, usernameRaw);
  }

  if (!deps.firebaseApiKey || !deps.firebaseProjectId || !deps.firestoreDatabaseId) {
    throw new HttpApiError(
      500,
      'Konfigurasi Firebase tidak lengkap untuk verifikasi sesi aktif.',
      'AUTH_CONFIG_MISSING'
    );
  }

  const queryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    deps.firebaseProjectId
  )}/databases/${encodeURIComponent(deps.firestoreDatabaseId)}/documents:runQuery?key=${encodeURIComponent(
    deps.firebaseApiKey
  )}`;

  let res: globalThis.Response;
  try {
    res = await fetch(queryUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'users' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'activeSessionId' },
              op: 'EQUAL',
              value: { stringValue: sessionId },
            },
          },
          limit: 1,
        },
      }),
    });
  } catch (networkErr: unknown) {
    throw new HttpApiError(
      503,
      `Gagal memverifikasi sesi pengguna ke Firestore: ${
        networkErr instanceof Error ? networkErr.message : String(networkErr)
      }`,
      'AUTH_REST_UNAVAILABLE'
    );
  }

  if (!res.ok) {
    throw new HttpApiError(
      401,
      'Sesi autentikasi Firebase belum aktif atau tidak dapat diverifikasi. Silakan login ulang.',
      'FIREBASE_SESSION_UNAVAILABLE'
    );
  }

  const rows = (await res.json().catch(() => [])) as Array<{
    document?: {
      name?: string;
      fields?: Record<string, { stringValue?: string; booleanValue?: boolean }>;
    };
  }>;

  const matchedDoc = Array.isArray(rows) ? rows.find((r) => r?.document?.fields)?.document : undefined;
  if (!matchedDoc || !matchedDoc.fields) {
    throw new HttpApiError(
      401,
      'Sesi login Anda tidak ditemukan atau telah digantikan oleh login lain. Silakan login ulang.',
      'SESSION_EXPIRED'
    );
  }

  const fields = matchedDoc.fields;
  const storedSessionId = fields.activeSessionId?.stringValue || '';
  if (!storedSessionId || !timingSafeStringEqual(storedSessionId, sessionId)) {
    throw new HttpApiError(401, 'Token sesi login tidak cocok. Silakan login ulang.', 'INVALID_SESSION');
  }

  const docUid = (fields.uid?.stringValue || matchedDoc.name?.split('/').pop() || '').trim();
  const status = (fields.status?.stringValue || 'ACTIVE').toUpperCase();
  const isActive = fields.isActive?.booleanValue !== false;
  const role = (fields.role?.stringValue || '').toUpperCase();
  const storedUsername = (fields.username?.stringValue || '').trim().toLowerCase();
  const storedEmail = (fields.email?.stringValue || '').trim().toLowerCase();
  const displayName = fields.displayName?.stringValue || storedUsername || storedEmail;
  const lastSessionActiveAt = fields.lastSessionActiveAt?.stringValue || '';

  if (!docUid) {
    throw new HttpApiError(401, 'Identitas akun pada sesi aktif tidak valid.', 'INVALID_SESSION');
  }

  if (status !== 'ACTIVE' || !isActive) {
    throw new HttpApiError(403, 'Akun Anda sedang dinonaktifkan oleh Administrator.', 'ACCOUNT_DISABLED');
  }

  if (!['ADMIN', 'SUPERVISOR', 'STOREMAN'].includes(role)) {
    throw new HttpApiError(403, 'Role pengguna tidak memiliki otorisasi untuk Live AI Inspection.', 'FORBIDDEN_ROLE');
  }

  if (usernameRaw && usernameRaw.trim()) {
    const normClaim = usernameRaw.trim().toLowerCase();
    if (normClaim !== storedUsername && normClaim !== storedEmail) {
      throw new HttpApiError(401, 'Identitas pengguna tidak cocok dengan sesi aktif.', 'INVALID_SESSION');
    }
  }

  if (lastSessionActiveAt) {
    const lastMs = Date.parse(lastSessionActiveAt);
    if (!Number.isFinite(lastMs) || Date.now() - lastMs > ACTIVE_SESSION_MAX_AGE_MS) {
      throw new HttpApiError(
        401,
        'Sesi login Anda telah kedaluwarsa. Silakan login ulang untuk memulai Live AI Inspection.',
        'SESSION_EXPIRED'
      );
    }
  }

  return {
    uid: docUid,
    email: storedEmail || `${storedUsername || docUid}@cylinder.internal`,
    emailVerified: Boolean(fields.emailVerified?.booleanValue),
    displayName,
    disabled: false,
    role,
    authMethod: 'FIRESTORE_ACTIVE_SESSION',
  };
}

/**
 * Authenticates a Live Inspection caller:
 * 1) Primary: verifies Firebase ID Token via Firebase Auth REST (`accounts:lookup`).
 * 2) Compatible existing login path: when no Firebase ID Token is available (existing
 *    username/password users authenticated via Firestore `users` salted hash), verifies the
 *    server-recorded `activeSessionId` in Firestore without ever trusting a bare UID.
 */
export async function verifyLiveInspectionCaller(
  deps: BackendDeps,
  authPayload?: LiveInspectionAuthPayload
): Promise<VerifiedFirebaseTokenUser> {
  const idToken = (authPayload?.firebaseIdToken || '').trim();
  if (idToken) {
    return verifyFirebaseBearerToken(deps, idToken);
  }

  const sessionId = (authPayload?.sessionId || '').trim();
  if (sessionId) {
    return verifyActiveFirestoreSession(deps, sessionId, authPayload?.username);
  }

  throw new HttpApiError(
    401,
    'Sesi autentikasi Firebase atau sesi login aktif tidak ditemukan. Silakan login ulang sebelum memulai Live AI Inspection.',
    'UNAUTHENTICATED'
  );
}

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

function extractLiveInspectionHttpAuth(req: Request): LiveInspectionAuthPayload {
  const firebaseIdToken = extractBearerToken(req);
  const rawSession = req.headers['x-active-session-id'];
  const rawUser = req.headers['x-active-username'];
  return {
    firebaseIdToken: firebaseIdToken || undefined,
    sessionId: typeof rawSession === 'string' ? rawSession.trim() : undefined,
    username: typeof rawUser === 'string' ? rawUser.trim() : undefined,
  };
}

let cachedLiveAiClient: GoogleGenAI | null = null;
let cachedLiveAiKey = '';

function getLiveAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) {
    throw new HttpApiError(
      503,
      'GEMINI_API_KEY belum tersedia di server. Hubungi administrator sistem.',
      'GEMINI_API_KEY_MISSING'
    );
  }
  if (!cachedLiveAiClient || cachedLiveAiKey !== apiKey) {
    cachedLiveAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: LIVE_API_VERSION,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
    cachedLiveAiKey = apiKey;
  }
  return cachedLiveAiClient;
}

function classifyGeminiLiveError(rawMessage: string, closeCode?: number): { code: string; message: string } {
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();

  if (
    lower.includes('api key') ||
    lower.includes('permission denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('unauthorized') ||
    lower.includes('401') ||
    lower.includes('403') ||
    closeCode === 1008
  ) {
    return {
      code: 'GEMINI_AUTH_ERROR',
      message: `Autentikasi layanan Gemini Live gagal (${closeCode ?? 'AUTH'}): ${msg || 'API key tidak valid atau tidak memiliki izin.'}`,
    };
  }

  if (
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('429') ||
    lower.includes('too many requests')
  ) {
    return {
      code: 'GEMINI_QUOTA_ERROR',
      message: 'Kuota atau batas permintaan (rate limit) Gemini Live tercapai. Tunggu beberapa saat lalu coba lagi.',
    };
  }

  if (
    lower.includes('not found') ||
    lower.includes('404') ||
    lower.includes('invalid_argument') ||
    lower.includes('unsupported') ||
    closeCode === 1007
  ) {
    return {
      code: 'GEMINI_MODEL_ERROR',
      message: `Konfigurasi atau model Gemini Live (${LIVE_MODEL}) ditolak oleh layanan: ${msg || 'Invalid setup argument.'}`,
    };
  }

  return {
    code: 'GEMINI_LIVE_ERROR',
    message: msg || 'Koneksi Gemini Live API mengalami gangguan.',
  };
}

function sanitizeFindingStatus(val: unknown): 'DETECTED' | 'NOT_DETECTED' | 'NOT_ASSESSABLE' {
  const s = String(val || '').trim().toUpperCase();
  if (s === 'DETECTED' || s === 'NOT_DETECTED') return s;
  return 'NOT_ASSESSABLE';
}

function sanitizeRiskLevel(val: unknown): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
  const s = String(val || '').trim().toUpperCase();
  if (s === 'LOW' || s === 'MEDIUM' || s === 'HIGH' || s === 'CRITICAL') return s;
  return 'MEDIUM';
}

function sanitizeRecommendation(
  val: unknown,
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
  cameraQualityOk: boolean
): 'REQUIRES_SUPERVISOR_REVIEW' | 'SUPERVISOR_HOLD_REQUIRED' | 'REPOSITION_OR_IMPROVE_LIGHTING' | 'PHYSICAL_INSPECTION_REQUIRED' {
  if (!cameraQualityOk) return 'REPOSITION_OR_IMPROVE_LIGHTING';
  if (riskLevel === 'HIGH' || riskLevel === 'CRITICAL') return 'SUPERVISOR_HOLD_REQUIRED';
  const s = String(val || '').trim().toUpperCase();
  if (
    s === 'REQUIRES_SUPERVISOR_REVIEW' ||
    s === 'SUPERVISOR_HOLD_REQUIRED' ||
    s === 'REPOSITION_OR_IMPROVE_LIGHTING' ||
    s === 'PHYSICAL_INSPECTION_REQUIRED'
  ) {
    return s;
  }
  return 'REQUIRES_SUPERVISOR_REVIEW';
}

const RISK_ORDER: Record<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL', number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

function maxRisk(
  a: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
  b: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
  return RISK_ORDER[a] >= RISK_ORDER[b] ? a : b;
}

export function computeServerInspectionRiskEvaluation(
  rawFindings: Record<string, Record<string, unknown>> | undefined,
  rawCoverage: Record<string, Record<string, unknown>> | undefined,
  serverSessionSnapshot?: {
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    findings?: Record<string, Record<string, unknown>>;
    assessedAreas?: Set<string>;
    confidenceScore?: number;
    cameraQualityOk?: boolean;
  }
): {
  findings: Record<string, Record<string, unknown>>;
  areaCoverage: Record<string, Record<string, unknown>>;
  completionPercentage: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  confidenceScore: number;
} {
  const categories = ['CORROSION', 'PHYSICAL_DAMAGE', 'VALVE', 'IDENTIFICATION', 'GENERAL_CONDITION'] as const;
  const sanitizedFindings: Record<string, Record<string, unknown>> = {};
  let computedRisk: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' = 'LOW';
  let detectedCount = 0;
  let assessedCount = 0;

  for (const cat of categories) {
    const clientEntry = rawFindings?.[cat] || {};
    const serverEntry = serverSessionSnapshot?.findings?.[cat] || {};
    const status = sanitizeFindingStatus(serverEntry.status || clientEntry.status);
    const severity = sanitizeRiskLevel(serverEntry.severity || clientEntry.severity || (status === 'DETECTED' ? 'HIGH' : 'LOW'));

    if (status !== 'NOT_ASSESSABLE') assessedCount += 1;
    if (status === 'DETECTED') {
      detectedCount += 1;
      if (cat === 'VALVE' || cat === 'GENERAL_CONDITION' || cat === 'PHYSICAL_DAMAGE') {
        computedRisk = maxRisk(computedRisk, maxRisk('HIGH', severity));
      } else if (cat === 'IDENTIFICATION') {
        computedRisk = maxRisk(computedRisk, severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH');
      } else {
        computedRisk = maxRisk(computedRisk, severity === 'LOW' ? 'MEDIUM' : severity);
      }
    }

    sanitizedFindings[cat] = {
      category: cat,
      label: String(clientEntry.label || cat),
      status,
      severity: status === 'DETECTED' ? maxRisk(severity, cat === 'VALVE' ? 'HIGH' : 'MEDIUM') : 'LOW',
      confidence: Math.max(0, Math.min(100, Math.round(Number(serverEntry.confidence ?? clientEntry.confidence ?? 0) || 0))),
      summary: String(serverEntry.summary || clientEntry.summary || 'Belum dinilai dari frame kamera langsung.').slice(0, 1000),
      details: Array.isArray(clientEntry.details)
        ? clientEntry.details.map((d) => String(d).slice(0, 300)).slice(0, 10)
        : [],
      areasObserved: Array.isArray(clientEntry.areasObserved)
        ? clientEntry.areasObserved.map((a) => String(a).toUpperCase()).slice(0, 10)
        : [],
    };
  }

  if (detectedCount >= 2) {
    computedRisk = maxRisk(computedRisk, 'HIGH');
  }
  if (serverSessionSnapshot?.riskLevel) {
    computedRisk = maxRisk(computedRisk, serverSessionSnapshot.riskLevel);
  }

  const areaCoverage: Record<string, Record<string, unknown>> = {};
  let completedZones = 0;
  for (const zone of INSPECTION_ZONES_SERVER) {
    const src = rawCoverage?.[zone] || {};
    const assessed =
      Boolean(src.assessed) || Boolean(serverSessionSnapshot?.assessedAreas?.has(zone));
    if (assessed) completedZones += 1;
    areaCoverage[zone] = {
      area: zone,
      label: String(src.label || zone),
      assessed,
      qualityOk: typeof src.qualityOk === 'boolean' ? src.qualityOk : assessed,
      lastUpdatedAt: typeof src.lastUpdatedAt === 'string' ? src.lastUpdatedAt : undefined,
    };
  }

  const completionPercentage = Math.round((completedZones / INSPECTION_ZONES_SERVER.length) * 100);
  if (assessedCount === 0 && completionPercentage === 0) {
    computedRisk = maxRisk(computedRisk, 'MEDIUM');
  }

  const confidenceScore =
    typeof serverSessionSnapshot?.confidenceScore === 'number' && serverSessionSnapshot.confidenceScore > 0
      ? Math.max(0, Math.min(100, Math.round(serverSessionSnapshot.confidenceScore)))
      : completionPercentage > 0
      ? Math.min(90, Math.max(20, completionPercentage))
      : 0;

  return {
    findings: sanitizedFindings,
    areaCoverage,
    completionPercentage,
    riskLevel: computedRisk,
    confidenceScore,
  };
}

const reportCylinderInspectionDeclaration: FunctionDeclaration = {
  name: 'report_cylinder_inspection',
  description:
    'Updates the real-time visual inspection state for the industrial gas cylinder based ONLY on clearly visible frames observed so far. Never certify the cylinder as safe or assume unseen areas are free of defects.',
  behavior: Behavior.NON_BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      currentObservedArea: {
        type: Type.STRING,
        description:
          'Area currently visible in camera: FRONT_BODY | LEFT_BODY | RIGHT_BODY | REAR_BODY | VALVE | SHOULDER_AND_MARKINGS',
      },
      corrosionStatus: { type: Type.STRING, description: 'DETECTED | NOT_DETECTED | NOT_ASSESSABLE' },
      corrosionNotes: { type: Type.STRING },
      physicalDamageStatus: { type: Type.STRING, description: 'DETECTED | NOT_DETECTED | NOT_ASSESSABLE' },
      physicalDamageNotes: { type: Type.STRING },
      valveStatus: { type: Type.STRING, description: 'DETECTED | NOT_DETECTED | NOT_ASSESSABLE' },
      valveNotes: { type: Type.STRING },
      identificationStatus: {
        type: Type.STRING,
        description: 'DETECTED | NOT_DETECTED | NOT_ASSESSABLE',
      },
      identificationReadable: { type: Type.BOOLEAN },
      identificationNotes: { type: Type.STRING },
      generalConditionStatus: { type: Type.STRING, description: 'DETECTED | NOT_DETECTED | NOT_ASSESSABLE' },
      generalConditionNotes: { type: Type.STRING },
      assessedAreas: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      riskLevel: { type: Type.STRING, description: 'LOW | MEDIUM | HIGH | CRITICAL' },
      confidenceScore: { type: Type.NUMBER },
      recommendation: {
        type: Type.STRING,
        description:
          'Must NEVER certify safe. Allowed values: REQUIRES_SUPERVISOR_REVIEW | SUPERVISOR_HOLD_REQUIRED | REPOSITION_OR_IMPROVE_LIGHTING | PHYSICAL_INSPECTION_REQUIRED',
      },
      cameraQualityOk: { type: Type.BOOLEAN },
      cameraGuidance: { type: Type.STRING },
      summary: { type: Type.STRING },
    },
    required: [
      'currentObservedArea',
      'corrosionStatus',
      'physicalDamageStatus',
      'valveStatus',
      'identificationStatus',
      'generalConditionStatus',
      'riskLevel',
      'confidenceScore',
      'recommendation',
      'cameraQualityOk',
      'summary',
    ],
  },
};

function buildLiveInspectionSystemPrompt(cylinder: {
  cylinderNumber: string;
  gasType: string;
  cylinderSize: string;
  currentWarehouse?: string | null;
}): string {
  return `You are a Senior Industrial Gas Cylinder Safety Computer Vision Inspector assisting a warehouse operator during a live camera inspection.

TARGET CYLINDER CONTEXT:
- Cylinder Number: ${cylinder.cylinderNumber}
- Expected Gas Type: ${cylinder.gasType}
- Size/Capacity: ${cylinder.cylinderSize || 'Standard'}
- Warehouse: ${cylinder.currentWarehouse || 'Unknown'}

STRICT SAFETY & EVIDENCE RULES:
1. NEVER certify a cylinder as "SAFE" or issue a safe pass certificate. AI provides decision-support findings only.
2. NEVER assume invisible, occluded, blurry, or uninspected areas are free of defects. Any area not clearly observed MUST remain NOT_ASSESSABLE.
3. Evaluate 5 hazard categories continuously from sampled live frames:
   A. CORROSION: Surface rust, pitting corrosion, flaking paint deterioration, abnormal discoloration.
   B. PHYSICAL_DAMAGE: Dents, gouges, shell deformation, deep scratches, arc burns, visible impact damage.
   C. VALVE: Visible valve abnormalities, bent handwheel/stem, missing valve protection cap/guard (when required), cracked/damaged outlet threads/fittings.
   D. IDENTIFICATION: Hazard/gas label readability, cylinder shoulder color & stamped markings, apparent gas type mismatch against expected "${cylinder.gasType}".
   E. GENERAL_CONDITION: Surface oil/grease contamination (especially critical for Oxygen cylinders), chemical residue, abnormal external condition.
4. Guide the user across the 6 inspection zones:
   1) FRONT_BODY, 2) LEFT_BODY, 3) RIGHT_BODY, 4) REAR_BODY, 5) VALVE, 6) SHOULDER_AND_MARKINGS.
5. If lighting is poor, focus is blurry, glare hides metal surface, or cylinder is too far:
   - Set cameraQualityOk=false
   - Set recommendation='REPOSITION_OR_IMPROVE_LIGHTING'
   - Keep unseen/unclear categories as NOT_ASSESSABLE
   - Provide concise Indonesian/English cameraGuidance.
6. Whenever HIGH or CRITICAL hazards are visible:
   - Set riskLevel='HIGH' or 'CRITICAL'
   - Set recommendation='SUPERVISOR_HOLD_REQUIRED'
7. Call "report_cylinder_inspection" frequently whenever observing a zone or defect. Keep verbal audio narration short, calm, and factual.`;
}

interface ServerLiveInspectionSession {
  wsSessionId: string;
  uid: string;
  cylinderNumber: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  confidenceScore: number;
  cameraQualityOk: boolean;
  assessedAreas: Set<string>;
  findings: Record<string, Record<string, unknown>>;
  updatedAt: number;
}

const serverLiveInspectionSnapshots = new Map<string, ServerLiveInspectionSession>();
const activeSessionsByUser = new Map<string, Set<string>>();

function registerUserSession(uid: string, wsSessionId: string): boolean {
  const existing = activeSessionsByUser.get(uid) || new Set<string>();
  if (existing.size >= MAX_CONCURRENT_SESSIONS_PER_USER) {
    return false;
  }
  existing.add(wsSessionId);
  activeSessionsByUser.set(uid, existing);
  return true;
}

function unregisterUserSession(uid: string, wsSessionId: string): void {
  const existing = activeSessionsByUser.get(uid);
  if (!existing) return;
  existing.delete(wsSessionId);
  if (existing.size === 0) {
    activeSessionsByUser.delete(uid);
  }
}

function sendErrorResponse(res: Response, err: unknown, fallbackMsg = 'Terjadi kesalahan server.') {
  if (err instanceof HttpApiError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  const message = err instanceof Error ? err.message : fallbackMsg;
  res.status(400).json({ error: message });
}

export function createStarterTierExpressApp(deps: BackendDeps): Express {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Health check endpoint (never leaks secrets)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      tierMode: 'STARTER_TIER_CLIENT_SDK',
      liveModel: LIVE_MODEL,
      liveApiVersion: LIVE_API_VERSION,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      photoStorageEnabled: false,
      firebaseAdminEnabled: false,
      firebaseAdminRemoved: true,
      firebaseProjectId: deps.firebaseProjectId || EXPECTED_FIREBASE_PROJECT_ID,
      firestoreDatabaseId: deps.firestoreDatabaseId || EXPECTED_FIRESTORE_DATABASE_ID,
    });
  });

  // Safe Starter Tier Firebase & Auth REST diagnostic endpoint (never exposes API keys, secrets, tokens, or DB records)
  app.get('/api/diagnostics/firebase', async (req: Request, res: Response) => {
    const projectId = deps.firebaseProjectId || EXPECTED_FIREBASE_PROJECT_ID;
    const databaseId = deps.firestoreDatabaseId || EXPECTED_FIRESTORE_DATABASE_ID;
    const projectDistinctFromDatabase = Boolean(projectId && databaseId && projectId !== databaseId);

    const bearer = extractBearerToken(req);
    let callerTokenStatus: 'NOT_PROVIDED' | 'VERIFIED' | 'INVALID' = 'NOT_PROVIDED';
    if (bearer) {
      try {
        await verifyFirebaseBearerToken(deps, bearer);
        callerTokenStatus = 'VERIFIED';
      } catch {
        callerTokenStatus = 'INVALID';
      }
    }

    const authRestProbe = deps.probeAuthRestFn
      ? await deps.probeAuthRestFn()
      : await probeFirebaseAuthRestService(deps.firebaseApiKey);

    res.status(authRestProbe.reachable ? 200 : 503).json({
      tierMode: 'STARTER_TIER_CLIENT_SDK',
      firebaseAdminInitialized: false,
      firebaseAdminRemoved: true,
      customTokenIssuanceRemoved: true,
      firebaseProjectId: projectId,
      firestoreDatabaseId: databaseId,
      projectDistinctFromDatabase,
      authenticationVerificationStatus: {
        idTokenVerifierMode: 'FIREBASE_AUTH_REST_LOOKUP',
        idTokenVerifierReady: Boolean(deps.firebaseApiKey),
        authRestReachable: authRestProbe.reachable,
        authRestStatusCode: authRestProbe.statusCode,
        callerTokenStatus,
      },
      firestoreConnectionMode: {
        mode: 'FIREBASE_CLIENT_SDK',
        securityEnforcedBy: 'FIRESTORE_SECURITY_RULES',
      },
      geminiLiveReady: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // ==========================================
  // AI CYLINDER ANALYST (AUTH REST VERIFIED)
  // ==========================================
  app.post('/api/ai-analyst', async (req: Request, res: Response) => {
    try {
      await verifyFirebaseBearerToken(deps, extractBearerToken(req));

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({ error: 'GEMINI_API_KEY belum dikonfigurasi di server.' });
        return;
      }

      const { prompt } = (req.body || {}) as { prompt?: string };
      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        throw new HttpApiError(400, 'Pertanyaan analisis wajib diisi.');
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          apiVersion: LIVE_API_VERSION,
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const response = await ai.models.generateContent({
        model: ANALYST_MODEL,
        contents: [{ role: 'user', parts: [{ text: prompt.slice(0, 12000) }] }],
      });

      res.json({
        answer: response.text || '',
        isAiPowered: true,
      });
    } catch (err) {
      sendErrorResponse(res, err, 'Gagal menjalankan AI Cylinder Analyst.');
    }
  });

  // ==========================================
  // STATELESS AI INSPECTION EVALUATION (AUTH REST VERIFIED)
  // Computes sanitized risk evaluation & rejects image payloads before Client SDK persistence
  // ==========================================
  app.post('/api/inspection/evaluate', async (req: Request, res: Response) => {
    try {
      const caller = await verifyLiveInspectionCaller(deps, extractLiveInspectionHttpAuth(req));
      const body = (req.body || {}) as Record<string, unknown>;
      assertNoForbiddenImagePayload(body);

      const wsSessionId = typeof body.wsSessionId === 'string' ? body.wsSessionId.trim() : '';
      const serverSession =
        wsSessionId && serverLiveInspectionSnapshots.get(wsSessionId)?.uid === caller.uid
          ? serverLiveInspectionSnapshots.get(wsSessionId)
          : undefined;

      const computed = computeServerInspectionRiskEvaluation(
        body.findings as Record<string, Record<string, unknown>> | undefined,
        body.areaCoverage as Record<string, Record<string, unknown>> | undefined,
        serverSession
      );

      const cameraQualityOk = serverSession ? serverSession.cameraQualityOk : body.cameraQualityOk !== false;
      const aiRecommendation = sanitizeRecommendation(body.aiRecommendation, computed.riskLevel, cameraQualityOk);

      if (wsSessionId && serverSession) {
        serverLiveInspectionSnapshots.delete(wsSessionId);
      }

      res.json({
        evaluatedByServer: true,
        callerUid: caller.uid,
        photoStored: false,
        inspectionMethod: 'LIVE_CAMERA',
        findings: stripForbiddenImageKeysServer(computed.findings),
        areaCoverage: computed.areaCoverage,
        completionPercentage: computed.completionPercentage,
        riskLevel: computed.riskLevel,
        confidenceScore: computed.confidenceScore,
        aiRecommendation,
      });
    } catch (err) {
      sendErrorResponse(res, err, 'Gagal mengevaluasi hasil inspeksi AI.');
    }
  });

  return app;
}

export function attachLiveInspectionWebSocket(server: http.Server, deps: BackendDeps): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  wss.on('connection', (ws: WebSocket) => {
    const wsSessionId = `live_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let caller: VerifiedFirebaseTokenUser | null = null;
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isGeminiReady = false;
    let isPaused = false;
    let isClosing = false;
    let lastFrameSentAt = 0;
    let lastActivityAt = Date.now();
    let lastGeminiResponseAt = 0;
    let firstFrameSentAt = 0;
    let responseTimeoutEmitted = false;
    const sessionStartedAt = Date.now();

    let promptTokens = 0;
    let responseTokens = 0;
    let totalTokens = 0;
    let framesSent = 0;

    let sessionTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
    let idleCheckTimer: ReturnType<typeof setInterval> | null = null;
    let setupReadyTimer: ReturnType<typeof setTimeout> | null = null;

    const sendJson = (payload: Record<string, unknown>) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };

    const cleanupSession = (reason?: string) => {
      if (isClosing) return;
      isClosing = true;
      isGeminiReady = false;

      if (setupReadyTimer) {
        clearTimeout(setupReadyTimer);
        setupReadyTimer = null;
      }
      if (sessionTimeoutTimer) {
        clearTimeout(sessionTimeoutTimer);
        sessionTimeoutTimer = null;
      }
      if (idleCheckTimer) {
        clearInterval(idleCheckTimer);
        idleCheckTimer = null;
      }
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
      if (caller) {
        unregisterUserSession(caller.uid, wsSessionId);
      }
      if (reason && ws.readyState === ws.OPEN) {
        sendJson({ type: 'SESSION_CLOSED', reason });
      }
      if (ws.readyState === ws.OPEN || ws.readyState === ws.CONNECTING) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    };

    ws.on('close', () => cleanupSession());
    ws.on('error', () => cleanupSession());

    const authHandshakeTimer = setTimeout(() => {
      if (!caller) {
        sendJson({ type: 'ERROR', code: 'AUTH_TIMEOUT', message: 'Handshake autentikasi timeout.' });
        cleanupSession('Auth handshake timeout');
      }
    }, 15000);

    ws.on('message', async (rawData: Buffer | string) => {
      if (isClosing) return;
      let msg: {
        type?: string;
        auth?: LiveInspectionAuthPayload;
        cylinder?: {
          cylinderId?: string;
          cylinderNumber?: string;
          gasType?: string;
          cylinderSize?: string;
          currentWarehouse?: string;
        };
        area?: string;
        label?: string;
        frameBase64?: string;
        mimeType?: string;
        activeArea?: string;
      };
      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf-8');
        msg = JSON.parse(text);
      } catch {
        sendJson({ type: 'ERROR', code: 'INVALID_JSON', message: 'Format pesan WebSocket tidak valid.' });
        return;
      }

      if (msg.type === 'PING') {
        lastActivityAt = Date.now();
        sendJson({ type: 'PONG', ts: Date.now() });
        return;
      }

      if (msg.type === 'START_SESSION') {
        clearTimeout(authHandshakeTimer);
        if (caller || liveSession) {
          sendJson({ type: 'ERROR', code: 'ALREADY_STARTED', message: 'Sesi inspeksi sudah berjalan.' });
          return;
        }

        try {
          const verified = await verifyLiveInspectionCaller(deps, msg.auth);

          const cylNumber = String(msg.cylinder?.cylinderNumber || msg.cylinder?.cylinderId || '').trim().toUpperCase();
          if (!cylNumber) {
            throw new HttpApiError(400, 'Nomor tabung wajib dipilih sebelum memulai sesi AI.', 'INVALID_CYLINDER');
          }

          const liveAi = getLiveAiClient();

          if (!registerUserSession(verified.uid, wsSessionId)) {
            sendJson({
              type: 'ERROR',
              code: 'CONCURRENT_SESSION_LIMIT',
              message: `Maksimal ${MAX_CONCURRENT_SESSIONS_PER_USER} sesi Live AI Inspection aktif per pengguna. Tutup sesi inspeksi lainnya terlebih dahulu.`,
            });
            cleanupSession('Concurrent session limit exceeded');
            return;
          }
          caller = verified;

          const snapshotState: ServerLiveInspectionSession = {
            wsSessionId,
            uid: verified.uid,
            cylinderNumber: cylNumber,
            riskLevel: 'LOW',
            confidenceScore: 0,
            cameraQualityOk: true,
            assessedAreas: new Set<string>(),
            findings: {},
            updatedAt: Date.now(),
          };
          serverLiveInspectionSnapshots.set(wsSessionId, snapshotState);

          sendJson({
            type: 'SESSION_CONNECTING',
            wsSessionId,
            model: LIVE_MODEL,
          });

          let resolveSetupReady: (() => void) | null = null;
          let rejectSetupReady: ((err: Error) => void) | null = null;
          const setupReadyPromise = new Promise<void>((resolve, reject) => {
            resolveSetupReady = resolve;
            rejectSetupReady = reject;
          });

          setupReadyTimer = setTimeout(() => {
            if (!isGeminiReady && rejectSetupReady) {
              rejectSetupReady(
                new HttpApiError(
                  504,
                  'Gemini Live tidak merespons handshake setup dalam 15 detik. Silakan coba lagi.',
                  'GEMINI_RESPONSE_TIMEOUT'
                )
              );
            }
          }, GEMINI_SETUP_TIMEOUT_MS);

          const markGeminiSetupReady = () => {
            if (isGeminiReady) return;
            isGeminiReady = true;
            if (setupReadyTimer) {
              clearTimeout(setupReadyTimer);
              setupReadyTimer = null;
            }
            resolveSetupReady?.();
          };

          liveSession = await liveAi.live.connect({
            model: LIVE_MODEL,
            config: {
              responseModalities: [Modality.AUDIO],
              outputAudioTranscription: {},
              systemInstruction: buildLiveInspectionSystemPrompt({
                cylinderNumber: cylNumber,
                gasType: String(msg.cylinder?.gasType || 'Industrial Gas'),
                cylinderSize: String(msg.cylinder?.cylinderSize || 'Standard'),
                currentWarehouse: msg.cylinder?.currentWarehouse ? String(msg.cylinder.currentWarehouse) : null,
              }),
              tools: [{ functionDeclarations: [reportCylinderInspectionDeclaration] }],
            },
            callbacks: {
              onopen: () => {
                // Wait for setupComplete from Gemini Live
              },
              onmessage: (message: LiveServerMessage) => {
                if (isClosing) return;

                if (message.setupComplete) {
                  markGeminiSetupReady();
                }

                if (
                  message.usageMetadata ||
                  message.serverContent?.outputTranscription?.text ||
                  message.serverContent?.modelTurn ||
                  message.toolCall?.functionCalls?.length
                ) {
                  lastGeminiResponseAt = Date.now();
                  responseTimeoutEmitted = false;
                }

                if (message.usageMetadata) {
                  promptTokens = message.usageMetadata.promptTokenCount ?? promptTokens;
                  responseTokens = message.usageMetadata.responseTokenCount ?? responseTokens;
                  totalTokens = message.usageMetadata.totalTokenCount ?? promptTokens + responseTokens;
                  const estimatedCostUsd = Number(
                    (promptTokens * 0.0000005 + responseTokens * 0.000002).toFixed(6)
                  );
                  sendJson({
                    type: 'USAGE_UPDATE',
                    usage: {
                      framesSent,
                      promptTokens,
                      responseTokens,
                      totalTokens,
                      sessionDurationSec: Math.round((Date.now() - sessionStartedAt) / 1000),
                      estimatedCostUsd,
                    },
                  });
                }

                const transcript = message.serverContent?.outputTranscription?.text;
                if (transcript && transcript.trim()) {
                  sendJson({ type: 'AI_TRANSCRIPT', text: transcript.trim() });
                }

                const toolCalls = message.toolCall?.functionCalls;
                if (toolCalls && toolCalls.length > 0) {
                  const responses = toolCalls.map((fc) => {
                    const args = (fc.args || {}) as Record<string, unknown>;
                    const riskLevel = sanitizeRiskLevel(args.riskLevel);
                    const cameraQualityOk = args.cameraQualityOk !== false;
                    const recommendation = sanitizeRecommendation(args.recommendation, riskLevel, cameraQualityOk);
                    const confidenceScore = Math.max(0, Math.min(100, Math.round(Number(args.confidenceScore ?? 0) || 0)));

                    const corrosionStatus = sanitizeFindingStatus(args.corrosionStatus);
                    const physicalDamageStatus = sanitizeFindingStatus(args.physicalDamageStatus);
                    const valveStatus = sanitizeFindingStatus(args.valveStatus);
                    const identificationStatus = sanitizeFindingStatus(args.identificationStatus);
                    const generalConditionStatus = sanitizeFindingStatus(args.generalConditionStatus);
                    const assessedAreas = Array.isArray(args.assessedAreas)
                      ? args.assessedAreas.map((a) => String(a).toUpperCase())
                      : [];

                    snapshotState.riskLevel = maxRisk(snapshotState.riskLevel, riskLevel);
                    snapshotState.confidenceScore = Math.max(snapshotState.confidenceScore, confidenceScore);
                    snapshotState.cameraQualityOk = cameraQualityOk;
                    for (const area of assessedAreas) snapshotState.assessedAreas.add(area);
                    snapshotState.findings = {
                      CORROSION: { status: corrosionStatus, summary: String(args.corrosionNotes || ''), confidence: confidenceScore },
                      PHYSICAL_DAMAGE: { status: physicalDamageStatus, summary: String(args.physicalDamageNotes || ''), confidence: confidenceScore },
                      VALVE: { status: valveStatus, summary: String(args.valveNotes || ''), confidence: confidenceScore },
                      IDENTIFICATION: { status: identificationStatus, summary: String(args.identificationNotes || ''), confidence: confidenceScore },
                      GENERAL_CONDITION: { status: generalConditionStatus, summary: String(args.generalConditionNotes || ''), confidence: confidenceScore },
                    };
                    snapshotState.updatedAt = Date.now();

                    sendJson({
                      type: 'INSPECTION_UPDATE',
                      payload: {
                        currentObservedArea: String(args.currentObservedArea || 'FRONT_BODY').toUpperCase(),
                        corrosionStatus,
                        corrosionNotes: String(args.corrosionNotes || ''),
                        physicalDamageStatus,
                        physicalDamageNotes: String(args.physicalDamageNotes || ''),
                        valveStatus,
                        valveNotes: String(args.valveNotes || ''),
                        identificationStatus,
                        identificationReadable:
                          typeof args.identificationReadable === 'boolean' ? args.identificationReadable : undefined,
                        identificationNotes: String(args.identificationNotes || ''),
                        generalConditionStatus,
                        generalConditionNotes: String(args.generalConditionNotes || ''),
                        assessedAreas,
                        riskLevel,
                        confidenceScore,
                        recommendation,
                        cameraQualityOk,
                        cameraGuidance: String(args.cameraGuidance || ''),
                        summary: String(args.summary || ''),
                      },
                    });

                    return {
                      id: fc.id,
                      name: fc.name,
                      response: { result: 'acknowledged' },
                    };
                  });

                  try {
                    liveSession?.sendToolResponse({ functionResponses: responses });
                  } catch {
                    // ignore
                  }
                }
              },
              onerror: (errEvent: ErrorEvent) => {
                const classified = classifyGeminiLiveError(errEvent?.message || '');
                if (!isGeminiReady && rejectSetupReady) {
                  rejectSetupReady(new HttpApiError(502, classified.message, classified.code));
                  return;
                }
                sendJson({
                  type: 'ERROR',
                  code: classified.code,
                  message: classified.message,
                });
              },
              onclose: (closeEvent?: { code?: number; reason?: string }) => {
                if (!isGeminiReady && rejectSetupReady) {
                  const classified = classifyGeminiLiveError(closeEvent?.reason || 'Sesi ditutup sebelum siap.', closeEvent?.code);
                  rejectSetupReady(new HttpApiError(502, classified.message, classified.code));
                  return;
                }
                if (!isClosing) {
                  if (closeEvent?.code && closeEvent.code !== 1000) {
                    const classified = classifyGeminiLiveError(
                      closeEvent?.reason || `Sesi Gemini Live ditutup (${closeEvent.code}).`,
                      closeEvent.code
                    );
                    sendJson({
                      type: 'ERROR',
                      code: classified.code,
                      message: classified.message,
                    });
                  }
                  cleanupSession('Gemini Live session closed');
                }
              },
            },
          });

          await setupReadyPromise;

          if (isClosing) {
            try {
              liveSession.close();
            } catch {
              // ignore
            }
            liveSession = null;
            return;
          }

          sendJson({
            type: 'SESSION_READY',
            wsSessionId,
            model: LIVE_MODEL,
            maxFps: 1,
            sessionTimeoutSec: Math.round(SESSION_TIMEOUT_MS / 1000),
            authMethod: verified.authMethod || 'FIREBASE_ID_TOKEN',
            inspector: {
              uid: verified.uid,
              email: verified.email,
            },
          });

          sessionTimeoutTimer = setTimeout(() => {
            sendJson({
              type: 'ERROR',
              code: 'SESSION_TIMEOUT',
              message: 'Batas waktu sesi live inspection (10 menit) tercapai untuk kontrol biaya.',
            });
            cleanupSession('Session timeout reached');
          }, SESSION_TIMEOUT_MS);

          idleCheckTimer = setInterval(() => {
            const now = Date.now();
            if (!isPaused && now - lastActivityAt > IDLE_TIMEOUT_MS) {
              sendJson({
                type: 'ERROR',
                code: 'IDLE_TIMEOUT',
                message: 'Sesi dihentikan otomatis karena tidak ada frame aktif selama 90 detik.',
              });
              cleanupSession('Idle timeout reached');
              return;
            }
            if (
              !isPaused &&
              !responseTimeoutEmitted &&
              framesSent > 0 &&
              firstFrameSentAt > 0 &&
              now - Math.max(firstFrameSentAt, lastGeminiResponseAt) > GEMINI_RESPONSE_TIMEOUT_MS
            ) {
              responseTimeoutEmitted = true;
              sendJson({
                type: 'ERROR',
                code: 'GEMINI_RESPONSE_TIMEOUT',
                message: 'Gemini Live tidak memberikan respons terhadap frame kamera dalam 25 detik. Periksa jaringan atau mulai ulang sesi.',
              });
            }
          }, 5000);
        } catch (err: unknown) {
          if (err instanceof HttpApiError) {
            sendJson({ type: 'ERROR', code: err.code, message: err.message });
            cleanupSession(err.message);
          } else {
            const rawMsg = err instanceof Error ? err.message : 'Gagal memulai sesi AI Live Inspection.';
            const classified = classifyGeminiLiveError(rawMsg);
            sendJson({ type: 'ERROR', code: classified.code, message: classified.message });
            cleanupSession(classified.message);
          }
        }
        return;
      }

      if (!caller || !liveSession || !isGeminiReady) {
        sendJson({ type: 'ERROR', code: 'NO_ACTIVE_SESSION', message: 'Sesi inspeksi belum aktif atau belum siap.' });
        return;
      }

      if (msg.type === 'PAUSE_INSPECTION') {
        isPaused = true;
        lastActivityAt = Date.now();
        sendJson({ type: 'STATE_CHANGED', paused: true });
        return;
      }

      if (msg.type === 'RESUME_INSPECTION') {
        isPaused = false;
        lastActivityAt = Date.now();
        sendJson({ type: 'STATE_CHANGED', paused: false });
        return;
      }

      if (msg.type === 'STOP_SESSION') {
        cleanupSession('Stopped by operator');
        return;
      }

      if (msg.type === 'SET_ACTIVE_AREA') {
        lastActivityAt = Date.now();
        const area = String(msg.area || '').trim();
        const label = String(msg.label || area).trim();
        if (area) {
          try {
            liveSession.sendClientContent({
              turns: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `Operator is now focusing camera on inspection zone: ${area} (${label}). Analyze incoming frames for this zone and call report_cylinder_inspection with updated findings and guidance.`,
                    },
                  ],
                },
              ],
              turnComplete: true,
            });
          } catch {
            // ignore
          }
        }
        return;
      }

      if (msg.type === 'VIDEO_FRAME') {
        if (isPaused) return;
        const now = Date.now();
        if (now - lastFrameSentAt < MIN_FRAME_INTERVAL_MS) {
          sendJson({ type: 'FRAME_THROTTLED' });
          return;
        }

        const mimeType = msg.mimeType || 'image/jpeg';
        if (mimeType !== 'image/jpeg') {
          sendJson({ type: 'ERROR', code: 'UNSUPPORTED_FRAME_FORMAT', message: 'Hanya frame JPEG sementara yang didukung.' });
          return;
        }

        let frameData = typeof msg.frameBase64 === 'string' ? msg.frameBase64 : '';
        if (!frameData || frameData.length > MAX_FRAME_BASE64_BYTES) {
          frameData = '';
          sendJson({ type: 'ERROR', code: 'INVALID_FRAME_SIZE', message: 'Ukuran frame melebihi batas atau kosong.' });
          return;
        }

        lastFrameSentAt = now;
        lastActivityAt = now;
        if (firstFrameSentAt === 0) {
          firstFrameSentAt = now;
        }
        framesSent += 1;

        try {
          // Volatile memory forwarding only — frameData is never logged, written to disk, or saved to DB
          liveSession.sendRealtimeInput({
            video: { data: frameData, mimeType: 'image/jpeg' },
          });

          if (framesSent === 1 || framesSent % 3 === 0) {
            const areaHint = msg.activeArea ? ` Focus zone: ${msg.activeArea}.` : '';
            liveSession.sendClientContent({
              turns: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `Evaluate latest live cylinder frame.${areaHint} Call report_cylinder_inspection with exact findings (DETECTED / NOT_DETECTED / NOT_ASSESSABLE). Never certify safe.`,
                    },
                  ],
                },
              ],
              turnComplete: true,
            });
          }

          sendJson({
            type: 'FRAME_ACK',
            framesSent,
            sessionDurationSec: Math.round((now - sessionStartedAt) / 1000),
          });
        } catch (err: unknown) {
          const rawMsg = err instanceof Error ? err.message : 'Gagal mengirim frame ke Gemini Live API.';
          const classified = classifyGeminiLiveError(rawMsg);
          sendJson({ type: 'ERROR', code: classified.code === 'GEMINI_LIVE_ERROR' ? 'FRAME_FORWARD_FAILED' : classified.code, message: classified.message });
        } finally {
          frameData = '';
        }
      }
    });
  });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/ws/live-inspection') {
      if (!isAllowedWebSocketOrigin(request.headers.origin, request.headers.host)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nUntrusted WebSocket Origin');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  return wss;
}

export async function startServer() {
  const deps = initStarterTierDeps();
  const app = createStarterTierExpressApp(deps);

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  attachLiveInspectionWebSocket(server, deps);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Cylinder Inventory & Live AI Inspection server (Starter Tier) listening on port ${PORT}`);
  });
}

if (!process.env.DISABLE_SERVER_AUTOSTART) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
