import type { PhoenixState } from '../types/phoenix';
import { sanitizeHttpUrl } from '../utils/safety';

export const VAULT_META_STORAGE_KEY = 'phoenix_vault_meta_v1';
export const MAX_VAULT_BYTES = 512 * 1024;
const MIN_PASSPHRASE_LENGTH = 6;
const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export interface EncryptedVaultPayload {
  v: 1;
  salt: string;
  iv: string;
  ct: string;
  updatedAt: number;
}

export interface VaultLocalMeta {
  lastBackupAt?: number;
  lastBackupBytes?: number;
  rememberPassphrase?: boolean;
  savedPassphrase?: string;
}

export interface PushBackupResult {
  updatedAt: number;
  bytes: number;
}

export interface PullBackupResult {
  state: PhoenixState;
  updatedAt: number;
  bytes: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function assertWebCrypto(): SubtleCrypto {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Encrypted cloud backup requires a secure HTTPS browser context.');
  }
  return crypto.subtle;
}

function validatePassphrase(passphrase: string): string {
  const clean = passphrase.trim();
  if (clean.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  }
  return clean;
}

export function normalizeWorkerUrl(workerUrl: string): string {
  const trimmed = workerUrl.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const sanitized = sanitizeHttpUrl(withScheme);
  if (!sanitized) return '';
  try {
    const parsed = new URL(sanitized);
    const isLocal =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]';
    if (!isLocal && parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, i + CHUNK_SIZE);
    let part = '';
    for (let j = 0; j < chunk.length; j += 1) {
      part += String.fromCharCode(chunk[j]);
    }
    binary += part;
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function deriveVaultId(cleanPassphrase: string): Promise<string> {
  const subtle = assertWebCrypto();
  const digest = await subtle.digest(
    'SHA-256',
    textEncoder.encode(`phoenix-vault-v1:${cleanPassphrase}`)
  );
  return bytesToHex(new Uint8Array(digest));
}

async function deriveAesKey(
  cleanPassphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  usage: 'encrypt' | 'decrypt'
): Promise<CryptoKey> {
  const subtle = assertWebCrypto();
  const baseKey = await subtle.importKey(
    'raw',
    textEncoder.encode(cleanPassphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage]
  );
}

function isEncryptedVaultPayload(value: unknown): value is EncryptedVaultPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.v === 1 &&
    typeof obj.salt === 'string' &&
    obj.salt.length > 0 &&
    typeof obj.iv === 'string' &&
    obj.iv.length > 0 &&
    typeof obj.ct === 'string' &&
    obj.ct.length > 0 &&
    typeof obj.updatedAt === 'number' &&
    Number.isFinite(obj.updatedAt)
  );
}

export function loadVaultMeta(): VaultLocalMeta {
  try {
    const raw = localStorage.getItem(VAULT_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const obj = parsed as Record<string, unknown>;
    const meta: VaultLocalMeta = {};
    if (typeof obj.lastBackupAt === 'number' && Number.isFinite(obj.lastBackupAt)) {
      meta.lastBackupAt = obj.lastBackupAt;
    }
    if (typeof obj.lastBackupBytes === 'number' && Number.isFinite(obj.lastBackupBytes)) {
      meta.lastBackupBytes = obj.lastBackupBytes;
    }
    if (typeof obj.rememberPassphrase === 'boolean') {
      meta.rememberPassphrase = obj.rememberPassphrase;
    }
    if (meta.rememberPassphrase && typeof obj.savedPassphrase === 'string') {
      meta.savedPassphrase = obj.savedPassphrase;
    }
    return meta;
  } catch {
    return {};
  }
}

export function saveVaultMeta(meta: VaultLocalMeta): void {
  try {
    const clean: VaultLocalMeta = {
      ...(meta.lastBackupAt !== undefined ? { lastBackupAt: meta.lastBackupAt } : {}),
      ...(meta.lastBackupBytes !== undefined ? { lastBackupBytes: meta.lastBackupBytes } : {}),
      ...(meta.rememberPassphrase !== undefined
        ? { rememberPassphrase: meta.rememberPassphrase }
        : {}),
      ...(meta.rememberPassphrase && meta.savedPassphrase
        ? { savedPassphrase: meta.savedPassphrase }
        : {}),
    };
    localStorage.setItem(VAULT_META_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota/access errors
  }
}

export function formatVaultBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  return kb >= 10 ? `${Math.round(kb)} KB` : `${kb.toFixed(1)} KB`;
}

export async function pushEncryptedBackup(
  workerUrl: string,
  passphrase: string,
  state: PhoenixState
): Promise<PushBackupResult> {
  const subtle = assertWebCrypto();
  const cleanPassphrase = validatePassphrase(passphrase);
  const baseUrl = normalizeWorkerUrl(workerUrl);
  if (!baseUrl) {
    throw new Error('Enter a valid Cloudflare Worker URL (https://…) first.');
  }

  const vaultId = await deriveVaultId(cleanPassphrase);
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAesKey(cleanPassphrase, salt, 'encrypt');

  const plaintext = textEncoder.encode(JSON.stringify(state));
  const cipherBuffer = await subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  const updatedAt = Date.now();

  const payload: EncryptedVaultPayload = {
    v: 1,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuffer)),
    updatedAt,
  };

  const payloadBytes = textEncoder.encode(JSON.stringify(payload)).byteLength;
  if (payloadBytes > MAX_VAULT_BYTES) {
    throw new Error(
      `Encrypted backup (${formatVaultBytes(payloadBytes)}) exceeds the 512 KB vault limit.`
    );
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/backup/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vaultId, payload }),
    });
  } catch {
    throw new Error('Could not reach Cloudflare Worker. Check your connection and Worker URL.');
  }

  let body: { ok?: boolean; updatedAt?: number; bytes?: number; error?: string } | null = null;
  try {
    body = (await res.json()) as {
      ok?: boolean;
      updatedAt?: number;
      bytes?: number;
      error?: string;
    };
  } catch {
    body = null;
  }

  if (!res.ok || !body?.ok) {
    throw new Error(body?.error || `Cloud backup failed (HTTP ${res.status}).`);
  }

  const finalUpdatedAt =
    typeof body.updatedAt === 'number' && Number.isFinite(body.updatedAt)
      ? body.updatedAt
      : updatedAt;
  const finalBytes =
    typeof body.bytes === 'number' && Number.isFinite(body.bytes) ? body.bytes : payloadBytes;

  const existingMeta = loadVaultMeta();
  saveVaultMeta({
    ...existingMeta,
    lastBackupAt: finalUpdatedAt,
    lastBackupBytes: finalBytes,
  });

  return { updatedAt: finalUpdatedAt, bytes: finalBytes };
}

export async function pullEncryptedBackup(
  workerUrl: string,
  passphrase: string
): Promise<PullBackupResult> {
  const subtle = assertWebCrypto();
  const cleanPassphrase = validatePassphrase(passphrase);
  const baseUrl = normalizeWorkerUrl(workerUrl);
  if (!baseUrl) {
    throw new Error('Enter a valid Cloudflare Worker URL (https://…) first.');
  }

  const vaultId = await deriveVaultId(cleanPassphrase);

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/backup/pull?vault=${encodeURIComponent(vaultId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new Error('Could not reach Cloudflare Worker. Check your connection and Worker URL.');
  }

  if (res.status === 404) {
    throw new Error('No cloud backup found for this passphrase');
  }

  let body: { ok?: boolean; payload?: unknown; error?: string } | null = null;
  try {
    body = (await res.json()) as { ok?: boolean; payload?: unknown; error?: string };
  } catch {
    body = null;
  }

  if (!res.ok || !body?.ok) {
    throw new Error(body?.error || `Failed to fetch cloud backup (HTTP ${res.status}).`);
  }

  if (!isEncryptedVaultPayload(body.payload)) {
    throw new Error('Wrong passphrase or corrupted backup');
  }

  const payload = body.payload;
  const bytes = textEncoder.encode(JSON.stringify(payload)).byteLength;

  try {
    const salt = base64ToBytes(payload.salt);
    const iv = base64ToBytes(payload.iv);
    const ct = base64ToBytes(payload.ct);
    if (salt.byteLength !== SALT_BYTES || iv.byteLength !== IV_BYTES || ct.byteLength === 0) {
      throw new Error('Malformed vault payload');
    }

    const key = await deriveAesKey(cleanPassphrase, salt, 'decrypt');
    const plainBuffer = await subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    const jsonText = textDecoder.decode(plainBuffer);
    const parsed: unknown = JSON.parse(jsonText, (k, val) =>
      k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : val
    );

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Decrypted payload is not a valid Phoenix state');
    }

    return {
      state: parsed as PhoenixState,
      updatedAt: payload.updatedAt,
      bytes,
    };
  } catch {
    throw new Error('Wrong passphrase or corrupted backup');
  }
}
