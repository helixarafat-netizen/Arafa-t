import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';
import { formatMemoryDate } from '../../lib/imageOptimizer';
import type { SurprisePhoto } from '../../types';
import { SecurePhoto } from '../SecurePhoto';

interface PhotoLightboxProps {
  photos: SurprisePhoto[];
  currentIndex: number;
  authToken?: string | null;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
}

export function PhotoLightbox({
  photos,
  currentIndex,
  authToken,
  isPlaying,
  onTogglePlay,
  onSelectIndex,
  onClose,
}: PhotoLightboxProps) {
  const touchStartX = useRef<number | null>(null);
  const photo = photos[currentIndex];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        onSelectIndex((currentIndex + 1) % photos.length);
      } else if (e.key === 'ArrowLeft') {
        onSelectIndex((currentIndex - 1 + photos.length) % photos.length);
      } else if (e.key === ' ') {
        e.preventDefault();
        onTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentIndex, photos.length, onClose, onSelectIndex, onTogglePlay]);

  if (!photo) return null;

  const goPrev = () => onSelectIndex((currentIndex - 1 + photos.length) % photos.length);
  const goNext = () => onSelectIndex((currentIndex + 1) % photos.length);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#120d10]/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={photo.caption || 'Couple memory photo viewer'}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
        const delta = endX - touchStartX.current;
        if (Math.abs(delta) > 45) {
          if (delta < 0) goNext();
          else goPrev();
        }
        touchStartX.current = null;
      }}
    >
      {/* Top control bar */}
      <div className="flex items-center justify-between gap-4 text-white/90">
        <div className="flex items-center gap-3 text-xs sm:text-sm font-mono-tabular text-white/75">
          <span>
            {String(currentIndex + 1).padStart(2, '0')} /{' '}
            {String(photos.length).padStart(2, '0')}
          </span>
          {photo.memory_date ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-sans">{formatMemoryDate(photo.memory_date)}</span>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {photos.length > 1 && (
            <button
              type="button"
              onClick={onTogglePlay}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Slideshow'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo viewer"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Center stage */}
      <div className="relative flex-1 flex items-center justify-center my-4 min-h-0">
        {photos.length > 1 && (
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous photo"
            className="hidden sm:inline-flex items-center justify-center w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors mr-4 shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div className="relative max-w-4xl w-full max-h-full aspect-[4/3] rounded-2xl overflow-hidden shadow-2xl border border-white/15">
          <SecurePhoto
            key={photo.id}
            src={photo.image_url}
            alt={photo.caption || 'Couple memory'}
            authToken={authToken}
            loading="eager"
            className="w-full h-full"
            fallbackTitle={photo.caption || 'Memory'}
          />
        </div>

        {photos.length > 1 && (
          <button
            type="button"
            onClick={goNext}
            aria-label="Next photo"
            className="hidden sm:inline-flex items-center justify-center w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors ml-4 shrink-0 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom caption and mobile arrows */}
      <div className="max-w-3xl mx-auto w-full text-center space-y-2">
        {photo.caption ? (
          <h3 className="font-display text-xl sm:text-2xl text-white font-medium">
            {photo.caption}
          </h3>
        ) : null}
        {photo.memory_description ? (
          <p className="text-sm sm:text-base text-white/80 leading-relaxed max-w-2xl mx-auto">
            {photo.memory_description}
          </p>
        ) : null}

        {photos.length > 1 && (
          <div className="flex sm:hidden items-center justify-center gap-4 pt-2">
            <button
              type="button"
              onClick={goPrev}
              className="px-4 py-2 rounded-lg bg-white/10 text-white text-xs font-medium"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={goNext}
              className="px-4 py-2 rounded-lg bg-white/10 text-white text-xs font-medium"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
