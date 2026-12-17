import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  ExternalLink,
  Globe,
  ImagePlus,
  Lock,
  Music,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ApiError,
  createSurprise,
  deleteSurprise,
  deleteSurprisePhoto,
  reorderSurprisePhotos,
  replaceSurprisePhoto,
  updatePhotoMetadata,
  updateSurprise,
  uploadSurprisePhotos,
} from '../lib/api';
import { optimizeImageForUpload, validateClientImageFile } from '../lib/imageOptimizer';
import {
  DISPLAY_STYLE_OPTIONS,
  type DisplayStyle,
  type MusicTrack,
  type Surprise,
  type SurprisePhoto,
} from '../types';
import { CouplePhotoGallery } from './gallery/CouplePhotoGallery';
import { SecurePhoto } from './SecurePhoto';

interface StagedPhoto {
  localId: string;
  file: File;
  previewUrl: string;
  caption: string;
  memory_description: string;
  memory_date: string;
}

interface SurpriseStudioProps {
  session: { token: string; csrfToken: string };
  surprises: Surprise[];
  musicTracks: MusicTrack[];
  selectedSurpriseId: string | null;
  forceCreateMode?: boolean;
  initialDraftTemplate?: {
    title: string;
    romantic_message: string;
    display_style: DisplayStyle;
    music_track_id: string;
  } | null;
  defaultDisplayStyle: DisplayStyle;
  onConsumeDraftTemplate?: () => void;
  onSelectSurprise: (id: string) => void;
  onSurprisesChanged: (updatedList: Surprise[]) => void;
  onOpenPublicLink: (slug: string) => void;
  onSessionExpired: () => void;
}

export function SurpriseStudio({
  session,
  surprises,
  musicTracks,
  selectedSurpriseId,
  forceCreateMode = false,
  initialDraftTemplate,
  defaultDisplayStyle,
  onConsumeDraftTemplate,
  onSelectSurprise,
  onSurprisesChanged,
  onOpenPublicLink,
  onSessionExpired,
}: SurpriseStudioProps) {
  const activeSurprise =
    surprises.find((s) => s.id === selectedSurpriseId) || surprises[0] || null;

  const [studioTab, setStudioTab] = useState<'edit' | 'preview'>('edit');
  const [creatingNew, setCreatingNew] = useState(
    forceCreateMode || Boolean(initialDraftTemplate) || surprises.length === 0
  );

  // New surprise creation fields
  const [newTitle, setNewTitle] = useState(initialDraftTemplate?.title || '');
  const [newPartners, setNewPartners] = useState('');
  const [newMessage, setNewMessage] = useState(initialDraftTemplate?.romantic_message || '');
  const [newStyle, setNewStyle] = useState<DisplayStyle>(
    initialDraftTemplate?.display_style || defaultDisplayStyle
  );
  const [newMusicId, setNewMusicId] = useState<string>(
    initialDraftTemplate?.music_track_id || ''
  );

  // Existing surprise edit fields
  const [title, setTitle] = useState('');
  const [partnerNames, setPartnerNames] = useState('');
  const [romanticMessage, setRomanticMessage] = useState('');
  const [displayStyle, setDisplayStyle] = useState<DisplayStyle>(defaultDisplayStyle);
  const [musicTrackId, setMusicTrackId] = useState<string>('');

  // Staged local photos before upload
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Per-photo edit drafts keyed by photo id
  const [photoDrafts, setPhotoDrafts] = useState<
    Record<string, { caption: string; memory_description: string; memory_date: string }>
  >({});

  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replacingPhotoId, setReplacingPhotoId] = useState<string | null>(null);

  useEffect(() => {
    if (forceCreateMode) {
      setCreatingNew(true);
    }
  }, [forceCreateMode]);

  useEffect(() => {
    if (initialDraftTemplate) {
      setCreatingNew(true);
      setNewTitle(initialDraftTemplate.title);
      setNewMessage(initialDraftTemplate.romantic_message);
      setNewStyle(initialDraftTemplate.display_style);
      setNewMusicId(initialDraftTemplate.music_track_id);
      onConsumeDraftTemplate?.();
    }
  }, [initialDraftTemplate, onConsumeDraftTemplate]);

  useEffect(() => {
    if (surprises.length === 0) {
      setCreatingNew(true);
    }
  }, [surprises.length]);

  useEffect(() => {
    if (!activeSurprise) return;
    setTitle(activeSurprise.title);
    setPartnerNames(activeSurprise.partner_names);
    setRomanticMessage(activeSurprise.romantic_message);
    setDisplayStyle(activeSurprise.display_style);
    setMusicTrackId(activeSurprise.music_track_id || '');

    const drafts: Record<
      string,
      { caption: string; memory_description: string; memory_date: string }
    > = {};
    for (const p of activeSurprise.photos) {
      drafts[p.id] = {
        caption: p.caption,
        memory_description: p.memory_description,
        memory_date: p.memory_date || '',
      };
    }
    setPhotoDrafts(drafts);
  }, [activeSurprise]);

  useEffect(() => {
    return () => {
      for (const item of stagedPhotos) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, [stagedPhotos]);

  const handleApiError = (err: unknown, fallback: string) => {
    if (err instanceof ApiError && err.status === 401) {
      onSessionExpired();
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : fallback);
  };

  const replaceSurpriseInList = (updated: Surprise) => {
    const exists = surprises.some((s) => s.id === updated.id);
    const next = exists
      ? surprises.map((s) => (s.id === updated.id ? updated : s))
      : [updated, ...surprises];
    onSurprisesChanged(next);
  };

  const clearFeedback = () => {
    setErrorMsg(null);
    setStatusNotice(null);
  };

  const handleCreateSurprise = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusyMessage('Creating your Love Surprise...');
    try {
      const created = await createSurprise(session, {
        title: newTitle.trim(),
        partner_names: newPartners.trim(),
        romantic_message: newMessage.trim(),
        display_style: newStyle,
        music_track_id: newMusicId || null,
      });
      replaceSurpriseInList(created);
      onSelectSurprise(created.id);
      setCreatingNew(false);
      setNewTitle('');
      setNewPartners('');
      setNewMessage('');
      setStatusNotice('Love Surprise created. Upload your couple photos below.');
    } catch (err) {
      handleApiError(err, 'Could not create surprise.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSaveDetails = async () => {
    if (!activeSurprise) return;
    clearFeedback();
    setBusyMessage('Saving surprise details...');
    try {
      const updated = await updateSurprise(session, activeSurprise.id, {
        title: title.trim(),
        partner_names: partnerNames.trim(),
        romantic_message: romanticMessage.trim(),
        display_style: displayStyle,
        music_track_id: musicTrackId || null,
      });
      replaceSurpriseInList(updated);
      setStatusNotice('Surprise details saved.');
    } catch (err) {
      handleApiError(err, 'Failed to save changes.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSelectDisplayStyle = async (style: DisplayStyle) => {
    setDisplayStyle(style);
    if (!activeSurprise) return;
    clearFeedback();
    try {
      const updated = await updateSurprise(session, activeSurprise.id, {
        display_style: style,
      });
      replaceSurpriseInList(updated);
    } catch (err) {
      handleApiError(err, 'Could not update display style.');
    }
  };

  const handleTogglePublish = async () => {
    if (!activeSurprise) return;
    clearFeedback();
    setBusyMessage(
      activeSurprise.is_published ? 'Moving back to private draft...' : 'Publishing surprise...'
    );
    try {
      const updated = await updateSurprise(session, activeSurprise.id, {
        is_published: !activeSurprise.is_published,
      });
      replaceSurpriseInList(updated);
      setStatusNotice(
        updated.is_published
          ? 'Your Love Surprise is live and ready to share without a PIN.'
          : 'Surprise is now private and hidden from public links.'
      );
    } catch (err) {
      handleApiError(err, 'Could not change publish status.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleDeleteSurprise = async () => {
    if (!activeSurprise) return;
    clearFeedback();
    setBusyMessage('Removing surprise...');
    try {
      await deleteSurprise(session, activeSurprise.id);
      const remaining = surprises.filter((s) => s.id !== activeSurprise.id);
      onSurprisesChanged(remaining);
      if (remaining[0]) {
        onSelectSurprise(remaining[0].id);
      } else {
        setCreatingNew(true);
      }
      setStatusNotice('Surprise deleted.');
    } catch (err) {
      handleApiError(err, 'Could not delete surprise.');
    } finally {
      setBusyMessage(null);
    }
  };

  const stageFilesForPreview = async (fileList: FileList | File[]) => {
    clearFeedback();
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const newStaged: StagedPhoto[] = [];
    for (const rawFile of files) {
      const validationError = validateClientImageFile(rawFile);
      if (validationError) {
        setErrorMsg(validationError);
        continue;
      }
      try {
        const optimized = await optimizeImageForUpload(rawFile);
        const previewUrl = URL.createObjectURL(optimized);
        newStaged.push({
          localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file: optimized,
          previewUrl,
          caption: rawFile.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '),
          memory_description: '',
          memory_date: '',
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to process selected image.');
      }
    }

    if (newStaged.length > 0) {
      setStagedPhotos((prev) => [...prev, ...newStaged].slice(0, 12));
    }
  };

  const removeStagedPhoto = (localId: string) => {
    setStagedPhotos((prev) => {
      const target = prev.find((p) => p.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.localId !== localId);
    });
  };

  const handleUploadStagedPhotos = async () => {
    if (!activeSurprise || stagedPhotos.length === 0) return;
    clearFeedback();
    setBusyMessage(`Uploading ${stagedPhotos.length} couple photo(s)...`);

    try {
      const updated = await uploadSurprisePhotos(
        session,
        activeSurprise.id,
        stagedPhotos.map((item) => ({
          file: item.file,
          caption: item.caption.trim(),
          memory_description: item.memory_description.trim(),
          memory_date: item.memory_date.trim() || null,
        }))
      );
      for (const item of stagedPhotos) {
        URL.revokeObjectURL(item.previewUrl);
      }
      setStagedPhotos([]);
      replaceSurpriseInList(updated);
      setStatusNotice('Photos uploaded securely to your Love Surprise.');
    } catch (err) {
      handleApiError(err, 'Upload failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSavePhotoMetadata = async (photo: SurprisePhoto) => {
    if (!activeSurprise) return;
    const draft = photoDrafts[photo.id];
    if (!draft) return;
    clearFeedback();
    setBusyMessage('Saving memory details...');
    try {
      const updated = await updatePhotoMetadata(session, activeSurprise.id, photo.id, {
        caption: draft.caption.trim(),
        memory_description: draft.memory_description.trim(),
        memory_date: draft.memory_date.trim() || null,
      });
      replaceSurpriseInList(updated);
      setStatusNotice('Photo caption and memory details saved.');
    } catch (err) {
      handleApiError(err, 'Could not update photo details.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    if (!activeSurprise) return;
    clearFeedback();
    setBusyMessage('Removing photo...');
    try {
      const updated = await deleteSurprisePhoto(session, activeSurprise.id, photoId);
      replaceSurpriseInList(updated);
      setStatusNotice('Photo removed.');
    } catch (err) {
      handleApiError(err, 'Could not remove photo.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleMovePhoto = async (index: number, direction: -1 | 1) => {
    if (!activeSurprise) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= activeSurprise.photos.length) return;
    const ids = activeSurprise.photos.map((p) => p.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIndex, 0, moved);

    clearFeedback();
    try {
      const updated = await reorderSurprisePhotos(session, activeSurprise.id, ids);
      replaceSurpriseInList(updated);
    } catch (err) {
      handleApiError(err, 'Could not reorder photos.');
    }
  };

  const triggerReplacePhoto = (photoId: string) => {
    setReplacingPhotoId(photoId);
    replaceInputRef.current?.click();
  };

  const handleReplaceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeSurprise || !replacingPhotoId) return;

    const validationError = validateClientImageFile(file);
    if (validationError) {
      setErrorMsg(validationError);
      setReplacingPhotoId(null);
      return;
    }

    clearFeedback();
    setBusyMessage('Replacing photo...');
    try {
      const optimized = await optimizeImageForUpload(file);
      const updated = await replaceSurprisePhoto(
        session,
        activeSurprise.id,
        replacingPhotoId,
        optimized
      );
      replaceSurpriseInList(updated);
      setStatusNotice('Photo replaced.');
    } catch (err) {
      handleApiError(err, 'Failed to replace photo.');
    } finally {
      setBusyMessage(null);
      setReplacingPhotoId(null);
    }
  };

  const shareUrl = activeSurprise
    ? `${window.location.origin}/?surprise=${encodeURIComponent(activeSurprise.share_slug)}`
    : '';

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setStatusNotice(`Share link: ${shareUrl}`);
    }
  };

  const previewPhotos: SurprisePhoto[] = activeSurprise
    ? [
        ...activeSurprise.photos,
        ...stagedPhotos.map((s, idx) => ({
          id: s.localId,
          surprise_id: activeSurprise.id,
          image_url: s.previewUrl,
          caption: s.caption || 'Staged Preview',
          memory_description: s.memory_description,
          memory_date: s.memory_date || null,
          display_order: activeSurprise.photos.length + idx,
          mime_type: s.file.type,
          file_size: s.file.size,
          created_at: new Date().toISOString(),
        })),
      ]
    : [];

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#e7dce0]">
        <div>
          <p className="text-xs text-[#8e334b] font-medium mb-1">
            {creatingNew ? 'Create Surprise' : 'Couple Photo Gallery & Editor'}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#191416]">
            {creatingNew ? 'New Love Surprise' : activeSurprise?.title || 'Couple Photo Gallery'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {surprises.length > 0 && !creatingNew && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#f3eced]">
              <button
                type="button"
                onClick={() => setStudioTab('edit')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioTab === 'edit'
                    ? 'bg-white text-[#191416] shadow-sm'
                    : 'text-[#66595e] hover:text-[#191416]'
                }`}
              >
                Edit & Upload
              </button>
              <button
                type="button"
                onClick={() => setStudioTab('preview')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioTab === 'preview'
                    ? 'bg-white text-[#191416] shadow-sm'
                    : 'text-[#66595e] hover:text-[#191416]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Live Preview</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              clearFeedback();
              setCreatingNew((prev) => !prev);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#191416] hover:bg-[#31282c] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{creatingNew && surprises.length > 0 ? 'Back to Editor' : 'New Surprise'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {busyMessage && (
        <div className="rounded-xl bg-[#faf3f5] border border-[#ebd7dd] px-4 py-3 text-sm text-[#6b2638]">
          {busyMessage}
        </div>
      )}
      {statusNotice && (
        <div className="rounded-xl bg-[#f1f9f4] border border-[#cce8d7] px-4 py-3 text-sm text-[#195a36]">
          {statusNotice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-4 py-3 text-sm text-[#991b1b]">
          {errorMsg}
        </div>
      )}

      {/* Existing Surprises Switcher */}
      {surprises.length > 0 && !creatingNew && (
        <div className="flex flex-wrap items-center gap-2">
          {surprises.map((item) => {
            const selected = activeSurprise?.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  clearFeedback();
                  onSelectSurprise(item.id);
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selected
                    ? 'bg-[#c81e4a] text-white border-[#c81e4a]'
                    : 'bg-white text-[#3d3337] border-[#e4d9dc] hover:bg-[#faf5f6]'
                }`}
              >
                {item.title} · {item.photos.length} photos
              </button>
            );
          })}
        </div>
      )}

      {/* Create Form */}
      {creatingNew || !activeSurprise ? (
        <form
          onSubmit={handleCreateSurprise}
          className="rounded-2xl bg-white border border-[#e7dce0] p-6 sm:p-8 space-y-6 max-w-3xl"
        >
          <div className="space-y-1">
            <h3 className="font-display text-2xl font-medium text-[#191416]">
              Start a Personalized Love Surprise
            </h3>
            <p className="text-sm text-[#64585d]">
              Add your couple names, romantic message, soundtrack, and choose a gallery style.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="new-title" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                Surprise Title
              </label>
              <input
                id="new-title"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Our Third Anniversary"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] text-sm focus:outline-none focus:border-[#c81e4a]"
              />
            </div>

            <div>
              <label htmlFor="new-partners" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                Couple Names
              </label>
              <input
                id="new-partners"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={newPartners}
                onChange={(e) => setNewPartners(e.target.value)}
                placeholder="e.g. Maya & Liam"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] text-sm focus:outline-none focus:border-[#c81e4a]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="new-message" className="block text-xs font-medium text-[#3b3135] mb-1.5">
              Personalized Romantic Message
            </label>
            <textarea
              id="new-message"
              rows={4}
              maxLength={2500}
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Write a heartfelt note for your partner..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] text-sm focus:outline-none focus:border-[#c81e4a]"
            />
          </div>

          <div>
            <label htmlFor="new-music" className="block text-xs font-medium text-[#3b3135] mb-1.5">
              Background Soundtrack (Optional)
            </label>
            <select
              id="new-music"
              value={newMusicId}
              onChange={(e) => setNewMusicId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] bg-white text-sm focus:outline-none focus:border-[#c81e4a]"
            >
              <option value="">No background music</option>
              {musicTracks.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.title} — {track.mood}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="text-xs font-medium text-[#3b3135] mb-2">Initial Photo Display Style</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {DISPLAY_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setNewStyle(opt.id)}
                  className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                    newStyle === opt.id
                      ? 'border-[#c81e4a] bg-[#fdf4f6]'
                      : 'border-[#e6dcdf] hover:bg-[#faf7f8]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#191416]">{opt.label}</div>
                  <div className="text-[11px] text-[#6d6065] mt-0.5">{opt.subtitle}</div>
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-[#c81e4a] hover:bg-[#b01840] text-white text-sm font-medium transition-colors cursor-pointer"
          >
            Create Surprise & Upload Photos
          </button>
        </form>
      ) : studioTab === 'preview' ? (
        <div className="space-y-8">
          <div className="rounded-2xl bg-white border border-[#e7dce0] p-6 sm:p-10 text-center space-y-4">
            <p className="text-xs text-[#8e334b]">
              Pre-Publish Preview ·{' '}
              {DISPLAY_STYLE_OPTIONS.find((d) => d.id === displayStyle)?.label}
            </p>
            <h3 className="font-display text-3xl sm:text-5xl font-medium text-[#191416] max-w-2xl mx-auto">
              {title || activeSurprise.title}
            </h3>
            <p className="font-display italic text-xl text-[#c81e4a]">
              {partnerNames || activeSurprise.partner_names}
            </p>
            {romanticMessage && (
              <p className="text-sm sm:text-base text-[#54484c] max-w-2xl mx-auto leading-relaxed">
                {romanticMessage}
              </p>
            )}
          </div>

          <CouplePhotoGallery
            photos={previewPhotos}
            displayStyle={displayStyle}
            authToken={session.token}
            partnerNames={partnerNames}
          />
        </div>
      ) : (
        <div className="space-y-10">
          {/* Publish Status & Share Bar */}
          <div className="rounded-2xl bg-white border border-[#e7dce0] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-[#5d5156]">
                {activeSurprise.is_published ? (
                  <Globe className="w-3.5 h-3.5 text-[#177245]" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[#7c6e73]" />
                )}
                <span className="font-medium text-[#191416]">
                  {activeSurprise.is_published ? 'Published Surprise' : 'Private Draft'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {activeSurprise.photos.length} uploaded photos
                </span>
              </div>
              <p className="text-xs text-[#6e6166]">
                {activeSurprise.is_published
                  ? 'Recipients can open this shared link without needing your private PIN.'
                  : 'Private drafts and uploaded photos remain protected until you publish.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {activeSurprise.is_published && (
                <>
                  <button
                    type="button"
                    onClick={handleCopyShareUrl}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#dfd5d8] bg-white hover:bg-[#faf5f6] text-xs font-medium text-[#191416] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedLink ? (
                      <Check className="w-3.5 h-3.5 text-[#177245]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPublicLink(activeSurprise.share_slug)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#dfd5d8] bg-white hover:bg-[#faf5f6] text-xs font-medium text-[#191416] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Public View</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleTogglePublish}
                className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSurprise.is_published
                    ? 'border border-[#dfd5d8] bg-white text-[#191416] hover:bg-[#faf5f6]'
                    : 'bg-[#c81e4a] text-white hover:bg-[#b01840]'
                }`}
              >
                {activeSurprise.is_published ? 'Unpublish to Draft' : 'Publish Surprise'}
              </button>

              <button
                type="button"
                onClick={handleDeleteSurprise}
                aria-label="Delete this surprise"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#ecd7dc] text-[#a3203d] hover:bg-[#fef2f2] transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Story Details & Display Style Picker */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
            <section className="xl:col-span-5 rounded-2xl bg-white border border-[#e7dce0] p-6 space-y-5">
              <h3 className="font-display text-xl font-medium text-[#191416]">
                Love Story, Message & Music
              </h3>

              <div>
                <label htmlFor="edit-title" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                  Surprise Title
                </label>
                <input
                  id="edit-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] text-sm focus:outline-none focus:border-[#c81e4a]"
                />
              </div>

              <div>
                <label htmlFor="edit-partners" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                  Partner Names
                </label>
                <input
                  id="edit-partners"
                  type="text"
                  value={partnerNames}
                  onChange={(e) => setPartnerNames(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] text-sm focus:outline-none focus:border-[#c81e4a]"
                />
              </div>

              <div>
                <label htmlFor="edit-music" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-[#c81e4a]" />
                    <span>Soundtrack</span>
                  </span>
                </label>
                <select
                  id="edit-music"
                  value={musicTrackId}
                  onChange={(e) => setMusicTrackId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] bg-white text-sm focus:outline-none focus:border-[#c81e4a]"
                >
                  <option value="">No background music</option>
                  {musicTracks.map((track) => (
                    <option key={track.id} value={track.id}>
                      {track.title} — {track.mood}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="edit-message" className="block text-xs font-medium text-[#3b3135] mb-1.5">
                  Romantic Message
                </label>
                <textarea
                  id="edit-message"
                  rows={4}
                  value={romanticMessage}
                  onChange={(e) => setRomanticMessage(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd5d8] text-sm focus:outline-none focus:border-[#c81e4a]"
                />
              </div>

              <button
                type="button"
                onClick={handleSaveDetails}
                className="w-full py-2.5 px-4 rounded-lg bg-[#191416] hover:bg-[#31282c] text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Save Story Details
              </button>
            </section>

            {/* 7 Display Styles Selector */}
            <section className="xl:col-span-7 rounded-2xl bg-white border border-[#e7dce0] p-6 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-xl font-medium text-[#191416]">
                    Couple Photo Display Style
                  </h3>
                  <p className="text-xs text-[#665a5f] mt-0.5">
                    Choose how your memories unfold for your partner.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStudioTab('preview')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#c81e4a] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview Style</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {DISPLAY_STYLE_OPTIONS.map((opt) => {
                  const selected = displayStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectDisplayStyle(opt.id)}
                      className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                        selected
                          ? 'border-[#c81e4a] bg-[#fdf4f6] shadow-sm'
                          : 'border-[#e7dcdf] hover:bg-[#faf7f8]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#191416]">{opt.label}</span>
                        <span className="text-[11px] text-[#8e334b]">{opt.subtitle}</span>
                      </div>
                      <p className="text-xs text-[#63575c] mt-1 leading-relaxed">
                        {opt.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Multi-Photo Upload */}
          <section className="rounded-2xl bg-white border border-[#e7dce0] p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-2xl font-medium text-[#191416]">
                  Upload Couple Photos
                </h3>
                <p className="text-xs sm:text-sm text-[#64585d] mt-1">
                  Supports JPG, JPEG, PNG, and WEBP up to 8 MB each. Preview and add captions before uploading.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/jpg,image/png,image/webp"
                onChange={(e) => {
                  if (e.target.files) {
                    void stageFilesForPreview(e.target.files);
                  }
                  e.target.value = '';
                }}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#c81e4a] hover:bg-[#b01840] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Select Photos</span>
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files) {
                  void stageFilesForPreview(e.dataTransfer.files);
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-[#c81e4a] bg-[#fdf4f6]'
                  : 'border-[#dfd5d8] hover:border-[#c81e4a]/50 bg-[#fcfafa]'
              }`}
            >
              <Upload className="w-7 h-7 text-[#9f5669] mx-auto mb-2" />
              <p className="text-sm font-medium text-[#191416]">
                Drag and drop couple photos here, or click to browse
              </p>
              <p className="text-xs text-[#73666b] mt-1">
                Up to 12 photos per upload · Automatically optimized for crisp display and fast loading
              </p>
            </div>

            {stagedPhotos.length > 0 && (
              <div className="space-y-4 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-medium text-[#191416]">
                    Ready to Upload ({stagedPhotos.length})
                  </p>
                  <button
                    type="button"
                    onClick={handleUploadStagedPhotos}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#191416] hover:bg-[#31282c] text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload All {stagedPhotos.length} Photos</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {stagedPhotos.map((item) => (
                    <div
                      key={item.localId}
                      className="rounded-xl border border-[#e7dce0] bg-[#fcfafa] p-4 flex flex-col sm:flex-row gap-4"
                    >
                      <div className="w-full sm:w-32 aspect-[4/3] sm:aspect-square rounded-lg overflow-hidden bg-[#efe8ea] shrink-0">
                        <img
                          src={item.previewUrl}
                          alt={item.caption || 'Staged preview'}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={item.caption}
                            onChange={(e) =>
                              setStagedPhotos((prev) =>
                                prev.map((p) =>
                                  p.localId === item.localId ? { ...p, caption: e.target.value } : p
                                )
                              )
                            }
                            placeholder="Photo caption"
                            className="w-full px-3 py-1.5 rounded-lg border border-[#dfd5d8] bg-white text-xs font-medium focus:outline-none focus:border-[#c81e4a]"
                          />
                          <button
                            type="button"
                            onClick={() => removeStagedPhoto(item.localId)}
                            aria-label="Remove staged photo"
                            className="w-8 h-8 rounded-lg hover:bg-[#fef2f2] text-[#a3203d] flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <input
                          type="date"
                          value={item.memory_date}
                          onChange={(e) =>
                            setStagedPhotos((prev) =>
                              prev.map((p) =>
                                p.localId === item.localId
                                  ? { ...p, memory_date: e.target.value }
                                  : p
                              )
                            )
                          }
                          className="w-full px-3 py-1.5 rounded-lg border border-[#dfd5d8] bg-white text-xs focus:outline-none focus:border-[#c81e4a]"
                        />

                        <textarea
                          rows={2}
                          value={item.memory_description}
                          onChange={(e) =>
                            setStagedPhotos((prev) =>
                              prev.map((p) =>
                                p.localId === item.localId
                                  ? { ...p, memory_description: e.target.value }
                                  : p
                              )
                            )
                          }
                          placeholder="Special memory description..."
                          className="w-full px-3 py-1.5 rounded-lg border border-[#dfd5d8] bg-white text-xs focus:outline-none focus:border-[#c81e4a]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Uploaded Couple Memories Manager */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-medium text-[#191416]">
                Saved Couple Memories ({activeSurprise.photos.length})
              </h3>
              <input
                ref={replaceInputRef}
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp"
                onChange={handleReplaceFileSelected}
                className="hidden"
              />
            </div>

            {activeSurprise.photos.length === 0 ? (
              <div className="rounded-2xl border border-[#e7dce0] bg-white p-10 text-center text-sm text-[#665a5f]">
                No photos uploaded to this surprise yet. Select photos above to begin.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {activeSurprise.photos.map((photo, index) => {
                  const draft = photoDrafts[photo.id] || {
                    caption: photo.caption,
                    memory_description: photo.memory_description,
                    memory_date: photo.memory_date || '',
                  };

                  return (
                    <div
                      key={photo.id}
                      className="rounded-2xl bg-white border border-[#e7dce0] p-4 sm:p-5 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row gap-4">
                        <div className="w-full sm:w-40 aspect-[4/3] rounded-xl overflow-hidden shrink-0 border border-[#eee5e7]">
                          <SecurePhoto
                            src={photo.image_url}
                            alt={photo.caption || `Memory ${index + 1}`}
                            authToken={session.token}
                            className="w-full h-full"
                          />
                        </div>

                        <div className="flex-1 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-xs text-[#73666b]">
                            <span className="font-mono-tabular">
                              Memory #{String(index + 1).padStart(2, '0')}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => handleMovePhoto(index, -1)}
                                aria-label="Move photo earlier"
                                className="w-7 h-7 rounded-md border border-[#e7dce0] flex items-center justify-center disabled:opacity-35 hover:bg-[#faf5f6] cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={index === activeSurprise.photos.length - 1}
                                onClick={() => handleMovePhoto(index, 1)}
                                aria-label="Move photo later"
                                className="w-7 h-7 rounded-md border border-[#e7dce0] flex items-center justify-center disabled:opacity-35 hover:bg-[#faf5f6] cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <input
                            type="text"
                            value={draft.caption}
                            onChange={(e) =>
                              setPhotoDrafts((prev) => ({
                                ...prev,
                                [photo.id]: { ...draft, caption: e.target.value },
                              }))
                            }
                            placeholder="Photo caption"
                            className="w-full px-3 py-2 rounded-lg border border-[#dfd5d8] text-sm font-medium focus:outline-none focus:border-[#c81e4a]"
                          />

                          <input
                            type="date"
                            value={draft.memory_date}
                            onChange={(e) =>
                              setPhotoDrafts((prev) => ({
                                ...prev,
                                [photo.id]: { ...draft, memory_date: e.target.value },
                              }))
                            }
                            className="w-full px-3 py-1.5 rounded-lg border border-[#dfd5d8] text-xs focus:outline-none focus:border-[#c81e4a]"
                          />
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={draft.memory_description}
                        onChange={(e) =>
                          setPhotoDrafts((prev) => ({
                            ...prev,
                            [photo.id]: { ...draft, memory_description: e.target.value },
                          }))
                        }
                        placeholder="Write the story behind this photograph..."
                        className="w-full px-3 py-2 rounded-lg border border-[#dfd5d8] text-xs sm:text-sm focus:outline-none focus:border-[#c81e4a]"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => triggerReplacePhoto(photo.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#dfd5d8] hover:bg-[#faf5f6] text-xs font-medium text-[#3b3135] cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Replace Image</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePhoto(photo.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#f2d6dc] hover:bg-[#fef2f2] text-xs font-medium text-[#a3203d] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSavePhotoMetadata(photo)}
                          className="px-4 py-1.5 rounded-lg bg-[#191416] hover:bg-[#31282c] text-white text-xs font-medium transition-colors cursor-pointer"
                        >
                          Save Memory
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
