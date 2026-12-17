import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  db,
  getAppSetting,
  setAppSetting,
  type DbMusicTrack,
  type DbSurprise,
  type DbSurprisePhoto,
} from './src/server/db.ts';
import {
  createShareSlug,
  deleteUploadedAudioIfPrivate,
  deleteUploadedFileIfPrivate,
  ensureStorageDirectories,
  generateSafeAudioFilename,
  generateSafeImageFilename,
  generatePinSessionCredentials,
  hashPin,
  hashToken,
  isValidPinFormat,
  MAX_AUDIO_BYTES,
  MAX_IMAGE_BYTES,
  resolveStoredAudioPath,
  resolveStoredImagePath,
  validateAudioBuffer,
  validateImageBuffer,
  verifyPinHash,
  verifyPlaintextConstantTime,
  verifyTimingSafeString,
} from './src/server/security.ts';

const PORT = Number(process.env.PORT) || 3000;
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const VALID_DISPLAY_STYLES = new Set([
  'romantic_gallery',
  'animated_slideshow',
  'polaroid_frames',
  'memory_timeline',
  'heart_frames',
  'rotating_3d',
  'photo_collage',
]);

ensureStorageDirectories();

interface PinSessionRow {
  session_id_hash: string;
  csrf_token: string;
  expires_at: string;
  created_at: string;
}

interface PinRateLimitRow {
  client_key: string;
  failed_attempts: number;
  locked_until: string | null;
  last_attempt_at: string;
}

interface PinRequest extends Request {
  pinSession?: PinSessionRow;
  targetSurprise?: DbSurprise;
}

const uploadPhotoMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 12 },
});

const uploadAudioMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES, files: 1 },
});

function getConfiguredEnvPin(): string | null {
  const raw = (process.env.SURPRISE_ADMIN_PIN || '').trim();
  return isValidPinFormat(raw) ? raw : null;
}

function isPinConfigured(): boolean {
  return Boolean(getConfiguredEnvPin() || getAppSetting('pin_hash'));
}

function getConfiguredPinLength(): 4 | 6 {
  const envPin = getConfiguredEnvPin();
  if (envPin) return envPin.length === 6 ? 6 : 4;
  const storedLen = getAppSetting('pin_length');
  return storedLen === '6' ? 6 : 4;
}

function getSessionTtlMinutes(): number {
  const raw = Number(getAppSetting('session_ttl_minutes') || '120');
  if (!Number.isFinite(raw) || raw < 5 || raw > 1440) return 120;
  return Math.round(raw);
}

function getClientRateLimitKey(req: Request): string {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return hashToken(`pin-rl:${ip}`).slice(0, 32);
}

function checkPinRateLimit(clientKey: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const row = db
    .prepare('SELECT * FROM pin_rate_limits WHERE client_key = ?')
    .get(clientKey) as PinRateLimitRow | undefined;

  if (!row || !row.locked_until) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const lockedUntilMs = Date.parse(row.locked_until);
  const nowMs = Date.now();
  if (lockedUntilMs > nowMs) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((lockedUntilMs - nowMs) / 1000),
    };
  }

  // Cooldown expired, reset attempts
  db.prepare('DELETE FROM pin_rate_limits WHERE client_key = ?').run(clientKey);
  return { allowed: true, retryAfterSeconds: 0 };
}

function recordPinFailure(clientKey: string): {
  attemptsRemaining: number;
  locked: boolean;
  retryAfterSeconds: number;
} {
  const nowIso = new Date().toISOString();
  const existing = db
    .prepare('SELECT * FROM pin_rate_limits WHERE client_key = ?')
    .get(clientKey) as PinRateLimitRow | undefined;

  const nextAttempts = (existing?.failed_attempts || 0) + 1;
  if (nextAttempts >= MAX_PIN_ATTEMPTS) {
    const lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString();
    db.prepare(
      `INSERT INTO pin_rate_limits (client_key, failed_attempts, locked_until, last_attempt_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(client_key) DO UPDATE SET
         failed_attempts = excluded.failed_attempts,
         locked_until = excluded.locked_until,
         last_attempt_at = excluded.last_attempt_at`
    ).run(clientKey, nextAttempts, lockedUntil, nowIso);
    return {
      attemptsRemaining: 0,
      locked: true,
      retryAfterSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
    };
  }

  db.prepare(
    `INSERT INTO pin_rate_limits (client_key, failed_attempts, locked_until, last_attempt_at)
     VALUES (?, ?, NULL, ?)
     ON CONFLICT(client_key) DO UPDATE SET
       failed_attempts = excluded.failed_attempts,
       locked_until = NULL,
       last_attempt_at = excluded.last_attempt_at`
  ).run(clientKey, nextAttempts, nowIso);

  return {
    attemptsRemaining: MAX_PIN_ATTEMPTS - nextAttempts,
    locked: false,
    retryAfterSeconds: 0,
  };
}

function clearPinFailures(clientKey: string): void {
  db.prepare('DELETE FROM pin_rate_limits WHERE client_key = ?').run(clientKey);
}

function verifySubmittedPin(pin: string): boolean {
  const envPin = getConfiguredEnvPin();
  if (envPin) {
    return verifyPlaintextConstantTime(pin, envPin);
  }
  const storedHash = getAppSetting('pin_hash');
  if (!storedHash) return false;
  return verifyPinHash(pin, storedHash);
}

function createFreshSession(previousSessionHeader?: string): {
  token: string;
  csrfToken: string;
  expiresAt: string;
} {
  // Regenerate session ID and remove any previous session ID
  if (previousSessionHeader && previousSessionHeader.startsWith('Bearer ')) {
    const prevRaw = previousSessionHeader.slice('Bearer '.length).trim();
    if (prevRaw) {
      db.prepare('DELETE FROM pin_sessions WHERE session_id_hash = ?').run(hashToken(prevRaw));
    }
  }

  const now = new Date();
  const ttlMs = getSessionTtlMinutes() * 60 * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();
  const { rawSessionId, sessionIdHash, csrfToken } = generatePinSessionCredentials();

  // Prune expired sessions
  db.prepare('DELETE FROM pin_sessions WHERE expires_at <= ?').run(now.toISOString());

  db.prepare(
    'INSERT INTO pin_sessions (session_id_hash, csrf_token, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(sessionIdHash, csrfToken, expiresAt, now.toISOString());

  return { token: rawSessionId, csrfToken, expiresAt };
}

function formatTrackResponse(track: DbMusicTrack | undefined | null, publicSlug?: string) {
  if (!track) return null;
  let audioUrl: string | null = null;
  if (track.source_type === 'upload') {
    audioUrl = publicSlug
      ? `/api/public/surprises/${encodeURIComponent(publicSlug)}/music/file`
      : `/api/music/${encodeURIComponent(track.id)}/file`;
  }
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    mood: track.mood,
    duration_label: track.duration_label,
    source_type: track.source_type,
    preset_key: track.preset_key,
    audio_url: audioUrl,
    created_at: track.created_at,
  };
}

function formatSurpriseResponse(
  surprise: DbSurprise,
  photos: DbSurprisePhoto[],
  mode: 'owner' | 'public'
) {
  const track = surprise.music_track_id
    ? (db
        .prepare('SELECT * FROM music_tracks WHERE id = ?')
        .get(surprise.music_track_id) as DbMusicTrack | undefined)
    : undefined;

  return {
    id: surprise.id,
    title: surprise.title,
    partner_names: surprise.partner_names,
    romantic_message: surprise.romantic_message,
    display_style: surprise.display_style,
    music_track_id: surprise.music_track_id,
    music_track: formatTrackResponse(track, mode === 'public' ? surprise.share_slug : undefined),
    share_slug: surprise.share_slug,
    is_published: Boolean(surprise.is_published),
    is_showcase: Boolean(surprise.is_showcase),
    created_at: surprise.created_at,
    updated_at: surprise.updated_at,
    photos: photos.map((p) => ({
      id: p.id,
      surprise_id: p.surprise_id,
      image_url:
        mode === 'public'
          ? `/api/public/surprises/${encodeURIComponent(surprise.share_slug)}/photos/${encodeURIComponent(p.id)}/file`
          : `/api/surprises/${encodeURIComponent(surprise.id)}/photos/${encodeURIComponent(p.id)}/file`,
      caption: p.caption,
      memory_description: p.memory_description,
      memory_date: p.memory_date,
      display_order: p.display_order,
      mime_type: p.mime_type,
      file_size: p.file_size,
      created_at: p.created_at,
    })),
  };
}

function getPhotosForSurprise(surpriseId: string): DbSurprisePhoto[] {
  return db
    .prepare(
      `SELECT * FROM surprise_photos
       WHERE surprise_id = ?
       ORDER BY display_order ASC, created_at ASC`
    )
    .all(surpriseId) as DbSurprisePhoto[];
}

function getValidSessionFromRequest(req: Request): PinSessionRow | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const rawToken = header.slice('Bearer '.length).trim();
  if (!rawToken || rawToken.length < 16) return null;

  const sessionHash = hashToken(rawToken);
  const now = new Date().toISOString();
  const row = db
    .prepare('SELECT * FROM pin_sessions WHERE session_id_hash = ? AND expires_at > ?')
    .get(sessionHash, now) as PinSessionRow | undefined;

  return row || null;
}

function requirePinSession(req: PinRequest, res: Response, next: NextFunction): void {
  const session = getValidSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'PIN verification required or session expired.' });
    return;
  }
  req.pinSession = session;
  next();
}

function requireCsrf(req: PinRequest, res: Response, next: NextFunction): void {
  const session = req.pinSession;
  if (!session) {
    res.status(401).json({ error: 'Session required.' });
    return;
  }
  const submittedCsrf = String(req.headers['x-csrf-token'] || '');
  if (!submittedCsrf || !verifyTimingSafeString(submittedCsrf, session.csrf_token)) {
    res.status(403).json({ error: 'Invalid or missing CSRF token.' });
    return;
  }
  next();
}

function loadEditableSurprise(req: PinRequest, res: Response, next: NextFunction): void {
  const surpriseId = String(req.params.id || '');
  const surprise = db
    .prepare('SELECT * FROM surprises WHERE id = ? AND is_showcase = 0')
    .get(surpriseId) as DbSurprise | undefined;

  if (!surprise) {
    res.status(404).json({ error: 'Love surprise not found.' });
    return;
  }
  req.targetSurprise = surprise;
  next();
}

function sendStoredImageFile(
  res: Response,
  storedImagePath: string,
  mimeType: string,
  isPublic: boolean
): void {
  const resolved = resolveStoredImagePath(storedImagePath);
  if (!resolved || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Image file not found.' });
    return;
  }

  res.setHeader('Content-Type', mimeType || 'image/jpeg');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', isPublic ? 'public, max-age=86400' : 'private, no-store');
  res.sendFile(resolved);
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // =========================================================================
  // PIN LOCK & SESSION ROUTES
  // =========================================================================

  app.get('/api/pin/status', (req: Request, res: Response) => {
    const session = getValidSessionFromRequest(req);
    res.json({
      configured: isPinConfigured(),
      unlocked: Boolean(session),
      pinLength: getConfiguredPinLength(),
      envManaged: Boolean(getConfiguredEnvPin()),
      expiresAt: session?.expires_at,
    });
  });

  app.post('/api/pin/setup', (req: Request, res: Response) => {
    if (isPinConfigured()) {
      res.status(409).json({ error: 'A private PIN has already been configured.' });
      return;
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!isValidPinFormat(pin)) {
      res.status(400).json({ error: 'PIN must be exactly 4 or 6 numeric digits.' });
      return;
    }

    const pinHash = hashPin(pin);
    setAppSetting('pin_hash', pinHash);
    setAppSetting('pin_length', String(pin.length));

    const session = createFreshSession();
    res.status(201).json({
      token: session.token,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      pinLength: pin.length === 6 ? 6 : 4,
    });
  });

  app.post('/api/pin/unlock', (req: Request, res: Response) => {
    if (!isPinConfigured()) {
      res.status(400).json({ error: 'No PIN is configured yet. Please set a private PIN first.' });
      return;
    }

    const clientKey = getClientRateLimitKey(req);
    const rateCheck = checkPinRateLimit(clientKey);
    if (!rateCheck.allowed) {
      res.status(429).json({
        error: `Too many incorrect PIN attempts. Try again in ${rateCheck.retryAfterSeconds} seconds.`,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!isValidPinFormat(pin)) {
      res.status(400).json({ error: 'Enter a valid 4 or 6 digit numeric PIN.' });
      return;
    }

    if (!verifySubmittedPin(pin)) {
      const failure = recordPinFailure(clientKey);
      if (failure.locked) {
        res.status(429).json({
          error: `Incorrect PIN. Locked for ${failure.retryAfterSeconds} seconds after too many failed attempts.`,
          retryAfterSeconds: failure.retryAfterSeconds,
        });
        return;
      }
      res.status(401).json({
        error: `Incorrect PIN. ${failure.attemptsRemaining} attempt(s) remaining.`,
        attemptsRemaining: failure.attemptsRemaining,
      });
      return;
    }

    clearPinFailures(clientKey);
    const session = createFreshSession(req.headers.authorization);
    res.json({
      token: session.token,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      pinLength: getConfiguredPinLength(),
    });
  });

  app.post('/api/pin/change', requirePinSession, requireCsrf, (req: PinRequest, res: Response) => {
    if (getConfiguredEnvPin()) {
      res.status(400).json({
        error: 'PIN is currently managed by the SURPRISE_ADMIN_PIN environment secret.',
      });
      return;
    }

    const clientKey = getClientRateLimitKey(req);
    const rateCheck = checkPinRateLimit(clientKey);
    if (!rateCheck.allowed) {
      res.status(429).json({
        error: `Too many incorrect attempts. Try again in ${rateCheck.retryAfterSeconds} seconds.`,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }

    const currentPin =
      typeof req.body?.currentPin === 'string' ? req.body.currentPin.trim() : '';
    const newPin = typeof req.body?.newPin === 'string' ? req.body.newPin.trim() : '';

    if (!isValidPinFormat(currentPin) || !verifySubmittedPin(currentPin)) {
      const failure = recordPinFailure(clientKey);
      res.status(failure.locked ? 429 : 401).json({
        error: failure.locked
          ? `Too many incorrect attempts. Try again in ${failure.retryAfterSeconds} seconds.`
          : `Current PIN is incorrect. ${failure.attemptsRemaining} attempt(s) remaining.`,
      });
      return;
    }

    if (!isValidPinFormat(newPin)) {
      res.status(400).json({ error: 'New PIN must be exactly 4 or 6 numeric digits.' });
      return;
    }

    clearPinFailures(clientKey);
    setAppSetting('pin_hash', hashPin(newPin));
    setAppSetting('pin_length', String(newPin.length));

    // Invalidate all existing sessions and regenerate session ID + CSRF token
    db.prepare('DELETE FROM pin_sessions').run();
    const regenerated = createFreshSession();

    res.json({
      token: regenerated.token,
      csrfToken: regenerated.csrfToken,
      expiresAt: regenerated.expiresAt,
      pinLength: newPin.length === 6 ? 6 : 4,
    });
  });

  app.post('/api/pin/lock', requirePinSession, requireCsrf, (req: PinRequest, res: Response) => {
    if (req.pinSession) {
      db.prepare('DELETE FROM pin_sessions WHERE session_id_hash = ?').run(
        req.pinSession.session_id_hash
      );
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // PUBLIC SURPRISE VIEWER ROUTES (No PIN required for shared published links)
  // =========================================================================

  app.get('/api/public/showcase', (_req: Request, res: Response) => {
    const showcase = db
      .prepare('SELECT * FROM surprises WHERE is_showcase = 1 AND is_published = 1 LIMIT 1')
      .get() as DbSurprise | undefined;

    if (!showcase) {
      res.status(404).json({ error: 'Showcase not found.' });
      return;
    }

    const photos = getPhotosForSurprise(showcase.id);
    res.json(formatSurpriseResponse(showcase, photos, 'public'));
  });

  app.get('/api/public/surprises/:slug', (req: Request, res: Response) => {
    const slug = String(req.params.slug || '').trim();
    const surprise = db
      .prepare('SELECT * FROM surprises WHERE share_slug = ? AND is_published = 1')
      .get(slug) as DbSurprise | undefined;

    if (!surprise) {
      res.status(404).json({ error: 'This love surprise is private or does not exist.' });
      return;
    }

    const photos = getPhotosForSurprise(surprise.id);
    res.json(formatSurpriseResponse(surprise, photos, 'public'));
  });

  app.get('/api/public/surprises/:slug/photos/:photoId/file', (req: Request, res: Response) => {
    const slug = String(req.params.slug || '').trim();
    const photoId = String(req.params.photoId || '').trim();

    const surprise = db
      .prepare('SELECT * FROM surprises WHERE share_slug = ? AND is_published = 1')
      .get(slug) as DbSurprise | undefined;

    if (!surprise) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }

    const photo = db
      .prepare('SELECT * FROM surprise_photos WHERE id = ? AND surprise_id = ?')
      .get(photoId, surprise.id) as DbSurprisePhoto | undefined;

    if (!photo) {
      res.status(404).json({ error: 'Photo not found.' });
      return;
    }

    sendStoredImageFile(res, photo.image_path, photo.mime_type, true);
  });

  app.get('/api/public/surprises/:slug/music/file', (req: Request, res: Response) => {
    const slug = String(req.params.slug || '').trim();
    const surprise = db
      .prepare('SELECT * FROM surprises WHERE share_slug = ? AND is_published = 1')
      .get(slug) as DbSurprise | undefined;

    if (!surprise || !surprise.music_track_id) {
      res.status(404).json({ error: 'Music track not found.' });
      return;
    }

    const track = db
      .prepare('SELECT * FROM music_tracks WHERE id = ? AND source_type = ?')
      .get(surprise.music_track_id, 'upload') as DbMusicTrack | undefined;

    if (!track || !track.audio_path) {
      res.status(404).json({ error: 'Uploaded audio track not found.' });
      return;
    }

    const resolved = resolveStoredAudioPath(track.audio_path);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Audio file missing.' });
      return;
    }

    res.setHeader('Content-Type', track.mime_type || 'audio/mpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  // =========================================================================
  // PROTECTED DASHBOARD SETTINGS & MUSIC LIBRARY ROUTES
  // =========================================================================

  app.get('/api/settings', requirePinSession, (_req: PinRequest, res: Response) => {
    res.json({
      studio_name: getAppSetting('studio_name') || 'Private Keepsake Studio',
      default_display_style: getAppSetting('default_display_style') || 'romantic_gallery',
      enable_floating_hearts: getAppSetting('enable_floating_hearts') !== 'false',
      session_ttl_minutes: getSessionTtlMinutes(),
    });
  });

  app.patch(
    '/api/settings',
    requirePinSession,
    requireCsrf,
    (req: PinRequest, res: Response) => {
      const studioName =
        typeof req.body?.studio_name === 'string' ? req.body.studio_name.trim().slice(0, 80) : '';
      const defaultStyle =
        typeof req.body?.default_display_style === 'string' &&
        VALID_DISPLAY_STYLES.has(req.body.default_display_style)
          ? req.body.default_display_style
          : null;
      const floatingHearts =
        typeof req.body?.enable_floating_hearts === 'boolean'
          ? req.body.enable_floating_hearts
          : null;
      const ttlMinutes =
        typeof req.body?.session_ttl_minutes === 'number'
          ? Math.round(req.body.session_ttl_minutes)
          : null;

      if (studioName.length >= 2) {
        setAppSetting('studio_name', studioName);
      }
      if (defaultStyle) {
        setAppSetting('default_display_style', defaultStyle);
      }
      if (floatingHearts !== null) {
        setAppSetting('enable_floating_hearts', String(floatingHearts));
      }
      if (ttlMinutes !== null && ttlMinutes >= 5 && ttlMinutes <= 1440) {
        setAppSetting('session_ttl_minutes', String(ttlMinutes));
      }

      res.json({
        studio_name: getAppSetting('studio_name') || 'Private Keepsake Studio',
        default_display_style: getAppSetting('default_display_style') || 'romantic_gallery',
        enable_floating_hearts: getAppSetting('enable_floating_hearts') !== 'false',
        session_ttl_minutes: getSessionTtlMinutes(),
      });
    }
  );

  app.get('/api/music', requirePinSession, (_req: PinRequest, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM music_tracks ORDER BY source_type ASC, created_at DESC')
      .all() as DbMusicTrack[];
    res.json({ tracks: rows.map((t) => formatTrackResponse(t)) });
  });

  app.post(
    '/api/music/upload',
    requirePinSession,
    requireCsrf,
    uploadAudioMulter.single('audio'),
    (req: PinRequest, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select an MP3, WAV, OGG, or WEBM audio file.' });
        return;
      }

      const validated = validateAudioBuffer(file.buffer, file.mimetype, file.originalname);
      if (!validated) {
        res.status(400).json({
          error: 'Unsupported or invalid audio file. Only valid MP3, WAV, OGG, and WEBM files up to 12 MB are allowed.',
        });
        return;
      }

      const title =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 80)
          : file.originalname.replace(/\.[^.]+$/, '').slice(0, 80) || 'Custom Track';
      const artist =
        typeof req.body?.artist === 'string' && req.body.artist.trim()
          ? req.body.artist.trim().slice(0, 80)
          : 'Uploaded Audio';
      const mood =
        typeof req.body?.mood === 'string' && req.body.mood.trim()
          ? req.body.mood.trim().slice(0, 40)
          : 'Custom Soundtrack';

      const storedName = generateSafeAudioFilename(validated.extension);
      const resolvedPath = resolveStoredAudioPath(storedName);
      if (!resolvedPath) {
        res.status(500).json({ error: 'Could not store audio file safely.' });
        return;
      }

      fs.writeFileSync(resolvedPath, file.buffer, { mode: 0o600 });
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO music_tracks (
          id, title, artist, mood, duration_label, source_type, preset_key, audio_path, mime_type, created_at
        ) VALUES (?, ?, ?, ?, 'Custom', 'upload', NULL, ?, ?, ?)`
      ).run(id, title, artist, mood, storedName, validated.canonicalMime, now);

      const created = db.prepare('SELECT * FROM music_tracks WHERE id = ?').get(id) as DbMusicTrack;
      res.status(201).json({ track: formatTrackResponse(created) });
    }
  );

  app.get('/api/music/:trackId/file', requirePinSession, (req: PinRequest, res: Response) => {
    const trackId = String(req.params.trackId || '').trim();
    const track = db
      .prepare('SELECT * FROM music_tracks WHERE id = ? AND source_type = ?')
      .get(trackId, 'upload') as DbMusicTrack | undefined;

    if (!track || !track.audio_path) {
      res.status(404).json({ error: 'Audio track not found.' });
      return;
    }

    const resolved = resolveStoredAudioPath(track.audio_path);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Audio file missing.' });
      return;
    }

    res.setHeader('Content-Type', track.mime_type || 'audio/mpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(resolved);
  });

  app.delete(
    '/api/music/:trackId',
    requirePinSession,
    requireCsrf,
    (req: PinRequest, res: Response) => {
      const trackId = String(req.params.trackId || '').trim();
      const track = db
        .prepare('SELECT * FROM music_tracks WHERE id = ? AND source_type = ?')
        .get(trackId, 'upload') as DbMusicTrack | undefined;

      if (!track) {
        res.status(404).json({ error: 'Custom track not found.' });
        return;
      }

      db.transaction(() => {
        db.prepare('UPDATE surprises SET music_track_id = NULL WHERE music_track_id = ?').run(trackId);
        db.prepare('DELETE FROM music_tracks WHERE id = ?').run(trackId);
      })();

      deleteUploadedAudioIfPrivate(track.audio_path);
      res.json({ ok: true });
    }
  );

  // =========================================================================
  // PROTECTED SURPRISE & PHOTO MANAGEMENT ROUTES
  // =========================================================================

  app.get('/api/surprises', requirePinSession, (_req: PinRequest, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM surprises WHERE is_showcase = 0 ORDER BY updated_at DESC')
      .all() as DbSurprise[];

    const result = rows.map((s) => formatSurpriseResponse(s, getPhotosForSurprise(s.id), 'owner'));
    res.json({ surprises: result });
  });

  app.post(
    '/api/surprises',
    requirePinSession,
    requireCsrf,
    (req: PinRequest, res: Response) => {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const partnerNames =
        typeof req.body?.partner_names === 'string' ? req.body.partner_names.trim() : '';
      const romanticMessage =
        typeof req.body?.romantic_message === 'string' ? req.body.romantic_message.trim() : '';
      const displayStyle =
        typeof req.body?.display_style === 'string' &&
        VALID_DISPLAY_STYLES.has(req.body.display_style)
          ? req.body.display_style
          : getAppSetting('default_display_style') || 'romantic_gallery';
      const musicTrackId =
        typeof req.body?.music_track_id === 'string' && req.body.music_track_id.trim()
          ? req.body.music_track_id.trim()
          : null;

      if (title.length < 2 || title.length > 120) {
        res.status(400).json({ error: 'Surprise title must be between 2 and 120 characters.' });
        return;
      }
      if (partnerNames.length < 2 || partnerNames.length > 120) {
        res.status(400).json({ error: 'Partner names must be between 2 and 120 characters.' });
        return;
      }
      if (romanticMessage.length > 2500) {
        res.status(400).json({ error: 'Romantic message is too long (max 2500 characters).' });
        return;
      }

      if (musicTrackId) {
        const trackExists = db
          .prepare('SELECT id FROM music_tracks WHERE id = ?')
          .get(musicTrackId);
        if (!trackExists) {
          res.status(400).json({ error: 'Selected music track does not exist.' });
          return;
        }
      }

      const id = crypto.randomUUID();
      const shareSlug = createShareSlug(title);
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO surprises (
          id, title, partner_names, romantic_message,
          display_style, music_track_id, share_slug, is_published, is_showcase, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
      ).run(
        id,
        title,
        partnerNames,
        romanticMessage,
        displayStyle,
        musicTrackId,
        shareSlug,
        now,
        now
      );

      const created = db.prepare('SELECT * FROM surprises WHERE id = ?').get(id) as DbSurprise;
      res.status(201).json(formatSurpriseResponse(created, [], 'owner'));
    }
  );

  app.get(
    '/api/surprises/:id',
    requirePinSession,
    loadEditableSurprise,
    (req: PinRequest, res: Response) => {
      const surprise = req.targetSurprise!;
      const photos = getPhotosForSurprise(surprise.id);
      res.json(formatSurpriseResponse(surprise, photos, 'owner'));
    }
  );

  app.patch(
    '/api/surprises/:id',
    requirePinSession,
    requireCsrf,
    loadEditableSurprise,
    (req: PinRequest, res: Response) => {
      const surprise = req.targetSurprise!;
      const title =
        typeof req.body?.title === 'string' ? req.body.title.trim() : surprise.title;
      const partnerNames =
        typeof req.body?.partner_names === 'string'
          ? req.body.partner_names.trim()
          : surprise.partner_names;
      const romanticMessage =
        typeof req.body?.romantic_message === 'string'
          ? req.body.romantic_message.trim()
          : surprise.romantic_message;
      const displayStyle =
        typeof req.body?.display_style === 'string'
          ? req.body.display_style
          : surprise.display_style;
      const isPublished =
        typeof req.body?.is_published === 'boolean'
          ? req.body.is_published
            ? 1
            : 0
          : surprise.is_published;

      let musicTrackId = surprise.music_track_id;
      if (req.body?.music_track_id === null || req.body?.music_track_id === '') {
        musicTrackId = null;
      } else if (typeof req.body?.music_track_id === 'string') {
        const candidate = req.body.music_track_id.trim();
        const exists = db.prepare('SELECT id FROM music_tracks WHERE id = ?').get(candidate);
        if (!exists) {
          res.status(400).json({ error: 'Selected music track does not exist.' });
          return;
        }
        musicTrackId = candidate;
      }

      if (title.length < 2 || title.length > 120) {
        res.status(400).json({ error: 'Surprise title must be between 2 and 120 characters.' });
        return;
      }
      if (partnerNames.length < 2 || partnerNames.length > 120) {
        res.status(400).json({ error: 'Partner names must be between 2 and 120 characters.' });
        return;
      }
      if (romanticMessage.length > 2500) {
        res.status(400).json({ error: 'Romantic message is too long (max 2500 characters).' });
        return;
      }
      if (!VALID_DISPLAY_STYLES.has(displayStyle)) {
        res.status(400).json({ error: 'Invalid display style.' });
        return;
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE surprises
         SET title = ?, partner_names = ?, romantic_message = ?,
             display_style = ?, music_track_id = ?, is_published = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        title,
        partnerNames,
        romanticMessage,
        displayStyle,
        musicTrackId,
        isPublished,
        now,
        surprise.id
      );

      const updated = db.prepare('SELECT * FROM surprises WHERE id = ?').get(surprise.id) as DbSurprise;
      const photos = getPhotosForSurprise(surprise.id);
      res.json(formatSurpriseResponse(updated, photos, 'owner'));
    }
  );

  app.delete(
    '/api/surprises/:id',
    requirePinSession,
    requireCsrf,
    loadEditableSurprise,
    (req: PinRequest, res: Response) => {
      const surprise = req.targetSurprise!;
      const photos = getPhotosForSurprise(surprise.id);

      db.prepare('DELETE FROM surprises WHERE id = ?').run(surprise.id);
      for (const photo of photos) {
        deleteUploadedFileIfPrivate(photo.image_path);
      }

      res.json({ ok: true });
    }
  );

  app.get(
    '/api/surprises/:id/photos/:photoId/file',
    requirePinSession,
    loadEditableSurprise,
    (req: PinRequest, res: Response) => {
      const surprise = req.targetSurprise!;
      const photoId = String(req.params.photoId || '').trim();

      const photo = db
        .prepare('SELECT * FROM surprise_photos WHERE id = ? AND surprise_id = ?')
        .get(photoId, surprise.id) as DbSurprisePhoto | undefined;

      if (!photo) {
        res.status(404).json({ error: 'Photo not found.' });
        return;
      }

      sendStoredImageFile(res, photo.image_path, photo.mime_type, false);
    }
  );

  app.post(
    '/api/surprises/:id/photos',
    requirePinSession,
    requireCsrf,
    loadEditableSurprise,
    uploadPhotoMulter.array('photos', 12),
    (req: PinRequest, res: Response) => {
      const surprise = req.targetSurprise!;
      const files = (req.files as Express.Multer.File[] | undefined) || [];

      if (files.length === 0) {
        res.status(400).json({ error: 'Please select at least one photo to upload.' });
        return;
      }

      const existingCountRow = db
        .prepare('SELECT COUNT(*) as count FROM surprise_photos WHERE surprise_id = ?')
        .get(surprise.id) as { count: number };

      if (existingCountRow.count + files.length > 36) {
        res.status(400).json({ error: 'Maximum 36 photos allowed per surprise.' });
        return;
      }

      let metadataList: Array<{
        caption?: string;
        memory_description?: string;
        memory_date?: string | null;
      }> = [];

      if (typeof req.body?.metadata === 'string') {
        try {
          const parsed = JSON.parse(req.body.metadata);
          if (Array.isArray(parsed)) {
            metadataList = parsed;
          }
        } catch {
          res.status(400).json({ error: 'Invalid photo metadata format.' });
          return;
        }
      }

      const validatedFiles = files.map((file) => ({
        file,
        result: validateImageBuffer(file.buffer, file.mimetype, file.originalname),
      }));

      const invalid = validatedFiles.find((item) => !item.result);
      if (invalid) {
        res.status(400).json({
          error: `Unsupported or invalid image "${invalid.file.originalname}". Only valid JPG, JPEG, PNG, and WEBP files up to 8 MB are allowed.`,
        });
        return;
      }

      const maxOrderRow = db
        .prepare(
          'SELECT COALESCE(MAX(display_order), -1) as max_order FROM surprise_photos WHERE surprise_id = ?'
        )
        .get(surprise.id) as { max_order: number };

      let nextOrder = maxOrderRow.max_order + 1;
      const now = new Date().toISOString();
      const writtenFiles: string[] = [];

      try {
        db.transaction(() => {
          const insertStmt = db.prepare(
            `INSERT INTO surprise_photos (
              id, surprise_id, image_path, caption, memory_description,
              memory_date, display_order, mime_type, file_size, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          );

          for (let i = 0; i < validatedFiles.length; i++) {
            const { file, result } = validatedFiles[i];
            const safeFilename = generateSafeImageFilename(result!.extension);
            const resolvedPath = resolveStoredImagePath(safeFilename);
            if (!resolvedPath) {
              throw new Error('Path resolution error.');
            }

            fs.writeFileSync(resolvedPath, file.buffer, { mode: 0o600 });
            writtenFiles.push(safeFilename);

            const meta = metadataList[i] || {};
            const caption =
              typeof meta.caption === 'string' ? meta.caption.trim().slice(0, 160) : '';
            const memoryDescription =
              typeof meta.memory_description === 'string'
                ? meta.memory_description.trim().slice(0, 800)
                : '';
            const rawDate =
              typeof meta.memory_date === 'string' ? meta.memory_date.trim() : '';
            const memoryDate =
              rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;

            insertStmt.run(
              crypto.randomUUID(),
              surprise.id,
              safeFilename,
              caption,
              memoryDescription,
              memoryDate,
              nextOrder++,
              result!.canonicalMime,
              file.size,
              now
            );
          }

          db.prepare('UPDATE surprises SET updated_at = ? WHERE id = ?').run(now, surprise.id);
        })();
      } catch (err) {
        for (const storedName of writtenFiles) {
          deleteUploadedFileIfPrivate(storedName);
        }
        throw err;
      }

      const updatedSurprise = db
        .prepare('SELECT * FROM surprises WHERE id = ?')
        .get(surprise.id) as DbSurprise;
      const photos = getPhotosForSurprise(surprise.id);
      res.status(201).json(formatSurpriseResponse(updatedSurprise, photos, 'owner'));
    }
  );

  app.put(
    '/api/surprises/:id/photos/:photoId/replace',
    requirePinSession,
    requireCsrf,
    loadEditableSurprise,
    uploadPhotoMulter.single('photo'),
    (req: PinRequest, res: Response) => {
      const surprise = req.targetSurprise!;
      const photoId = String(req.params.photoId || '').trim();
      const file = req.file;

      if (!file) {
        res.status(400).json({ error: 'Please provide a replacement image file.' });
        return;
      }

      const existingPhoto = db
        .prepare('SELECT * FROM surprise_photos WHERE id = ? AND surprise_id = ?')
        .get(photoId, surprise.id) as DbSurprisePhoto | undefined;

      if (!existingPhoto) {
        res.status(404).json({ error: 'Photo not found in this surprise.' });
        return;
      }

      const validated = validateImageBuffer(file.buffer, file.mimetype, file.originalname);
      if (!validated) {
        res.status(400).json({
          error: 'Invalid image file. Only valid JPG, JPEG, PNG, and WEBP files up to 8 MB are allowed.',
        });
        return;
      }

      const newStoredName = generateSafeImageFilename(validated.extension);
      const resolvedPath = resolveStoredImagePath(newStoredName);
      if (!resolvedPath) {
        res.status(500).json({ error: 'Could not store image safely.' });
        return;
      }

      fs.writeFileSync(resolvedPath, file.buffer, { mode: 0o600 });
      const now = new Date().toISOString();

      try {
        db.transaction(() => {
          db.prepare(
            `UPDATE surprise_photos
             SET image_path = ?, mime_type = ?, file_size = ?
             WHERE id = ? AND surprise_id = ?`
          ).run(newStoredName, validated.canonicalMime, file.size, existingPhoto.id, surprise.id);

          db.prepare('UPDATE surprises SET updated_at = ? WHERE id = ?').run(now, surprise.id);
        })();
      } catch (err) {
        deleteUploadedFileIfPrivate(newStoredName);
        throw err;
      }

      deleteUploadedFileIfPrivate(existingPhoto.image_path);

      const updatedSurprise = db
        .prepare('SELECT * FROM surprises WHERE id = ?')
        .get(surprise.id) as DbSurprise;
      const photos = getPhotosForSurprise(surprise.id);
      res.json(formatSurpriseResponse(updatedSurprise, photos, 'owner'));
    }
  );

  app.put(
    '/api/surprises/:id/photos/reorder',
    requirePinSession,
    requireCsrf,
    loadEditableSurprise,
    (req: PinRequest, res: Response) => {
      const surprise = req.targetSurprise!;
      const photoIds = Array.isArray(req.body?.photoIds) ? req.body.photoIds : null;

      if (!photoIds || !photoIds.every((id: unknown) => typeof id === 'string')) {
        res.status(400).json({ error: 'photoIds array is required.' });
        return;
      }

      const now = new Date().toISOString();
      db.transaction(() => {
        const updateStmt = db.prepare(
          'UPDATE surprise_photos SET display_order = ? WHERE id = ? AND surprise_id = ?'
        );
        for (let i = 0; i < photoIds.length; i++) {
          updateStmt.run(i, photoIds[i], surprise.id);
        }
        db.prepare('UPDATE surprises SET updated_at = ? WHERE id = ?').run(now, surprise.id);
      })();

      const updatedSurprise = db
        .prepare('SELECT * FROM surprises WHERE id = ?')
        .get(surprise.id) as DbSurprise;
      const photos = getPhotosForSurprise(surprise.id);
      res.json(formatSurpriseResponse(updatedSurprise, photos, 'owner'));
    }
  );

  app.patch(
    '/api/surprises/:id/photos/:photoId',
    requirePinSession,
    requireCsrf,
    loadEditableSurprise,
    (req: PinRequest, res: Response) => {
      const surprise = req.targetSurprise!;
      const photoId = String(req.params.photoId || '').trim();

      const existingPhoto = db
        .prepare('SELECT * FROM surprise_photos WHERE id = ? AND surprise_id = ?')
        .get(photoId, surprise.id) as DbSurprisePhoto | undefined;

      if (!existingPhoto) {
        res.status(404).json({ error: 'Photo not found in this surprise.' });
        return;
      }

      const caption =
        typeof req.body?.caption === 'string'
          ? req.body.caption.trim().slice(0, 160)
          : existingPhoto.caption;
      const memoryDescription =
        typeof req.body?.memory_description === 'string'
          ? req.body.memory_description.trim().slice(0, 800)
          : existingPhoto.memory_description;

      let memoryDate = existingPhoto.memory_date;
      if (req.body?.memory_date === null || req.body?.memory_date === '') {
        memoryDate = null;
      } else if (typeof req.body?.memory_date === 'string') {
        const trimmed = req.body.memory_date.trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
          res.status(400).json({ error: 'Memory date must use YYYY-MM-DD format.' });
          return;
        }
        memoryDate = trimmed;
      }

      const now = new Date().toISOString();
      db.transaction(() => {
        db.prepare(
          `UPDATE surprise_photos
           SET caption = ?, memory_description = ?, memory_date = ?
           WHERE id = ? AND surprise_id = ?`
        ).run(caption, memoryDescription, memoryDate, photoId, surprise.id);

        db.prepare('UPDATE surprises SET updated_at = ? WHERE id = ?').run(now, surprise.id);
      })();

      const updatedSurprise = db
        .prepare('SELECT * FROM surprises WHERE id = ?')
        .get(surprise.id) as DbSurprise;
      const photos = getPhotosForSurprise(surprise.id);
      res.json(formatSurpriseResponse(updatedSurprise, photos, 'owner'));
    }
  );

  app.delete(
    '/api/surprises/:id/photos/:photoId',
    requirePinSession,
    requireCsrf,
    loadEditableSurprise,
    (req: PinRequest, res: Response) => {
      const surprise = req.targetSurprise!;
      const photoId = String(req.params.photoId || '').trim();

      const existingPhoto = db
        .prepare('SELECT * FROM surprise_photos WHERE id = ? AND surprise_id = ?')
        .get(photoId, surprise.id) as DbSurprisePhoto | undefined;

      if (!existingPhoto) {
        res.status(404).json({ error: 'Photo not found in this surprise.' });
        return;
      }

      const now = new Date().toISOString();
      db.transaction(() => {
        db.prepare('DELETE FROM surprise_photos WHERE id = ? AND surprise_id = ?').run(
          photoId,
          surprise.id
        );
        db.prepare('UPDATE surprises SET updated_at = ? WHERE id = ?').run(now, surprise.id);
      })();

      deleteUploadedFileIfPrivate(existingPhoto.image_path);

      const updatedSurprise = db
        .prepare('SELECT * FROM surprises WHERE id = ?')
        .get(surprise.id) as DbSurprise;
      const photos = getPhotosForSurprise(surprise.id);
      res.json(formatSurpriseResponse(updatedSurprise, photos, 'owner'));
    }
  );

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'Uploaded file exceeds the allowed size limit.' });
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        res.status(400).json({ error: 'You can upload up to 12 photos at a time.' });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    console.error('API Error:', err);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use('/surprice-gift', express.static(distDir));
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Surprise Code server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Surprise Code server:', err);
  process.exit(1);
});
