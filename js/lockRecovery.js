// Recovery code for the biometric fallback lock.
// Only a hash is written to settings (bioRecoveryHash). The code itself is
// shown once, when biometrics are registered, and is never persisted.
import { getSettings, updateSettings, hashPin } from './data.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BODY_LENGTH = 16;
const PREFIX = 'DPOS';

export function generateRecoveryCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(BODY_LENGTH));
  const body = Array.from(bytes).map((b) => ALPHABET[b % ALPHABET.length]).join('');
  return PREFIX + '-' + body.replace(/(.{4})(?=.)/g, '$1-');
}

export function normalizeRecoveryCode(code) {
  const compact = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = compact.length === BODY_LENGTH + PREFIX.length && compact.startsWith(PREFIX)
    ? compact.slice(PREFIX.length)
    : compact;
  if (body.length !== BODY_LENGTH) return '';
  for (const ch of body) if (!ALPHABET.includes(ch)) return '';
  return body;
}

export async function hashRecoveryCode(code) {
  const normalized = normalizeRecoveryCode(code);
  if (!normalized) return '';
  return await hashPin('lock-recovery:' + normalized);
}

export async function hasRecoveryCode() {
  const s = await getSettings();
  return !!s.bioRecoveryHash;
}

export async function verifyRecoveryCode(code) {
  const normalized = normalizeRecoveryCode(code);
  if (!normalized) return false;
  const s = await getSettings();
  if (!s.bioRecoveryHash) return false;
  return s.bioRecoveryHash === (await hashRecoveryCode(normalized));
}

// Creates (or rotates) the recovery code. Returns the plaintext code so the
// caller can show it once; only its hash is stored in settings.
export async function issueRecoveryCode() {
  const code = generateRecoveryCode();
  await setRecoveryCode(code);
  return code;
}

// Stores only the hash of an already generated code. Saving settings notifies
// listeners, so callers should show the code after this resolves.
export async function setRecoveryCode(code) {
  const hash = await hashRecoveryCode(code);
  if (!hash) throw new Error('could not create recovery code');
  await updateSettings({ bioRecoveryHash: hash });
}
