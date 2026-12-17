import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.resolve(DATA_DIR, 'surprise_code.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Cleanly migrate away from legacy user-account schema if present
const legacyUsersTable = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
  .get();

if (legacyUsersTable) {
  db.pragma('foreign_keys = OFF');
  db.exec(`
    DROP TABLE IF EXISTS sessions;
    DROP TABLE IF EXISTS users;
    CREATE TABLE IF NOT EXISTS surprises_new (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      partner_names TEXT NOT NULL,
      romantic_message TEXT NOT NULL,
      display_style TEXT NOT NULL DEFAULT 'romantic_gallery',
      music_track_id TEXT,
      share_slug TEXT NOT NULL UNIQUE,
      is_published INTEGER NOT NULL DEFAULT 0,
      is_showcase INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT OR IGNORE INTO surprises_new (
      id, title, partner_names, romantic_message, display_style,
      music_track_id, share_slug, is_published, is_showcase, created_at, updated_at
    )
    SELECT
      id, title, partner_names, romantic_message, display_style,
      NULL, share_slug, is_published, is_showcase, created_at, updated_at
    FROM surprises;

    CREATE TABLE IF NOT EXISTS surprise_photos_new (
      id TEXT PRIMARY KEY,
      surprise_id TEXT NOT NULL REFERENCES surprises_new(id) ON DELETE CASCADE,
      image_path TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      memory_description TEXT NOT NULL DEFAULT '',
      memory_date TEXT,
      display_order INTEGER NOT NULL DEFAULT 0,
      mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
      file_size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    INSERT OR IGNORE INTO surprise_photos_new SELECT * FROM surprise_photos;

    DROP TABLE IF EXISTS surprise_photos;
    DROP TABLE IF EXISTS surprises;
    ALTER TABLE surprises_new RENAME TO surprises;
    ALTER TABLE surprise_photos_new RENAME TO surprise_photos;
  `);
  db.pragma('foreign_keys = ON');
}

db.exec(`
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pin_sessions (
    session_id_hash TEXT PRIMARY KEY,
    csrf_token TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pin_rate_limits (
    client_key TEXT PRIMARY KEY,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    last_attempt_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS music_tracks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    mood TEXT NOT NULL,
    duration_label TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'ambient',
    preset_key TEXT,
    audio_path TEXT,
    mime_type TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS surprises (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    partner_names TEXT NOT NULL,
    romantic_message TEXT NOT NULL,
    display_style TEXT NOT NULL DEFAULT 'romantic_gallery',
    music_track_id TEXT,
    share_slug TEXT NOT NULL UNIQUE,
    is_published INTEGER NOT NULL DEFAULT 0,
    is_showcase INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS surprise_photos (
    id TEXT PRIMARY KEY,
    surprise_id TEXT NOT NULL REFERENCES surprises(id) ON DELETE CASCADE,
    image_path TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    memory_description TEXT NOT NULL DEFAULT '',
    memory_date TEXT,
    display_order INTEGER NOT NULL DEFAULT 0,
    mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
    file_size INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_surprises_share_slug ON surprises(share_slug);
  CREATE INDEX IF NOT EXISTS idx_surprise_photos_surprise_id ON surprise_photos(surprise_id, display_order);
`);

export interface DbSurprise {
  id: string;
  title: string;
  partner_names: string;
  romantic_message: string;
  display_style: string;
  music_track_id: string | null;
  share_slug: string;
  is_published: number;
  is_showcase: number;
  created_at: string;
  updated_at: string;
}

export interface DbSurprisePhoto {
  id: string;
  surprise_id: string;
  image_path: string;
  caption: string;
  memory_description: string;
  memory_date: string | null;
  display_order: number;
  mime_type: string;
  file_size: number;
  created_at: string;
}

export interface DbMusicTrack {
  id: string;
  title: string;
  artist: string;
  mood: string;
  duration_label: string;
  source_type: 'ambient' | 'upload';
  preset_key: string | null;
  audio_path: string | null;
  mime_type: string | null;
  created_at: string;
}

export function getAppSetting(key: string): string | null {
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setAppSetting(key: string, value: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, now);
}

export function seedInitialData(): void {
  const now = new Date().toISOString();

  // Default studio settings
  if (!getAppSetting('studio_name')) {
    setAppSetting('studio_name', 'Private Keepsake Studio');
  }
  if (!getAppSetting('default_display_style')) {
    setAppSetting('default_display_style', 'romantic_gallery');
  }
  if (!getAppSetting('enable_floating_hearts')) {
    setAppSetting('enable_floating_hearts', 'true');
  }

  // Seed curated romantic ambient tracks
  const tracks = [
    {
      id: 'ambient-nocturne-rose',
      title: 'Nocturne in Rose',
      artist: 'Surprise Code Ensemble',
      mood: 'Tender Piano',
      duration_label: 'Looping',
      preset_key: 'nocturne_rose',
    },
    {
      id: 'ambient-golden-waltz',
      title: 'Golden Hour Waltz',
      artist: 'Surprise Code Ensemble',
      mood: 'Warm & Hopeful',
      duration_label: 'Looping',
      preset_key: 'golden_waltz',
    },
    {
      id: 'ambient-twilight-piano',
      title: 'Lanterns at Blue Hour',
      artist: 'Surprise Code Ensemble',
      mood: 'Evening Calm',
      duration_label: 'Looping',
      preset_key: 'twilight_piano',
    },
    {
      id: 'ambient-meadow-strings',
      title: 'Sunlit Meadow Chimes',
      artist: 'Surprise Code Ensemble',
      mood: 'Soft Acoustic',
      duration_label: 'Looping',
      preset_key: 'meadow_strings',
    },
  ];

  const insertTrack = db.prepare(
    `INSERT OR IGNORE INTO music_tracks (
      id, title, artist, mood, duration_label, source_type, preset_key, audio_path, mime_type, created_at
    ) VALUES (?, ?, ?, ?, ?, 'ambient', ?, NULL, NULL, ?)`
  );

  for (const t of tracks) {
    insertTrack.run(t.id, t.title, t.artist, t.mood, t.duration_label, t.preset_key, now);
  }

  // Seed published demo showcase surprise if missing
  const existingShowcase = db
    .prepare('SELECT id FROM surprises WHERE share_slug = ?')
    .get('elena-and-julian') as { id: string } | undefined;

  if (!existingShowcase) {
    const showcaseSurpriseId = 'surprise-showcase-elena-julian';
    db.transaction(() => {
      db.prepare(
        `INSERT INTO surprises (
          id, title, partner_names, romantic_message,
          display_style, music_track_id, share_slug, is_published, is_showcase, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        showcaseSurpriseId,
        'Four Seasons of Us',
        'Elena & Julian',
        'Every quiet morning coffee, every windswept coastline, and every autumn walk brought us right here. Thank you for turning ordinary afternoons into the chapters I never want to stop rereading.',
        'romantic_gallery',
        'ambient-nocturne-rose',
        'elena-and-julian',
        1,
        1,
        now,
        now
      );

      const showcasePhotos = [
        {
          image_path: 'asset:couple_cafe_morning_1797392149378.jpg',
          caption: 'First Espresso in Florence',
          memory_description:
            'We ducked out of the morning rush at Caffè Gilli and ended up talking for three hours until the piazza filled with sunlight.',
          memory_date: '2024-05-14',
          display_order: 0,
        },
        {
          image_path: 'asset:couple_golden_coast_1797392145984.jpg',
          caption: 'Cornwall Cliff Walk at Sunset',
          memory_description:
            'Salt wind, muddy boots, and the brightest golden hour of our entire summer trip along the Atlantic ridge.',
          memory_date: '2024-08-22',
          display_order: 1,
        },
        {
          image_path: 'asset:couple_autumn_stroll_1797392149977.jpg',
          caption: 'October Leaves on Rue Saint-Paul',
          memory_description:
            'Our first crisp autumn morning together after moving boxes into the new apartment—still catching our breath and smiling.',
          memory_date: '2024-10-19',
          display_order: 2,
        },
        {
          image_path: 'asset:couple_picnic_meadow_1797392151504.jpg',
          caption: 'Handwritten Letters in the Meadow',
          memory_description:
            'You brought strawberries, wax-sealed notes we wrote the year before, and refused to check the time until dusk.',
          memory_date: '2025-06-08',
          display_order: 3,
        },
        {
          image_path: 'asset:couple_rooftop_twilight_1797392149447.jpg',
          caption: 'Lanterns Over the Old Quarter',
          memory_description:
            'Blue hour on the stone terrace—the exact evening you asked me where we should celebrate our next five years.',
          memory_date: '2025-09-27',
          display_order: 4,
        },
      ];

      const insertPhoto = db.prepare(
        `INSERT INTO surprise_photos (
          id, surprise_id, image_path, caption, memory_description,
          memory_date, display_order, mime_type, file_size, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const photo of showcasePhotos) {
        insertPhoto.run(
          crypto.randomUUID(),
          showcaseSurpriseId,
          photo.image_path,
          photo.caption,
          photo.memory_description,
          photo.memory_date,
          photo.display_order,
          'image/jpeg',
          0,
          now
        );
      }
    })();
  }
}

seedInitialData();
