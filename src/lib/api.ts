import type {
  DisplayStyle,
  MusicTrack,
  PinStatus,
  StudioSettings,
  Surprise,
} from '../types';

export interface PinSessionAuth {
  token: string;
  csrfToken: string;
  expiresAt: string;
  pinLength: 4 | 6;
}

export class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;

  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function handleJsonResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    const retry =
      typeof data?.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined;
    throw new ApiError(msg, res.status, retry);
  }
  return data as T;
}

function sessionHeaders(
  session: { token: string; csrfToken: string } | null,
  includeCsrf = false
): HeadersInit {
  if (!session) return {};
  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.token}`,
  };
  if (includeCsrf) {
    headers['X-CSRF-Token'] = session.csrfToken;
  }
  return headers;
}

function buildStaticShowcase(): Surprise {
  const base = import.meta.env.BASE_URL || '/';
  const now = '2026-01-01T00:00:00.000Z';
  const showcaseId = 'surprise-showcase-elena-julian';
  return {
    id: showcaseId,
    title: 'Four Seasons of Us',
    partner_names: 'Elena & Julian',
    romantic_message:
      'Every quiet morning coffee, every windswept coastline, and every autumn walk brought us right here. Thank you for turning ordinary afternoons into the chapters I never want to stop rereading.',
    display_style: 'romantic_gallery',
    music_track_id: 'ambient-nocturne-rose',
    music_track: {
      id: 'ambient-nocturne-rose',
      title: 'Nocturne in Rose',
      artist: 'Surprise Code Ensemble',
      mood: 'Tender Piano',
      duration_label: 'Looping',
      source_type: 'ambient',
      preset_key: 'nocturne_rose',
      audio_url: null,
      created_at: now,
    },
    share_slug: 'elena-and-julian',
    is_published: true,
    is_showcase: true,
    created_at: now,
    updated_at: now,
    photos: [
      {
        id: 'showcase-1',
        surprise_id: showcaseId,
        image_url: `${base}src/assets/images/couple_cafe_morning_1797392149378.jpg`,
        caption: 'First Espresso in Florence',
        memory_description:
          'We ducked out of the morning rush at Caffè Gilli and ended up talking for three hours until the piazza filled with sunlight.',
        memory_date: '2024-05-14',
        display_order: 0,
        mime_type: 'image/jpeg',
        file_size: 0,
        created_at: now,
      },
      {
        id: 'showcase-2',
        surprise_id: showcaseId,
        image_url: `${base}src/assets/images/couple_golden_coast_1797392145984.jpg`,
        caption: 'Cornwall Cliff Walk at Sunset',
        memory_description:
          'Salt wind, muddy boots, and the brightest golden hour of our entire summer trip along the Atlantic ridge.',
        memory_date: '2024-08-22',
        display_order: 1,
        mime_type: 'image/jpeg',
        file_size: 0,
        created_at: now,
      },
      {
        id: 'showcase-3',
        surprise_id: showcaseId,
        image_url: `${base}src/assets/images/couple_autumn_stroll_1797392149977.jpg`,
        caption: 'October Leaves on Rue Saint-Paul',
        memory_description:
          'Our first crisp autumn morning together after moving boxes into the new apartment—still catching our breath and smiling.',
        memory_date: '2024-10-19',
        display_order: 2,
        mime_type: 'image/jpeg',
        file_size: 0,
        created_at: now,
      },
      {
        id: 'showcase-4',
        surprise_id: showcaseId,
        image_url: `${base}src/assets/images/couple_picnic_meadow_1797392151504.jpg`,
        caption: 'Handwritten Letters in the Meadow',
        memory_description:
          'You brought strawberries, wax-sealed notes we wrote the year before, and refused to check the time until dusk.',
        memory_date: '2025-06-08',
        display_order: 3,
        mime_type: 'image/jpeg',
        file_size: 0,
        created_at: now,
      },
      {
        id: 'showcase-5',
        surprise_id: showcaseId,
        image_url: `${base}src/assets/images/couple_rooftop_twilight_1797392149447.jpg`,
        caption: 'Lanterns Over the Old Quarter',
        memory_description:
          'Blue hour on the stone terrace—the exact evening you asked me where we should celebrate our next five years.',
        memory_date: '2025-09-27',
        display_order: 4,
        mime_type: 'image/jpeg',
        file_size: 0,
        created_at: now,
      },
    ],
  };
}

function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.includes('application/json');
}

// PIN Lock endpoints
export async function fetchPinStatus(token?: string | null): Promise<PinStatus> {
  const res = await fetch('/api/pin/status', {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!isJsonResponse(res)) {
    return {
      configured: true,
      unlocked: false,
      pinLength: 4,
      envManaged: false,
    };
  }
  return handleJsonResponse<PinStatus>(res);
}

export async function setupInitialPin(pin: string): Promise<PinSessionAuth> {
  const res = await fetch('/api/pin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  return handleJsonResponse<PinSessionAuth>(res);
}

export async function unlockWithPin(pin: string): Promise<PinSessionAuth> {
  const res = await fetch('/api/pin/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  return handleJsonResponse<PinSessionAuth>(res);
}

export async function changePinCode(
  session: { token: string; csrfToken: string },
  currentPin: string,
  newPin: string
): Promise<PinSessionAuth> {
  const res = await fetch('/api/pin/change', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...sessionHeaders(session, true),
    },
    body: JSON.stringify({ currentPin, newPin }),
  });
  return handleJsonResponse<PinSessionAuth>(res);
}

export async function lockDashboardSession(session: {
  token: string;
  csrfToken: string;
}): Promise<void> {
  await fetch('/api/pin/lock', {
    method: 'POST',
    headers: sessionHeaders(session, true),
  }).catch(() => {});
}

// Public Surprise endpoints (no PIN required)
export async function fetchPublicShowcase(): Promise<Surprise> {
  const res = await fetch('/api/public/showcase');
  if (!isJsonResponse(res)) {
    return buildStaticShowcase();
  }
  return handleJsonResponse<Surprise>(res);
}

export async function fetchPublicSurprise(slug: string): Promise<Surprise> {
  const res = await fetch(`/api/public/surprises/${encodeURIComponent(slug)}`);
  if (!isJsonResponse(res)) {
    if (slug === 'elena-and-julian') {
      return buildStaticShowcase();
    }
    throw new ApiError('This love surprise is private or requires the full-stack server.', 404);
  }
  return handleJsonResponse<Surprise>(res);
}

// Protected Dashboard endpoints
export async function fetchStudioSettings(session: {
  token: string;
  csrfToken: string;
}): Promise<StudioSettings> {
  const res = await fetch('/api/settings', {
    headers: sessionHeaders(session),
  });
  return handleJsonResponse<StudioSettings>(res);
}

export async function updateStudioSettings(
  session: { token: string; csrfToken: string },
  payload: Partial<StudioSettings>
): Promise<StudioSettings> {
  const res = await fetch('/api/settings', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...sessionHeaders(session, true),
    },
    body: JSON.stringify(payload),
  });
  return handleJsonResponse<StudioSettings>(res);
}

export async function fetchMusicLibrary(session: {
  token: string;
  csrfToken: string;
}): Promise<MusicTrack[]> {
  const res = await fetch('/api/music', {
    headers: sessionHeaders(session),
  });
  const data = await handleJsonResponse<{ tracks: MusicTrack[] }>(res);
  return data.tracks;
}

export async function uploadMusicTrack(
  session: { token: string; csrfToken: string },
  file: File,
  title: string,
  artist: string,
  mood: string
): Promise<MusicTrack> {
  const form = new FormData();
  form.append('audio', file);
  form.append('title', title);
  form.append('artist', artist);
  form.append('mood', mood);

  const res = await fetch('/api/music/upload', {
    method: 'POST',
    headers: sessionHeaders(session, true),
    body: form,
  });
  const data = await handleJsonResponse<{ track: MusicTrack }>(res);
  return data.track;
}

export async function deleteMusicTrack(
  session: { token: string; csrfToken: string },
  trackId: string
): Promise<void> {
  const res = await fetch(`/api/music/${encodeURIComponent(trackId)}`, {
    method: 'DELETE',
    headers: sessionHeaders(session, true),
  });
  await handleJsonResponse<{ ok: boolean }>(res);
}

export async function fetchMySurprises(session: {
  token: string;
  csrfToken: string;
}): Promise<Surprise[]> {
  const res = await fetch('/api/surprises', {
    headers: sessionHeaders(session),
  });
  const data = await handleJsonResponse<{ surprises: Surprise[] }>(res);
  return data.surprises;
}

export async function createSurprise(
  session: { token: string; csrfToken: string },
  payload: {
    title: string;
    partner_names: string;
    romantic_message: string;
    display_style: DisplayStyle;
    music_track_id?: string | null;
  }
): Promise<Surprise> {
  const res = await fetch('/api/surprises', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...sessionHeaders(session, true),
    },
    body: JSON.stringify(payload),
  });
  return handleJsonResponse<Surprise>(res);
}

export async function updateSurprise(
  session: { token: string; csrfToken: string },
  surpriseId: string,
  payload: Partial<{
    title: string;
    partner_names: string;
    romantic_message: string;
    display_style: DisplayStyle;
    music_track_id: string | null;
    is_published: boolean;
  }>
): Promise<Surprise> {
  const res = await fetch(`/api/surprises/${encodeURIComponent(surpriseId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...sessionHeaders(session, true),
    },
    body: JSON.stringify(payload),
  });
  return handleJsonResponse<Surprise>(res);
}

export async function deleteSurprise(
  session: { token: string; csrfToken: string },
  surpriseId: string
): Promise<void> {
  const res = await fetch(`/api/surprises/${encodeURIComponent(surpriseId)}`, {
    method: 'DELETE',
    headers: sessionHeaders(session, true),
  });
  await handleJsonResponse<{ ok: boolean }>(res);
}

export async function uploadSurprisePhotos(
  session: { token: string; csrfToken: string },
  surpriseId: string,
  items: Array<{
    file: File;
    caption: string;
    memory_description: string;
    memory_date: string | null;
  }>
): Promise<Surprise> {
  const form = new FormData();
  const metadata = items.map((item) => ({
    caption: item.caption,
    memory_description: item.memory_description,
    memory_date: item.memory_date,
  }));

  for (const item of items) {
    form.append('photos', item.file);
  }
  form.append('metadata', JSON.stringify(metadata));

  const res = await fetch(`/api/surprises/${encodeURIComponent(surpriseId)}/photos`, {
    method: 'POST',
    headers: sessionHeaders(session, true),
    body: form,
  });
  return handleJsonResponse<Surprise>(res);
}

export async function replaceSurprisePhoto(
  session: { token: string; csrfToken: string },
  surpriseId: string,
  photoId: string,
  file: File
): Promise<Surprise> {
  const form = new FormData();
  form.append('photo', file);

  const res = await fetch(
    `/api/surprises/${encodeURIComponent(surpriseId)}/photos/${encodeURIComponent(photoId)}/replace`,
    {
      method: 'PUT',
      headers: sessionHeaders(session, true),
      body: form,
    }
  );
  return handleJsonResponse<Surprise>(res);
}

export async function updatePhotoMetadata(
  session: { token: string; csrfToken: string },
  surpriseId: string,
  photoId: string,
  payload: {
    caption?: string;
    memory_description?: string;
    memory_date?: string | null;
  }
): Promise<Surprise> {
  const res = await fetch(
    `/api/surprises/${encodeURIComponent(surpriseId)}/photos/${encodeURIComponent(photoId)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...sessionHeaders(session, true),
      },
      body: JSON.stringify(payload),
    }
  );
  return handleJsonResponse<Surprise>(res);
}

export async function reorderSurprisePhotos(
  session: { token: string; csrfToken: string },
  surpriseId: string,
  photoIds: string[]
): Promise<Surprise> {
  const res = await fetch(`/api/surprises/${encodeURIComponent(surpriseId)}/photos/reorder`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...sessionHeaders(session, true),
    },
    body: JSON.stringify({ photoIds }),
  });
  return handleJsonResponse<Surprise>(res);
}

export async function deleteSurprisePhoto(
  session: { token: string; csrfToken: string },
  surpriseId: string,
  photoId: string
): Promise<Surprise> {
  const res = await fetch(
    `/api/surprises/${encodeURIComponent(surpriseId)}/photos/${encodeURIComponent(photoId)}`,
    {
      method: 'DELETE',
      headers: sessionHeaders(session, true),
    }
  );
  return handleJsonResponse<Surprise>(res);
}
