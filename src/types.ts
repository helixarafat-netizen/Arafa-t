export type DisplayStyle =
  | 'romantic_gallery'
  | 'animated_slideshow'
  | 'polaroid_frames'
  | 'memory_timeline'
  | 'heart_frames'
  | 'rotating_3d'
  | 'photo_collage';

export interface DisplayStyleOption {
  id: DisplayStyle;
  label: string;
  subtitle: string;
  description: string;
}

export const DISPLAY_STYLE_OPTIONS: DisplayStyleOption[] = [
  {
    id: 'romantic_gallery',
    label: 'Romantic Photo Gallery',
    subtitle: 'Editorial Grid',
    description: 'Luminous gallery mats with floating hearts, soft rose borders, and full-screen story view.',
  },
  {
    id: 'animated_slideshow',
    label: 'Animated Couple Slideshow',
    subtitle: 'Cinema Reel',
    description: 'Gentle Ken Burns motion, crossfade transitions, play/pause controls, and filmstrip navigation.',
  },
  {
    id: 'polaroid_frames',
    label: 'Polaroid Photo Frames',
    subtitle: 'Instant Prints',
    description: 'Tilted archival Polaroid keepsakes with handwritten serif dates, captions, and hover reveal.',
  },
  {
    id: 'memory_timeline',
    label: 'Memory Timeline',
    subtitle: 'Chapter by Chapter',
    description: 'Chronological love story milestones pairing dated photography with heartfelt reflections.',
  },
  {
    id: 'heart_frames',
    label: 'Heart-Shaped Photo Frames',
    subtitle: 'Signature Keepsake',
    description: 'Precision heart-framed portraits with warm glowing halos and orbiting floating hearts.',
  },
  {
    id: 'rotating_3d',
    label: '3D Rotating Photo Gallery',
    subtitle: 'Interactive Carousel',
    description: 'Perspective 3D arc with smooth rotation, touch drag support, and auto-orbit toggle.',
  },
  {
    id: 'photo_collage',
    label: 'Beautiful Photo Collage',
    subtitle: 'Curated Mosaic',
    description: 'Asymmetric editorial bento spread spotlighting hero moments alongside intimate details.',
  },
];

export interface PinStatus {
  configured: boolean;
  unlocked: boolean;
  pinLength: 4 | 6;
  envManaged: boolean;
  expiresAt?: string;
}

export interface StudioSettings {
  studio_name: string;
  default_display_style: DisplayStyle;
  enable_floating_hearts: boolean;
  session_ttl_minutes: number;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  mood: string;
  duration_label: string;
  source_type: 'ambient' | 'upload';
  preset_key: string | null;
  audio_url: string | null;
  created_at: string;
}

export interface SurpriseTemplate {
  id: string;
  name: string;
  occasion: string;
  display_style: DisplayStyle;
  suggested_title: string;
  suggested_message: string;
  suggested_music_id: string;
}

export const SURPRISE_TEMPLATES: SurpriseTemplate[] = [
  {
    id: 'anniversary-keepsake',
    name: 'Anniversary Keepsake',
    occasion: 'Anniversary',
    display_style: 'memory_timeline',
    suggested_title: 'Another Year of Us',
    suggested_message:
      'Every photograph here marks a day I fell a little deeper in love with the life we are building together.',
    suggested_music_id: 'ambient-nocturne-rose',
  },
  {
    id: 'golden-hour-reel',
    name: 'Golden Hour Cinema Reel',
    occasion: 'Just Because',
    display_style: 'animated_slideshow',
    suggested_title: 'Captured in Warm Light',
    suggested_message:
      'Press play and walk back through my favorite afternoons with you—no occasion needed, just gratitude for every frame.',
    suggested_music_id: 'ambient-golden-waltz',
  },
  {
    id: 'polaroid-scrapbook',
    name: 'Archival Polaroid Scrapbook',
    occasion: 'Travel & Trips',
    display_style: 'polaroid_frames',
    suggested_title: 'Postcards From Our Travels',
    suggested_message:
      'Stamped dates, crooked snapshots, and every little cafe table where we laughed until closing time.',
    suggested_music_id: 'ambient-meadow-strings',
  },
  {
    id: 'heart-portrait-tribute',
    name: 'Heart Portrait Tribute',
    occasion: 'Valentine & Romance',
    display_style: 'heart_frames',
    suggested_title: 'Close to My Heart',
    suggested_message:
      'You are my favorite chapter, my quiet calm, and the person I want beside me in every season ahead.',
    suggested_music_id: 'ambient-twilight-piano',
  },
  {
    id: '3d-orbit-celebration',
    name: '3D Orbit Celebration',
    occasion: 'Birthday Surprise',
    display_style: 'rotating_3d',
    suggested_title: 'Happy Birthday, My Love',
    suggested_message:
      'Spin through a year of bright mornings and unforgettable milestones—celebrating you today and always.',
    suggested_music_id: 'ambient-golden-waltz',
  },
];

export interface SurprisePhoto {
  id: string;
  surprise_id: string;
  image_url: string;
  caption: string;
  memory_description: string;
  memory_date: string | null;
  display_order: number;
  mime_type: string;
  file_size: number;
  created_at: string;
}

export interface Surprise {
  id: string;
  title: string;
  partner_names: string;
  romantic_message: string;
  display_style: DisplayStyle;
  music_track_id: string | null;
  share_slug: string;
  is_published: boolean;
  is_showcase: boolean;
  created_at: string;
  updated_at: string;
  photos: SurprisePhoto[];
  music_track?: MusicTrack | null;
}
