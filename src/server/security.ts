import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAX_AUDIO_BYTES = 12 * 1024 * 1024; // 12 MB
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);
export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
]);

export const UPLOAD_DIR = path.resolve(process.cwd(), 'storage', 'private_uploads');
export const AUDIO_UPLOAD_DIR = path.resolve(process.cwd(), 'storage', 'private_audio');
export const SHOWCASE_ASSETS_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');

export const SHOWCASE_ASSET_ALLOWLIST = new Set([
  'couple_golden_coast_1797392145984.jpg',
  'couple_cafe_morning_1797392149378.jpg',
  'couple_autumn_stroll_1797392149977.jpg',
  'couple_rooftop_twilight_1797392149447.jpg',
  'couple_picnic_meadow_1797392151504.jpg',
]);

export function ensureStorageDirectories(): void {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.mkdirSync(AUDIO_UPLOAD_DIR, { recursive: true });
}

export function isValidPinFormat(pin: string): boolean {
  return /^(?:\d{4}|\d{6})$/.test(pin);
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPinHash(pin: string, storedHash: string): boolean {
  if (!storedHash.startsWith('scrypt:')) {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3) {
    return false;
  }
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) {
    return false;
  }
  const expectedBuffer = Buffer.from(hexDigest, 'hex');
  const derivedBuffer = crypto.scryptSync(pin, salt, 64);
  if (expectedBuffer.length !== derivedBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuffer, derivedBuffer);
}

export function verifyPlaintextConstantTime(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function verifyTimingSafeString(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = crypto.createHash('sha256').update(a).digest();
  const bufB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generatePinSessionCredentials(): {
  rawSessionId: string;
  sessionIdHash: string;
  csrfToken: string;
} {
  const rawSessionId = crypto.randomBytes(32).toString('hex');
  const sessionIdHash = hashToken(rawSessionId);
  const csrfToken = crypto.randomBytes(24).toString('hex');
  return { rawSessionId, sessionIdHash, csrfToken };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createShareSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const suffix = crypto.randomBytes(4).toString('hex');
  return base ? `${base}-${suffix}` : `surprise-${suffix}`;
}

export interface ValidatedImageResult {
  canonicalMime: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
}

export function validateImageBuffer(
  buffer: Buffer,
  declaredMime: string,
  originalName: string
): ValidatedImageResult | null {
  if (!buffer || buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    return null;
  }

  const normalizedMime = declaredMime.toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime)) {
    return null;
  }

  const ext = path.extname(originalName).toLowerCase();
  if (ext && !['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
    return null;
  }

  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (isJpeg && (normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg')) {
    return { canonicalMime: 'image/jpeg', extension: 'jpg' };
  }
  if (isPng && normalizedMime === 'image/png') {
    return { canonicalMime: 'image/png', extension: 'png' };
  }
  if (isWebp && normalizedMime === 'image/webp') {
    return { canonicalMime: 'image/webp', extension: 'webp' };
  }

  return null;
}

export function validateAudioBuffer(
  buffer: Buffer,
  declaredMime: string,
  originalName: string
): { canonicalMime: string; extension: 'mp3' | 'wav' | 'ogg' | 'webm' } | null {
  if (!buffer || buffer.length === 0 || buffer.length > MAX_AUDIO_BYTES) {
    return null;
  }
  const normalizedMime = declaredMime.toLowerCase().trim();
  if (!ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime)) {
    return null;
  }
  const ext = path.extname(originalName).toLowerCase();
  if (!['.mp3', '.wav', '.ogg', '.webm'].includes(ext)) {
    return null;
  }
  const isMp3 =
    (buffer.length >= 3 && buffer.subarray(0, 3).toString('ascii') === 'ID3') ||
    (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
  const isWav =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE';
  const isOgg = buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS';
  const isWebm =
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3;

  if (ext === '.mp3' && isMp3) return { canonicalMime: 'audio/mpeg', extension: 'mp3' };
  if (ext === '.wav' && isWav) return { canonicalMime: 'audio/wav', extension: 'wav' };
  if (ext === '.ogg' && isOgg) return { canonicalMime: 'audio/ogg', extension: 'ogg' };
  if (ext === '.webm' && isWebm) return { canonicalMime: 'audio/webm', extension: 'webm' };
  return null;
}

export function generateSafeImageFilename(extension: 'jpg' | 'png' | 'webp'): string {
  return `upload:${crypto.randomUUID()}.${extension}`;
}

export function generateSafeAudioFilename(extension: 'mp3' | 'wav' | 'ogg' | 'webm'): string {
  return `audio:${crypto.randomUUID()}.${extension}`;
}

export function resolveStoredImagePath(storedImagePath: string): string | null {
  if (storedImagePath.startsWith('upload:')) {
    const filename = path.basename(storedImagePath.slice('upload:'.length));
    if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(filename)) {
      return null;
    }
    const resolved = path.resolve(UPLOAD_DIR, filename);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
      return null;
    }
    return resolved;
  }

  if (storedImagePath.startsWith('asset:')) {
    const filename = path.basename(storedImagePath.slice('asset:'.length));
    if (!SHOWCASE_ASSET_ALLOWLIST.has(filename)) {
      return null;
    }
    const resolved = path.resolve(SHOWCASE_ASSETS_DIR, filename);
    if (!resolved.startsWith(SHOWCASE_ASSETS_DIR + path.sep)) {
      return null;
    }
    return resolved;
  }

  return null;
}

export function resolveStoredAudioPath(storedAudioPath: string): string | null {
  if (!storedAudioPath.startsWith('audio:')) return null;
  const filename = path.basename(storedAudioPath.slice('audio:'.length));
  if (!/^[a-f0-9-]+\.(mp3|wav|ogg|webm)$/i.test(filename)) {
    return null;
  }
  const resolved = path.resolve(AUDIO_UPLOAD_DIR, filename);
  if (!resolved.startsWith(AUDIO_UPLOAD_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function deleteUploadedFileIfPrivate(storedImagePath: string): void {
  if (!storedImagePath.startsWith('upload:')) {
    return;
  }
  const resolved = resolveStoredImagePath(storedImagePath);
  if (resolved && fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
}

export function deleteUploadedAudioIfPrivate(storedAudioPath: string | null): void {
  if (!storedAudioPath || !storedAudioPath.startsWith('audio:')) {
    return;
  }
  const resolved = resolveStoredAudioPath(storedAudioPath);
  if (resolved && fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
}
