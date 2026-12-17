import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FolderHeart,
  Image as ImageIcon,
  KeyRound,
  LayoutTemplate,
  Lock,
  Music,
  Pause,
  Play,
  PlusCircle,
  Settings,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ApiError,
  changePinCode,
  deleteMusicTrack,
  deleteSurprise,
  updateStudioSettings,
  updateSurprise,
  uploadMusicTrack,
  type PinSessionAuth,
} from '../lib/api';
import { RomanticAudioController } from '../lib/musicPlayer';
import {
  DISPLAY_STYLE_OPTIONS,
  SURPRISE_TEMPLATES,
  type DisplayStyle,
  type MusicTrack,
  type PinStatus,
  type StudioSettings,
  type Surprise,
  type SurpriseTemplate,
} from '../types';
import { SecurePhoto } from './SecurePhoto';
import { SurpriseStudio } from './SurpriseStudio';

export type DashboardSection =
  | 'create'
  | 'surprises'
  | 'gallery'
  | 'music'
  | 'templates'
  | 'settings'
  | 'change_pin';

interface SurpriseDashboardProps {
  session: PinSessionAuth;
  pinStatus: PinStatus;
  surprises: Surprise[];
  musicTracks: MusicTrack[];
  settings: StudioSettings;
  onSessionRotated: (next: PinSessionAuth) => void;
  onSessionExpired: () => void;
  onLockDashboard: () => void;
  onSurprisesChanged: (list: Surprise[]) => void;
  onMusicTracksChanged: (tracks: MusicTrack[]) => void;
  onSettingsChanged: (settings: StudioSettings) => void;
  onOpenPublicLink: (slug: string) => void;
}

export function SurpriseDashboard({
  session,
  pinStatus,
  surprises,
  musicTracks,
  settings,
  onSessionRotated,
  onSessionExpired,
  onLockDashboard,
  onSurprisesChanged,
  onMusicTracksChanged,
  onSettingsChanged,
  onOpenPublicLink,
}: SurpriseDashboardProps) {
  const [section, setSection] = useState<DashboardSection>(
    surprises.length === 0 ? 'create' : 'surprises'
  );
  const [selectedSurpriseId, setSelectedSurpriseId] = useState<string | null>(
    surprises[0]?.id || null
  );
  const [draftTemplate, setDraftTemplate] = useState<{
    title: string;
    romantic_message: string;
    display_style: DisplayStyle;
    music_track_id: string;
  } | null>(null);

  // My Surprises feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Music Library state
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const audioControllerRef = useRef<RomanticAudioController | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [audioTitle, setAudioTitle] = useState('');
  const [audioArtist, setAudioArtist] = useState('');
  const [audioMood, setAudioMood] = useState('Romantic');
  const [musicError, setMusicError] = useState<string | null>(null);
  const [musicNotice, setMusicNotice] = useState<string | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);

  // Settings state
  const [studioName, setStudioName] = useState(settings.studio_name);
  const [defaultStyle, setDefaultStyle] = useState<DisplayStyle>(settings.default_display_style);
  const [floatingHearts, setFloatingHearts] = useState(settings.enable_floating_hearts);
  const [ttlMinutes, setTtlMinutes] = useState(settings.session_ttl_minutes);
  const [settingsSaved, setSettingsSaved] = useState<string | null>(null);

  // Change PIN state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSuccess, setPinSuccess] = useState<string | null>(null);
  const [changingPin, setChangingPin] = useState(false);

  useEffect(() => {
    setStudioName(settings.studio_name);
    setDefaultStyle(settings.default_display_style);
    setFloatingHearts(settings.enable_floating_hearts);
    setTtlMinutes(settings.session_ttl_minutes);
  }, [settings]);

  useEffect(() => {
    if (!selectedSurpriseId && surprises[0]) {
      setSelectedSurpriseId(surprises[0].id);
    }
  }, [surprises, selectedSurpriseId]);

  useEffect(() => {
    return () => {
      audioControllerRef.current?.stop();
    };
  }, []);

  const handleTogglePlayTrack = async (track: MusicTrack) => {
    setMusicError(null);
    if (!audioControllerRef.current) {
      audioControllerRef.current = new RomanticAudioController();
    }
    if (playingTrackId === track.id) {
      audioControllerRef.current.stop();
      setPlayingTrackId(null);
      return;
    }
    try {
      await audioControllerRef.current.start(track, session.token);
      setPlayingTrackId(track.id);
    } catch (err) {
      setPlayingTrackId(null);
      setMusicError(err instanceof Error ? err.message : 'Unable to play track.');
    }
  };

  const handleUploadAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMusicError(null);
    setMusicNotice(null);
    setUploadingAudio(true);

    try {
      const created = await uploadMusicTrack(
        session,
        file,
        audioTitle.trim() || file.name.replace(/\.[^.]+$/, ''),
        audioArtist.trim() || 'Uploaded Audio',
        audioMood.trim() || 'Romantic'
      );
      onMusicTracksChanged([created, ...musicTracks]);
      setAudioTitle('');
      setAudioArtist('');
      setMusicNotice(`Added "${created.title}" to your Music Library.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setMusicError(err instanceof Error ? err.message : 'Audio upload failed.');
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleDeleteTrack = async (trackId: string) => {
    setMusicError(null);
    setMusicNotice(null);
    if (playingTrackId === trackId) {
      audioControllerRef.current?.stop();
      setPlayingTrackId(null);
    }
    try {
      await deleteMusicTrack(session, trackId);
      onMusicTracksChanged(musicTracks.filter((t) => t.id !== trackId));
      setMusicNotice('Track removed from Music Library.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setMusicError(err instanceof Error ? err.message : 'Failed to delete track.');
    }
  };

  const handleAssignTrackToSelected = async (trackId: string) => {
    const target = surprises.find((s) => s.id === selectedSurpriseId) || surprises[0];
    if (!target) {
      setMusicError('Create a Love Surprise first to attach a soundtrack.');
      return;
    }
    setMusicError(null);
    setMusicNotice(null);
    try {
      const updated = await updateSurprise(session, target.id, { music_track_id: trackId });
      onSurprisesChanged(surprises.map((s) => (s.id === updated.id ? updated : s)));
      setMusicNotice(`Assigned soundtrack to "${updated.title}".`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setMusicError(err instanceof Error ? err.message : 'Could not assign soundtrack.');
    }
  };

  const handleUseTemplate = (tpl: SurpriseTemplate) => {
    setDraftTemplate({
      title: tpl.suggested_title,
      romantic_message: tpl.suggested_message,
      display_style: tpl.display_style,
      music_track_id: tpl.suggested_music_id,
    });
    setSection('create');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsSaved(null);
    try {
      const updated = await updateStudioSettings(session, {
        studio_name: studioName.trim(),
        default_display_style: defaultStyle,
        enable_floating_hearts: floatingHearts,
        session_ttl_minutes: ttlMinutes,
      });
      onSettingsChanged(updated);
      setSettingsSaved('Studio settings saved.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
      }
    }
  };

  const handleChangePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setPinSuccess(null);

    if (!/^(?:\d{4}|\d{6})$/.test(newPin)) {
      setPinError('New PIN must be exactly 4 or 6 numeric digits.');
      return;
    }
    if (newPin !== confirmNewPin) {
      setPinError('New PIN and confirmation do not match.');
      return;
    }

    setChangingPin(true);
    try {
      const rotatedSession = await changePinCode(session, currentPin, newPin);
      onSessionRotated(rotatedSession);
      setCurrentPin('');
      setNewPin('');
      setConfirmNewPin('');
      setPinSuccess('Private PIN updated and session ID rotated securely.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && !err.message.includes('Current PIN')) {
        onSessionExpired();
        return;
      }
      setPinError(err instanceof Error ? err.message : 'Could not change PIN.');
    } finally {
      setChangingPin(false);
    }
  };

  const handleDeleteSurpriseFromList = async (id: string) => {
    try {
      await deleteSurprise(session, id);
      const remaining = surprises.filter((s) => s.id !== id);
      onSurprisesChanged(remaining);
      if (selectedSurpriseId === id) {
        setSelectedSurpriseId(remaining[0]?.id || null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
      }
    }
  };

  const handleCopyLink = async (surprise: Surprise) => {
    const url = `${window.location.origin}/?surprise=${encodeURIComponent(surprise.share_slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(surprise.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const navItems: Array<{
    id: DashboardSection;
    label: string;
    icon: typeof FolderHeart;
  }> = [
    { id: 'create', label: 'Create Surprise', icon: PlusCircle },
    { id: 'surprises', label: 'My Surprises', icon: FolderHeart },
    { id: 'gallery', label: 'Couple Photo Gallery', icon: ImageIcon },
    { id: 'music', label: 'Music Library', icon: Music },
    { id: 'templates', label: 'Templates', icon: LayoutTemplate },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'change_pin', label: 'Change PIN', icon: KeyRound },
  ];

  return (
    <div className="min-h-screen bg-[#faf8f6] text-[#191416] flex flex-col">
      {/* Strict 3-Zone Top Bar */}
      <header className="border-b border-[#e8dfe1] bg-white/95 backdrop-blur-sm sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-8">
          <span className="font-display text-xl font-semibold tracking-tight text-[#191416] whitespace-nowrap shrink-0">
            Surprise Code
          </span>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#5c5055]">
            <button
              type="button"
              onClick={() => setSection('surprises')}
              className="hover:text-[#191416] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              My Surprises
            </button>
            <button
              type="button"
              onClick={() => setSection('gallery')}
              className="hover:text-[#191416] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Photo Gallery
            </button>
            <button
              type="button"
              onClick={() => setSection('music')}
              className="hover:text-[#191416] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Music Library
            </button>
            <button
              type="button"
              onClick={() => onOpenPublicLink('elena-and-julian')}
              className="hover:text-[#191416] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Public Demo
            </button>
          </nav>

          <button
            type="button"
            onClick={() => {
              audioControllerRef.current?.stop();
              onLockDashboard();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#191416] hover:bg-[#31282c] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock Dashboard</span>
          </button>
        </div>
      </header>

      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Dashboard Sidebar Navigation */}
        <aside className="lg:col-span-3 space-y-6">
          <div className="rounded-2xl bg-white border border-[#e7dce0] p-4 space-y-1">
            <div className="px-3 py-2 mb-1">
              <p className="text-xs text-[#8e334b] font-medium truncate">{settings.studio_name}</p>
              <p className="text-[11px] text-[#6f6267] mt-0.5">
                {surprises.length} {surprises.length === 1 ? 'surprise' : 'surprises'}
              </p>
            </div>

            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left cursor-pointer ${
                    active
                      ? 'bg-[#c81e4a] text-white'
                      : 'text-[#4a3f43] hover:bg-[#faf4f5] hover:text-[#191416]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}

            <div className="pt-2 mt-2 border-t border-[#efe7e9]">
              <button
                type="button"
                onClick={() => {
                  audioControllerRef.current?.stop();
                  onLockDashboard();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[#7e223a] hover:bg-[#fdf2f4] transition-colors text-left cursor-pointer"
              >
                <Lock className="w-4 h-4 shrink-0" />
                <span>Lock Dashboard</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Active Dashboard Panel */}
        <main className="lg:col-span-9 min-w-0">
          {(section === 'create' || section === 'gallery') && (
            <SurpriseStudio
              session={session}
              surprises={surprises}
              musicTracks={musicTracks}
              selectedSurpriseId={selectedSurpriseId}
              forceCreateMode={section === 'create'}
              initialDraftTemplate={draftTemplate}
              defaultDisplayStyle={settings.default_display_style}
              onConsumeDraftTemplate={() => setDraftTemplate(null)}
              onSelectSurprise={(id) => {
                setSelectedSurpriseId(id);
                setSection('gallery');
              }}
              onSurprisesChanged={onSurprisesChanged}
              onOpenPublicLink={onOpenPublicLink}
              onSessionExpired={onSessionExpired}
            />
          )}

          {section === 'surprises' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#e7dce0]">
                <div>
                  <p className="text-xs text-[#8e334b] font-medium mb-1">Private Collection</p>
                  <h1 className="font-display text-3xl font-medium text-[#191416]">
                    My Love Surprises
                  </h1>
                </div>
                <button
                  type="button"
                  onClick={() => setSection('create')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#c81e4a] hover:bg-[#b01840] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Create Surprise</span>
                </button>
              </div>

              {surprises.length === 0 ? (
                <div className="rounded-2xl bg-white border border-[#e7dce0] p-12 text-center space-y-4">
                  <h2 className="font-display text-2xl font-medium text-[#191416]">
                    Create your first Love Surprise
                  </h2>
                  <p className="text-sm text-[#64585d] max-w-md mx-auto">
                    Upload couple photographs, choose from seven animated gallery styles, add a
                    soundtrack, and share a private link that opens without a PIN.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setSection('create')}
                      className="px-5 py-2.5 rounded-lg bg-[#c81e4a] hover:bg-[#b01840] text-white text-xs font-medium cursor-pointer"
                    >
                      Start Creating
                    </button>
                    <button
                      type="button"
                      onClick={() => setSection('templates')}
                      className="px-5 py-2.5 rounded-lg border border-[#dfd5d8] bg-white hover:bg-[#faf5f6] text-xs font-medium text-[#191416] cursor-pointer"
                    >
                      Browse Templates
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {surprises.map((item) => {
                    const styleLabel =
                      DISPLAY_STYLE_OPTIONS.find((d) => d.id === item.display_style)?.label ||
                      item.display_style;
                    const coverPhoto = item.photos[0];
                    return (
                      <article
                        key={item.id}
                        className="rounded-2xl bg-white border border-[#e7dce0] overflow-hidden flex flex-col"
                      >
                        <div className="aspect-[16/10] bg-[#f4ecef] relative">
                          {coverPhoto ? (
                            <SecurePhoto
                              src={coverPhoto.image_url}
                              alt={item.title}
                              authToken={session.token}
                              className="w-full h-full"
                              fallbackTitle={item.title}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs text-[#7c6e73]">
                              No couple photos uploaded yet
                            </div>
                          )}
                        </div>

                        <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2 text-xs text-[#76686d]">
                              <span>{item.is_published ? 'Published' : 'Private Draft'}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular">
                                {item.photos.length} photos
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{styleLabel}</span>
                            </div>
                            <h2 className="font-display text-xl font-medium text-[#191416]">
                              {item.title}
                            </h2>
                            <p className="text-xs font-medium text-[#c81e4a]">
                              {item.partner_names}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#f2ebed]">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSurpriseId(item.id);
                                setSection('gallery');
                              }}
                              className="px-3.5 py-2 rounded-lg bg-[#191416] hover:bg-[#31282c] text-white text-xs font-medium cursor-pointer"
                            >
                              Manage Photos
                            </button>

                            {item.is_published && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyLink(item)}
                                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#dfd5d8] hover:bg-[#faf5f6] text-xs font-medium cursor-pointer"
                                >
                                  {copiedId === item.id ? (
                                    <Check className="w-3.5 h-3.5 text-[#177245]" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                  <span>{copiedId === item.id ? 'Copied' : 'Copy Link'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenPublicLink(item.share_slug)}
                                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#dfd5d8] hover:bg-[#faf5f6] text-xs font-medium cursor-pointer"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>View</span>
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => void handleDeleteSurpriseFromList(item.id)}
                              aria-label={`Delete ${item.title}`}
                              className="ml-auto inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#a3203d] hover:bg-[#fef2f2] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {section === 'music' && (
            <div className="space-y-8">
              <div className="pb-5 border-b border-[#e7dce0]">
                <p className="text-xs text-[#8e334b] font-medium mb-1">Soundtracks</p>
                <h1 className="font-display text-3xl font-medium text-[#191416]">Music Library</h1>
                <p className="text-sm text-[#64585d] mt-1">
                  Preview built-in romantic scores or upload custom MP3, WAV, OGG, or WEBM audio for your Love Surprises.
                </p>
              </div>

              {musicNotice && (
                <div className="rounded-xl bg-[#f1f9f4] border border-[#cce8d7] px-4 py-3 text-sm text-[#195a36]">
                  {musicNotice}
                </div>
              )}
              {musicError && (
                <div className="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-4 py-3 text-sm text-[#991b1b]">
                  {musicError}
                </div>
              )}

              {/* Upload Custom Audio Card */}
              <div className="rounded-2xl bg-white border border-[#e7dce0] p-6 space-y-4">
                <h2 className="font-display text-xl font-medium text-[#191416]">
                  Upload Custom Audio Track
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={audioTitle}
                    onChange={(e) => setAudioTitle(e.target.value)}
                    placeholder="Track Title (e.g. Our Song)"
                    className="px-3.5 py-2 rounded-lg border border-[#dfd5d8] text-sm focus:outline-none focus:border-[#c81e4a]"
                  />
                  <input
                    type="text"
                    value={audioArtist}
                    onChange={(e) => setAudioArtist(e.target.value)}
                    placeholder="Artist / Label"
                    className="px-3.5 py-2 rounded-lg border border-[#dfd5d8] text-sm focus:outline-none focus:border-[#c81e4a]"
                  />
                  <input
                    type="text"
                    value={audioMood}
                    onChange={(e) => setAudioMood(e.target.value)}
                    placeholder="Mood (e.g. Acoustic)"
                    className="px-3.5 py-2 rounded-lg border border-[#dfd5d8] text-sm focus:outline-none focus:border-[#c81e4a]"
                  />
                </div>
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/webm"
                  onChange={handleUploadAudioFile}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingAudio}
                  onClick={() => audioInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#c81e4a] hover:bg-[#b01840] disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>{uploadingAudio ? 'Uploading Audio...' : 'Upload Audio File (Max 12 MB)'}</span>
                </button>
              </div>

              {/* Track List */}
              <div className="space-y-3">
                {musicTracks.map((track) => {
                  const isPlaying = playingTrackId === track.id;
                  return (
                    <div
                      key={track.id}
                      className="rounded-2xl bg-white border border-[#e7dce0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <button
                          type="button"
                          onClick={() => void handleTogglePlayTrack(track)}
                          aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            isPlaying
                              ? 'bg-[#c81e4a] text-white'
                              : 'bg-[#faf2f4] text-[#c81e4a] hover:bg-[#f4e2e7]'
                          }`}
                        >
                          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                        </button>

                        <div className="min-w-0">
                          <h3 className="font-display text-lg font-medium text-[#191416] truncate">
                            {track.title}
                          </h3>
                          <p className="text-xs text-[#6b5e63]">
                            {track.artist} · {track.mood} · {track.duration_label}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {surprises.length > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleAssignTrackToSelected(track.id)}
                            className="px-3.5 py-2 rounded-lg border border-[#dfd5d8] hover:bg-[#faf5f6] text-xs font-medium text-[#191416] cursor-pointer"
                          >
                            Use in Active Surprise
                          </button>
                        )}
                        {track.source_type === 'upload' && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteTrack(track.id)}
                            aria-label={`Delete ${track.title}`}
                            className="w-9 h-9 rounded-lg border border-[#f2d6dc] text-[#a3203d] hover:bg-[#fef2f2] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {section === 'templates' && (
            <div className="space-y-8">
              <div className="pb-5 border-b border-[#e7dce0]">
                <p className="text-xs text-[#8e334b] font-medium mb-1">Curated Starting Points</p>
                <h1 className="font-display text-3xl font-medium text-[#191416]">
                  Love Surprise Templates
                </h1>
                <p className="text-sm text-[#64585d] mt-1">
                  Start from an occasion-tailored layout, romantic message, and soundtrack pairing.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {SURPRISE_TEMPLATES.map((tpl) => {
                  const styleLabel =
                    DISPLAY_STYLE_OPTIONS.find((d) => d.id === tpl.display_style)?.label ||
                    tpl.display_style;
                  return (
                    <article
                      key={tpl.id}
                      className="rounded-2xl bg-white border border-[#e7dce0] p-6 flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-2">
                        <p className="text-xs text-[#8e334b]">
                          {tpl.occasion} · {styleLabel}
                        </p>
                        <h2 className="font-display text-xl font-medium text-[#191416]">
                          {tpl.name}
                        </h2>
                        <p className="text-sm text-[#5c5055] leading-relaxed">
                          “{tpl.suggested_message}”
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleUseTemplate(tpl)}
                        className="self-start px-4 py-2 rounded-lg bg-[#191416] hover:bg-[#31282c] text-white text-xs font-medium transition-colors cursor-pointer"
                      >
                        Use Template
                      </button>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {section === 'settings' && (
            <div className="space-y-8 max-w-2xl">
              <div className="pb-5 border-b border-[#e7dce0]">
                <p className="text-xs text-[#8e334b] font-medium mb-1">Preferences</p>
                <h1 className="font-display text-3xl font-medium text-[#191416]">
                  Dashboard Settings
                </h1>
              </div>

              {settingsSaved && (
                <div className="rounded-xl bg-[#f1f9f4] border border-[#cce8d7] px-4 py-3 text-sm text-[#195a36]">
                  {settingsSaved}
                </div>
              )}

              <form
                onSubmit={handleSaveSettings}
                className="rounded-2xl bg-white border border-[#e7dce0] p-6 space-y-5"
              >
                <div>
                  <label htmlFor="set-studio-name" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                    Studio Name
                  </label>
                  <input
                    id="set-studio-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={studioName}
                    onChange={(e) => setStudioName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] text-sm focus:outline-none focus:border-[#c81e4a]"
                  />
                </div>

                <div>
                  <label htmlFor="set-default-style" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                    Default Couple Gallery Style
                  </label>
                  <select
                    id="set-default-style"
                    value={defaultStyle}
                    onChange={(e) => setDefaultStyle(e.target.value as DisplayStyle)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] bg-white text-sm focus:outline-none focus:border-[#c81e4a]"
                  >
                    {DISPLAY_STYLE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="set-ttl" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                    Unlocked Session Timeout (Minutes)
                  </label>
                  <input
                    id="set-ttl"
                    type="number"
                    min={5}
                    max={1440}
                    value={ttlMinutes}
                    onChange={(e) => setTtlMinutes(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] text-sm font-mono-tabular focus:outline-none focus:border-[#c81e4a]"
                  />
                </div>

                <label className="flex items-center gap-3 text-sm text-[#3b3135] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={floatingHearts}
                    onChange={(e) => setFloatingHearts(e.target.checked)}
                    className="w-4 h-4 accent-[#c81e4a]"
                  />
                  <span>Enable floating heart animations on photo galleries</span>
                </label>

                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#c81e4a] hover:bg-[#b01840] text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  Save Settings
                </button>
              </form>
            </div>
          )}

          {section === 'change_pin' && (
            <div className="space-y-8 max-w-xl">
              <div className="pb-5 border-b border-[#e7dce0]">
                <p className="text-xs text-[#8e334b] font-medium mb-1">Access Security</p>
                <h1 className="font-display text-3xl font-medium text-[#191416]">
                  Change Private PIN
                </h1>
                <p className="text-sm text-[#64585d] mt-1">
                  Update your 4 or 6 digit PIN. Changing your PIN automatically rotates your session token.
                </p>
              </div>

              {pinStatus.envManaged ? (
                <div className="rounded-2xl bg-white border border-[#e7dce0] p-6 text-sm text-[#5c5055]">
                  Your PIN is currently managed by the server <code className="font-mono-tabular">SURPRISE_ADMIN_PIN</code> environment secret. Update that secret in Settings to change the PIN.
                </div>
              ) : (
                <form
                  onSubmit={handleChangePinSubmit}
                  className="rounded-2xl bg-white border border-[#e7dce0] p-6 space-y-5"
                >
                  {pinSuccess && (
                    <div className="rounded-xl bg-[#f1f9f4] border border-[#cce8d7] px-4 py-3 text-sm text-[#195a36]">
                      {pinSuccess}
                    </div>
                  )}
                  {pinError && (
                    <div className="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-4 py-3 text-sm text-[#991b1b]">
                      {pinError}
                    </div>
                  )}

                  <div>
                    <label htmlFor="cur-pin" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                      Current PIN
                    </label>
                    <input
                      id="cur-pin"
                      type="password"
                      inputMode="numeric"
                      pattern="(?:\d{4}|\d{6})"
                      required
                      maxLength={6}
                      value={currentPin}
                      onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="Enter current 4 or 6 digit PIN"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] text-sm font-mono-tabular tracking-widest focus:outline-none focus:border-[#c81e4a]"
                    />
                  </div>

                  <div>
                    <label htmlFor="new-pin" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                      New PIN (4 or 6 digits)
                    </label>
                    <input
                      id="new-pin"
                      type="password"
                      inputMode="numeric"
                      pattern="(?:\d{4}|\d{6})"
                      required
                      maxLength={6}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="4 or 6 numeric digits"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] text-sm font-mono-tabular tracking-widest focus:outline-none focus:border-[#c81e4a]"
                    />
                  </div>

                  <div>
                    <label htmlFor="confirm-new-pin" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                      Confirm New PIN
                    </label>
                    <input
                      id="confirm-new-pin"
                      type="password"
                      inputMode="numeric"
                      pattern="(?:\d{4}|\d{6})"
                      required
                      maxLength={6}
                      value={confirmNewPin}
                      onChange={(e) => setConfirmNewPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="Re-enter new PIN"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] text-sm font-mono-tabular tracking-widest focus:outline-none focus:border-[#c81e4a]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={changingPin}
                    className="px-5 py-2.5 rounded-lg bg-[#c81e4a] hover:bg-[#b01840] disabled:opacity-60 text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    {changingPin ? 'Updating PIN...' : 'Update Private PIN'}
                  </button>
                </form>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
