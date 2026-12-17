import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Heart, Music, Pause, Play } from 'lucide-react';
import { RomanticAudioController } from '../lib/musicPlayer';
import { DISPLAY_STYLE_OPTIONS, type DisplayStyle, type Surprise } from '../types';
import { CouplePhotoGallery } from './gallery/CouplePhotoGallery';

interface PublicSurpriseViewerProps {
  surprise: Surprise;
  onBackHome: () => void;
  backLabel?: string;
}

export function PublicSurpriseViewer({
  surprise,
  onBackHome,
  backLabel = 'Back to Surprise Code',
}: PublicSurpriseViewerProps) {
  const [revealed, setRevealed] = useState(false);
  const [previewStyle, setPreviewStyle] = useState<DisplayStyle>(surprise.display_style);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const audioRef = useRef<RomanticAudioController | null>(null);

  useEffect(() => {
    setPreviewStyle(surprise.display_style);
  }, [surprise.display_style]);

  useEffect(() => {
    return () => {
      audioRef.current?.stop();
    };
  }, []);

  const toggleMusic = async () => {
    if (!surprise.music_track) return;
    if (!audioRef.current) {
      audioRef.current = new RomanticAudioController();
    }
    if (musicPlaying) {
      audioRef.current.stop();
      setMusicPlaying(false);
    } else {
      try {
        await audioRef.current.start(surprise.music_track);
        setMusicPlaying(true);
      } catch {
        setMusicPlaying(false);
      }
    }
  };

  const handleOpenGallery = () => {
    setRevealed(true);
    if (surprise.music_track && !musicPlaying) {
      void toggleMusic();
    }
  };

  const styleInfo = DISPLAY_STYLE_OPTIONS.find((d) => d.id === previewStyle);

  return (
    <div className="min-h-screen bg-[#faf8f6]">
      {!revealed ? (
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
          <div className="rounded-3xl bg-white border border-[#e7dce0] p-8 sm:p-14 text-center space-y-6 animate-soft-glow">
            <div className="w-14 h-14 rounded-full bg-[#fdf2f4] border border-[#f3d4dc] flex items-center justify-center mx-auto">
              <Heart className="w-6 h-6 text-[#c81e4a] fill-[#c81e4a]/20" />
            </div>

            <div className="space-y-2">
              <p className="text-xs text-[#8e334b]">
                A Personalized Love Surprise · {surprise.photos.length} Memories
              </p>
              <h1 className="font-display text-3xl sm:text-5xl font-medium text-[#191416] text-balance">
                {surprise.title}
              </h1>
              <p className="font-display italic text-xl sm:text-2xl text-[#c81e4a]">
                For {surprise.partner_names}
              </p>
            </div>

            {surprise.romantic_message && (
              <blockquote className="text-sm sm:text-base text-[#4f4448] leading-relaxed max-w-xl mx-auto pt-2">
                “{surprise.romantic_message}”
              </blockquote>
            )}

            {surprise.music_track && (
              <p className="inline-flex items-center gap-2 text-xs text-[#6d6065]">
                <Music className="w-3.5 h-3.5 text-[#c81e4a]" />
                <span>Includes soundtrack: {surprise.music_track.title}</span>
              </p>
            )}

            <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleOpenGallery}
                className="px-7 py-3 rounded-lg bg-[#c81e4a] hover:bg-[#b01840] text-white text-sm font-medium transition-colors cursor-pointer"
              >
                Open Couple Photo Gallery
              </button>
              <button
                type="button"
                onClick={() => {
                  audioRef.current?.stop();
                  onBackHome();
                }}
                className="px-5 py-3 rounded-lg border border-[#dfd5d8] bg-white hover:bg-[#faf5f6] text-sm font-medium text-[#3b3135] transition-colors cursor-pointer"
              >
                {backLabel}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                audioRef.current?.stop();
                setMusicPlaying(false);
                onBackHome();
              }}
              className="inline-flex items-center gap-2 text-xs font-medium text-[#5e5257] hover:text-[#191416] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{backLabel}</span>
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              {surprise.music_track && (
                <button
                  type="button"
                  onClick={() => void toggleMusic()}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    musicPlaying
                      ? 'bg-[#c81e4a] text-white border-[#c81e4a]'
                      : 'bg-white text-[#191416] border-[#e7dce0] hover:bg-[#faf5f6]'
                  }`}
                >
                  {musicPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>
                    {musicPlaying ? `Playing: ${surprise.music_track.title}` : `Play: ${surprise.music_track.title}`}
                  </span>
                </button>
              )}

              {surprise.is_showcase && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {DISPLAY_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPreviewStyle(opt.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        previewStyle === opt.id
                          ? 'bg-[#c81e4a] text-white'
                          : 'bg-white border border-[#e7dce0] text-[#4d4246] hover:bg-[#faf5f6]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <header className="text-center max-w-3xl mx-auto space-y-3">
            <div className="flex items-center justify-center gap-2 text-xs text-[#8e334b]">
              <span>{surprise.partner_names}</span>
              <span aria-hidden="true">·</span>
              <span>{styleInfo?.label}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{surprise.photos.length} photos</span>
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-medium text-[#191416] text-balance">
              {surprise.title}
            </h1>
            {surprise.romantic_message && (
              <p className="text-base text-[#54484c] leading-relaxed pt-1">
                {surprise.romantic_message}
              </p>
            )}
          </header>

          <CouplePhotoGallery
            photos={surprise.photos}
            displayStyle={previewStyle}
            partnerNames={surprise.partner_names}
          />
        </div>
      )}
    </div>
  );
}
