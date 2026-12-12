import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

// Ephemeral fallback signing key when SESSION_SECRET is unset in env
const EPHEMERAL_SIGNING_KEY = crypto.randomBytes(32);

function getSigningKey(): Buffer | string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  return EPHEMERAL_SIGNING_KEY;
}

// Strict SSRF allowlist for outbound environmental telemetry requests
const ALLOWED_UPSTREAM_HOSTS = new Set([
  'air-quality-api.open-meteo.com',
  'geocoding-api.open-meteo.com',
]);

export async function fetchTrustedUpstream(rawUrl: string, timeoutMs = 10000): Promise<globalThis.Response> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Blocked non-HTTPS upstream request');
  }
  if (!ALLOWED_UPSTREAM_HOSTS.has(parsed.hostname)) {
    throw new Error(`Blocked untrusted upstream host: ${parsed.hostname}`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(parsed.toString(), {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AirAware-Server/1.0',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
}

interface RateBucket {
  timestamps: number[];
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  bucketName: string;
}) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.ip) || 'unknown';
    const key = `${options.bucketName}:${clientIp}`;

    const entry = buckets.get(key) ?? { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((ts) => now - ts < options.windowMs);

    if (entry.timestamps.length >= options.maxRequests) {
      const oldest = entry.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((options.windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: `Rate limit exceeded for ${options.bucketName}. Please retry in ${retryAfterSec} seconds.`,
      });
      return;
    }

    entry.timestamps.push(now);
    buckets.set(key, entry);

    // Periodic cleanup to keep memory bounded
    if (buckets.size > 2000) {
      for (const [k, b] of buckets.entries()) {
        if (b.timestamps.every((ts) => now - ts >= options.windowMs)) {
          buckets.delete(k);
        }
      }
    }

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - entry.timestamps.length)));
    next();
  };
}

export function validateCoordinates(latRaw: unknown, lonRaw: unknown): { lat: number; lon: number } | null {
  const lat = typeof latRaw === 'number' ? latRaw : Number(latRaw);
  const lon = typeof lonRaw === 'number' ? lonRaw : Number(lonRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return {
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
  };
}

export function sanitizeCityQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim();
  if (cleaned.length < 2 || cleaned.length > 80) return null;
  if (!/^[\p{L}\p{N}\s,.'\-()]+$/u.test(cleaned)) return null;
  return cleaned;
}

export type SensitivityProfile = 'general' | 'sensitive' | 'respiratory' | 'athlete';

export interface SavedLocationRecord {
  id: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
}

export interface UserPreferences {
  sensitivityProfile: SensitivityProfile;
  alertThreshold: number;
  savedLocations: SavedLocationRecord[];
}

export interface StoredUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  createdAt: string;
  lastLoginAt: string;
  preferences: UserPreferences;
}

interface DataStoreShape {
  users: StoredUser[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'airaware-users.json');

function ensureStoreFile(): void {
  if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path');
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial: DataStoreShape = { users: [] };
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
  }
}

export function readUserStore(): DataStoreShape {
  ensureStoreFile();
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as DataStoreShape;
    if (!parsed || !Array.isArray(parsed.users)) {
      return { users: [] };
    }
    return parsed;
  } catch {
    return { users: [] };
  }
}

export function writeUserStore(store: DataStoreShape): void {
  ensureStoreFile();
  const tmpPath = path.resolve(DATA_DIR, `airaware-users.${crypto.randomUUID()}.tmp`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temp store path');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) return resolve(false);
    const keyBuf = Buffer.from(keyHex, 'hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      if (keyBuf.length !== derivedKey.length) return resolve(false);
      resolve(crypto.timingSafeEqual(keyBuf, derivedKey));
    });
  });
}

export interface SessionClaims {
  sub: string;
  email: string;
  name: string;
  jti: string;
  iat: number;
  exp: number;
}

const revokedTokenIds = new Set<string>();

export function signSessionToken(user: Pick<StoredUser, 'id' | 'email' | 'name'>): {
  token: string;
  expiresAt: string;
  jti: string;
} {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + 24 * 60 * 60;
  const jti = crypto.randomUUID();
  const claims: SessionClaims = {
    sub: user.id,
    email: user.email,
    name: user.name,
    jti,
    iat: nowSec,
    exp: expSec,
  };

  const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningKey())
    .update(payloadB64)
    .digest('base64url');

  return {
    token: `${payloadB64}.${signature}`,
    expiresAt: new Date(expSec * 1000).toISOString(),
    jti,
  };
}

export function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionClaims;
    if (!claims || typeof claims.sub !== 'string' || typeof claims.exp !== 'number' || typeof claims.jti !== 'string') {
      return null;
    }
    if (claims.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (revokedTokenIds.has(claims.jti)) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

export function revokeSessionToken(jti: string): void {
  revokedTokenIds.add(jti);
  if (revokedTokenIds.size > 5000) {
    const first = revokedTokenIds.values().next().value;
    if (first) revokedTokenIds.delete(first);
  }
}

export interface AuthenticatedRequest extends Request {
  userClaims?: SessionClaims;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Session is invalid, expired, or revoked. Please sign in again.' });
    return;
  }
  req.userClaims = claims;
  next();
}

export function validatePreferencesInput(raw: unknown): UserPreferences | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const validProfiles: SensitivityProfile[] = ['general', 'sensitive', 'respiratory', 'athlete'];
  if (typeof obj.sensitivityProfile !== 'string' || !validProfiles.includes(obj.sensitivityProfile as SensitivityProfile)) {
    return null;
  }

  const threshold = Number(obj.alertThreshold);
  if (!Number.isFinite(threshold) || threshold < 25 || threshold > 300) {
    return null;
  }

  if (!Array.isArray(obj.savedLocations) || obj.savedLocations.length > 12) {
    return null;
  }

  const cleanedLocations: SavedLocationRecord[] = [];
  for (const item of obj.savedLocations) {
    if (!item || typeof item !== 'object') return null;
    const loc = item as Record<string, unknown>;
    const coords = validateCoordinates(loc.lat, loc.lon);
    const name = typeof loc.name === 'string' ? loc.name.trim().slice(0, 80) : '';
    const country = typeof loc.country === 'string' ? loc.country.trim().slice(0, 60) : '';
    const id = typeof loc.id === 'string' ? loc.id.trim().slice(0, 80) : '';
    if (!coords || !name || !id) return null;
    cleanedLocations.push({
      id,
      name,
      country,
      lat: coords.lat,
      lon: coords.lon,
    });
  }

  return {
    sensitivityProfile: obj.sensitivityProfile as SensitivityProfile,
    alertThreshold: Math.round(threshold),
    savedLocations: cleanedLocations,
  };
}
