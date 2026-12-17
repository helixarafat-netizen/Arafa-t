import { useEffect, useId, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  Heart,
  Pause,
  Play,
  RotateCw,
} from 'lucide-react';
import { formatMemoryDate } from '../../lib/imageOptimizer';
import type { DisplayStyle, SurprisePhoto } from '../../types';
import { SecurePhoto } from '../SecurePhoto';
import { FloatingHeartsOverlay } from './FloatingHeartsOverlay';
import { PhotoLightbox } from './PhotoLightbox';

interface CouplePhotoGalleryProps {
  photos: SurprisePhoto[];
  displayStyle: DisplayStyle;
  authToken?: string | null;
  partnerNames?: string;
}

const POLAROID_TILTS = ['-rotate-2', 'rotate-1', '-rotate-1', 'rotate-2', '-rotate-2', 'rotate-1'];

export function CouplePhotoGallery({
  photos,
  displayStyle,
  authToken,
}: CouplePhotoGalleryProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(displayStyle === 'animated_slideshow');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const touchStartX = useRef<number | null>(null);
  const heartClipId = useId().replace(/:/g, '');

  // Keep activeIndex bounded when photos change
  useEffect(() => {
    if (activeIndex >= photos.length && photos.length > 0) {
      setActiveIndex(0);
    }
  }, [photos.length, activeIndex]);

  // Reset default autoplay when switching into animated_slideshow
  useEffect(() => {
    setIsPlaying(displayStyle === 'animated_slideshow');
  }, [displayStyle]);

  // Auto-advance timer when slideshow or 3D auto-orbit or lightbox slideshow is playing
  useEffect(() => {
    if (!isPlaying || photos.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % photos.length);
    }, 4400);
    return () => window.clearInterval(timer);
  }, [isPlaying, photos.length]);

  if (photos.length === 0) {
    return (
      <div className="rounded-2xl border border-[#e7dfe1] bg-white p-10 text-center">
        <Heart className="w-8 h-8 text-[#c81e4a]/40 mx-auto mb-3" />
        <h3 className="font-display text-xl text-[#191416] mb-1">No couple photos yet</h3>
        <p className="text-sm text-[#655a5e] max-w-md mx-auto">
          Upload your favorite couple photographs to preview them across all seven gallery layouts.
        </p>
      </div>
    );
  }

  const goPrev = () => setActiveIndex((prev) => (prev - 1 + photos.length) % photos.length);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % photos.length);

  const openLightboxAt = (index: number) => {
    setActiveIndex(index);
    setLightboxOpen(true);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || photos.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    if (Math.abs(delta) > 45) {
      if (delta < 0) goNext();
      else goPrev();
    }
    touchStartX.current = null;
  };

  // Shared top gallery playback bar for public & preview viewers
  const renderControlsBar = () => (
    <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-6 border-b border-[#e8e0e2]">
      <div className="flex items-center gap-2 text-xs sm:text-sm text-[#675b60]">
        <span className="font-mono-tabular">
          {photos.length} {photos.length === 1 ? 'memory' : 'memories'}
        </span>
        <span aria-hidden="true">·</span>
        <span>Click any frame to expand</span>
      </div>

      <div className="flex items-center gap-2">
        {photos.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous photo"
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#e5dcde] bg-white hover:bg-[#faf5f6] text-[#191416] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isPlaying
                  ? 'bg-[#c81e4a] text-white hover:bg-[#ae173f]'
                  : 'border border-[#e5dcde] bg-white text-[#191416] hover:bg-[#faf5f6]'
              }`}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pause Slideshow' : 'Play Slideshow'}</span>
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next photo"
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#e5dcde] bg-white hover:bg-[#faf5f6] text-[#191416] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#e5dcde] bg-white hover:bg-[#faf5f6] text-xs font-medium text-[#191416] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Expand className="w-3.5 h-3.5" />
          <span>Fullscreen</span>
        </button>
      </div>
    </div>
  );

  // 1. Romantic Photo Gallery
  const renderRomanticGallery = () => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {photos.map((photo, index) => {
        const isFeatured = index === 0 && photos.length >= 3;
        const isHovered = hoveredId === photo.id;
        return (
          <article
            key={photo.id}
            style={{ animationDelay: `${index * 75}ms` }}
            onMouseEnter={() => setHoveredId(photo.id)}
            onMouseLeave={() => setHoveredId(null)}
            onClick={() => openLightboxAt(index)}
            className={`group animate-photo-reveal relative rounded-2xl bg-white border border-[#eadfe2] p-3 transition-all duration-300 cursor-pointer hover:-translate-y-1 animate-soft-glow ${
              isFeatured ? 'md:col-span-2 lg:col-span-2' : ''
            }`}
          >
            <div
              className={`relative rounded-xl overflow-hidden ${
                isFeatured ? 'aspect-[16/10]' : 'aspect-[4/3]'
              }`}
            >
              <SecurePhoto
                src={photo.image_url}
                alt={photo.caption || `Couple memory ${index + 1}`}
                authToken={authToken}
                className="w-full h-full transition-transform duration-500 group-hover:scale-[1.03]"
                fallbackTitle={photo.caption || 'Couple Memory'}
              />
              <FloatingHeartsOverlay active={isHovered} density="subtle" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/55 via-black/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            </div>

            <div className="pt-4 px-1 pb-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs text-[#73666b]">
                <span className="font-mono-tabular">
                  {String(index + 1).padStart(2, '0')}
                </span>
                {photo.memory_date ? (
                  <span>{formatMemoryDate(photo.memory_date)}</span>
                ) : null}
              </div>
              <h3 className="font-display text-lg font-medium text-[#191416] leading-snug">
                {photo.caption || 'Shared Moment'}
              </h3>
              {photo.memory_description ? (
                <p className="text-sm text-[#5c5055] leading-relaxed line-clamp-3">
                  {photo.memory_description}
                </p>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );

  // 2. Animated Couple Slideshow
  const renderAnimatedSlideshow = () => {
    const active = photos[activeIndex] || photos[0];
    return (
      <div className="space-y-5">
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="relative rounded-2xl overflow-hidden bg-[#181214] border border-[#e5dbde] shadow-lg aspect-[4/3] sm:aspect-[16/10] animate-soft-glow"
        >
          <div key={active.id} className="w-full h-full animate-ken-burns">
            <SecurePhoto
              src={active.image_url}
              alt={active.caption || 'Couple slideshow memory'}
              authToken={authToken}
              loading="eager"
              className="w-full h-full"
              fallbackTitle={active.caption || 'Love Story'}
            />
          </div>

          <FloatingHeartsOverlay active={isPlaying} density="rich" />

          {/* Measured contrast scrim */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />

          {/* Story overlay */}
          <div className="absolute inset-x-0 bottom-0 p-5 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl text-white">
              <div className="flex items-center gap-2 text-xs text-white/80">
                <span className="font-mono-tabular">
                  {String(activeIndex + 1).padStart(2, '0')} /{' '}
                  {String(photos.length).padStart(2, '0')}
                </span>
                {active.memory_date ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatMemoryDate(active.memory_date)}</span>
                  </>
                ) : null}
              </div>
              <h3 className="font-display text-2xl sm:text-3xl font-medium text-white">
                {active.caption || 'A Quiet Moment Together'}
              </h3>
              {active.memory_description ? (
                <p className="text-sm sm:text-base text-white/85 leading-relaxed">
                  {active.memory_description}
                </p>
              ) : null}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Previous slide"
                    className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur-sm transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    aria-label={isPlaying ? 'Pause slideshow' : 'Play slideshow'}
                    className="w-10 h-10 rounded-full bg-[#c81e4a] hover:bg-[#b01840] text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Next slide"
                    className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur-sm transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => openLightboxAt(activeIndex)}
                aria-label="Expand slide"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur-sm transition-colors cursor-pointer"
              >
                <Expand className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Filmstrip thumbnails */}
        {photos.length > 1 && (
          <div className="flex items-center gap-3 overflow-x-auto pb-2">
            {photos.map((photo, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`relative w-24 sm:w-28 aspect-[4/3] rounded-xl overflow-hidden shrink-0 transition-all cursor-pointer border-2 ${
                    selected
                      ? 'border-[#c81e4a] scale-[1.03] shadow-md'
                      : 'border-transparent opacity-65 hover:opacity-100'
                  }`}
                >
                  <SecurePhoto
                    src={photo.image_url}
                    alt={photo.caption || `Thumbnail ${idx + 1}`}
                    authToken={authToken}
                    className="w-full h-full"
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // 3. Polaroid Photo Frames
  const renderPolaroidFrames = () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 py-4">
      {photos.map((photo, index) => {
        const tilt = POLAROID_TILTS[index % POLAROID_TILTS.length];
        const isHovered = hoveredId === photo.id;
        return (
          <article
            key={photo.id}
            style={{ animationDelay: `${index * 80}ms` }}
            onMouseEnter={() => setHoveredId(photo.id)}
            onMouseLeave={() => setHoveredId(null)}
            onClick={() => openLightboxAt(index)}
            className={`animate-photo-reveal relative bg-white p-4 pb-6 rounded-sm border border-[#e7dfe1] shadow-[0_14px_30px_-14px_rgba(25,20,22,0.18)] transition-transform duration-300 cursor-pointer ${tilt} hover:rotate-0 hover:-translate-y-2 hover:shadow-[0_22px_38px_-14px_rgba(200,30,74,0.22)]`}
          >
            {/* Tape accent */}
            <div
              aria-hidden="true"
              className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-16 h-5 bg-[#f2e8dc]/90 border border-[#e4d7c7]/70 rotate-1"
            />
            <div className="relative aspect-square overflow-hidden bg-[#f4eff0] border border-[#eee7e9]">
              <SecurePhoto
                src={photo.image_url}
                alt={photo.caption || `Polaroid memory ${index + 1}`}
                authToken={authToken}
                className="w-full h-full"
                fallbackTitle={photo.caption || 'Instant Print'}
              />
              <FloatingHeartsOverlay active={isHovered} density="subtle" />
            </div>

            <div className="pt-4 text-center space-y-1.5">
              <h3 className="font-display italic text-lg text-[#191416]">
                {photo.caption || 'Forever Snapshot'}
              </h3>
              {photo.memory_date ? (
                <p className="font-mono-tabular text-xs text-[#796b70]">
                  {formatMemoryDate(photo.memory_date)}
                </p>
              ) : null}
              {photo.memory_description ? (
                <p className="text-xs text-[#5d5156] leading-relaxed line-clamp-2 pt-1">
                  {photo.memory_description}
                </p>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );

  // 4. Memory Timeline
  const renderMemoryTimeline = () => {
    const sorted = [...photos].sort((a, b) => {
      if (a.memory_date && b.memory_date) {
        return a.memory_date.localeCompare(b.memory_date);
      }
      return a.display_order - b.display_order;
    });

    return (
      <div className="relative max-w-4xl mx-auto py-4">
        {/* Vertical timeline spine */}
        <div
          aria-hidden="true"
          className="hidden md:block absolute left-1/2 top-0 bottom-0 w-px bg-[#e3d7da] -translate-x-1/2"
        />

        <div className="space-y-12">
          {sorted.map((photo, index) => {
            const isEven = index % 2 === 0;
            const originalIndex = photos.findIndex((p) => p.id === photo.id);
            const isHovered = hoveredId === photo.id;

            return (
              <article
                key={photo.id}
                style={{ animationDelay: `${index * 90}ms` }}
                className="animate-photo-reveal relative grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-12 items-center"
              >
                {/* Center milestone marker */}
                <div
                  aria-hidden="true"
                  className="hidden md:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#faf8f6] border border-[#dfc9ce] items-center justify-center z-10"
                >
                  <Heart className="w-4 h-4 text-[#c81e4a] fill-[#c81e4a]/20" />
                </div>

                <div
                  onMouseEnter={() => setHoveredId(photo.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => openLightboxAt(originalIndex >= 0 ? originalIndex : index)}
                  className={`group relative rounded-2xl bg-white p-2.5 border border-[#e7dcdf] cursor-pointer animate-soft-glow transition-transform duration-300 hover:-translate-y-1 ${
                    isEven ? 'md:order-1' : 'md:order-2'
                  }`}
                >
                  <div className="relative aspect-[4/3] rounded-xl overflow-hidden">
                    <SecurePhoto
                      src={photo.image_url}
                      alt={photo.caption || `Timeline memory ${index + 1}`}
                      authToken={authToken}
                      className="w-full h-full transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                    <FloatingHeartsOverlay active={isHovered} density="subtle" />
                  </div>
                </div>

                <div
                  className={`space-y-2.5 ${
                    isEven ? 'md:order-2 md:pl-4' : 'md:order-1 md:pr-4 md:text-right'
                  }`}
                >
                  <div
                    className={`flex items-center gap-2 text-xs text-[#8f324b] ${
                      isEven ? '' : 'md:justify-end'
                    }`}
                  >
                    <span className="font-mono-tabular">
                      Chapter {String(index + 1).padStart(2, '0')}
                    </span>
                    {photo.memory_date ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatMemoryDate(photo.memory_date)}</span>
                      </>
                    ) : null}
                  </div>

                  <h3 className="font-display text-2xl font-medium text-[#191416] leading-snug">
                    {photo.caption || 'Milestone Memory'}
                  </h3>

                  {photo.memory_description ? (
                    <p className="text-sm sm:text-base text-[#5a4e53] leading-relaxed">
                      {photo.memory_description}
                    </p>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => openLightboxAt(originalIndex >= 0 ? originalIndex : index)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#c81e4a] hover:underline pt-1 cursor-pointer"
                  >
                    <span>View full frame</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    );
  };

  // 5. Heart-Shaped Photo Frames
  const renderHeartFrames = () => (
    <div className="py-4">
      {/* Shared SVG heart clip definition */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <clipPath id={heartClipId} clipPathUnits="objectBoundingBox">
            <path d="M0.5,0.94 C0.48,0.92,0.06,0.63,0.06,0.34 C0.06,0.16,0.20,0.05,0.34,0.05 C0.43,0.05,0.48,0.10,0.50,0.16 C0.52,0.10,0.57,0.05,0.66,0.05 C0.80,0.05,0.94,0.16,0.94,0.34 C0.94,0.63,0.52,0.92,0.5,0.94 Z" />
          </clipPath>
        </defs>
      </svg>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-10">
        {photos.map((photo, index) => {
          const isHovered = hoveredId === photo.id;
          return (
            <article
              key={photo.id}
              style={{ animationDelay: `${index * 80}ms` }}
              onMouseEnter={() => setHoveredId(photo.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => openLightboxAt(index)}
              className="animate-photo-reveal group flex flex-col items-center text-center cursor-pointer"
            >
              <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center">
                {/* Soft glowing halo behind heart */}
                <div
                  aria-hidden="true"
                  className="absolute inset-4 rounded-full bg-[#e11d48]/15 blur-2xl group-hover:bg-[#e11d48]/25 transition-colors duration-500"
                />
                <div
                  style={{ clipPath: `url(#${heartClipId})` }}
                  className="relative w-full h-full bg-[#f4e5e9] transition-transform duration-500 group-hover:scale-[1.04]"
                >
                  <SecurePhoto
                    src={photo.image_url}
                    alt={photo.caption || `Heart memory ${index + 1}`}
                    authToken={authToken}
                    className="w-full h-full"
                    fallbackTitle={photo.caption || 'Heart Memory'}
                  />
                </div>
                <FloatingHeartsOverlay active={isHovered} density="rich" />
              </div>

              <div className="mt-3 space-y-1 max-w-xs">
                {photo.memory_date ? (
                  <p className="text-xs text-[#7c6e73]">
                    {formatMemoryDate(photo.memory_date)}
                  </p>
                ) : null}
                <h3 className="font-display text-lg font-medium text-[#191416]">
                  {photo.caption || 'Close to Heart'}
                </h3>
                {photo.memory_description ? (
                  <p className="text-xs sm:text-sm text-[#5d5156] leading-relaxed line-clamp-2">
                    {photo.memory_description}
                  </p>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );

  // 6. 3D Rotating Photo Gallery
  const renderRotating3D = () => {
    const count = photos.length;
    const active = photos[activeIndex] || photos[0];

    return (
      <div className="space-y-8 py-2">
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="relative h-[340px] sm:h-[420px] flex items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-b from-[#faf4f5] to-[#f4eaed] border border-[#e7dbde]"
          style={{ perspective: '1200px' }}
        >
          <FloatingHeartsOverlay active={true} density="subtle" />

          <div className="relative w-full h-full flex items-center justify-center">
            {photos.map((photo, idx) => {
              // Shortest signed offset around the ring
              let offset = idx - activeIndex;
              if (count > 2) {
                if (offset > count / 2) offset -= count;
                if (offset < -count / 2) offset += count;
              }
              const absOffset = Math.abs(offset);
              const isVisible = absOffset <= 2 || count <= 5;
              if (!isVisible) return null;

              const translateX = offset * 175;
              const translateZ = -absOffset * 130;
              const rotateY = offset * -24;
              const scale = Math.max(0.68, 1 - absOffset * 0.14);
              const opacity = Math.max(0.28, 1 - absOffset * 0.32);
              const zIndex = 20 - absOffset;

              return (
                <div
                  key={photo.id}
                  onClick={() => {
                    if (offset === 0) openLightboxAt(idx);
                    else setActiveIndex(idx);
                  }}
                  style={{
                    transform: `translate3d(${translateX}px, 0, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                    opacity,
                    zIndex,
                    transition: 'transform 600ms cubic-bezier(0.16, 1, 0.3, 1), opacity 500ms ease',
                  }}
                  className={`absolute w-[230px] sm:w-[310px] aspect-[4/3] rounded-2xl overflow-hidden bg-white p-2 cursor-pointer border ${
                    offset === 0
                      ? 'border-[#c81e4a]/45 shadow-[0_24px_48px_-14px_rgba(200,30,74,0.28)]'
                      : 'border-[#e5d8dc] shadow-lg'
                  }`}
                >
                  <SecurePhoto
                    src={photo.image_url}
                    alt={photo.caption || `3D gallery frame ${idx + 1}`}
                    authToken={authToken}
                    className="w-full h-full rounded-xl"
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Active memory card + rotation controls */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl bg-white border border-[#e7dce0] p-5 sm:p-6">
          <div className="space-y-1 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-2 text-xs text-[#73666b]">
              <span className="font-mono-tabular">
                {String(activeIndex + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
              </span>
              {active.memory_date ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatMemoryDate(active.memory_date)}</span>
                </>
              ) : null}
            </div>
            <h3 className="font-display text-xl font-medium text-[#191416]">
              {active.caption || 'Rotating Memory'}
            </h3>
            {active.memory_description ? (
              <p className="text-sm text-[#5c5055] max-w-2xl">
                {active.memory_description}
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={goPrev}
              aria-label="Rotate left"
              className="w-10 h-10 rounded-lg border border-[#e5dcde] bg-white hover:bg-[#faf5f6] flex items-center justify-center text-[#191416] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isPlaying
                  ? 'bg-[#c81e4a] text-white'
                  : 'border border-[#e5dcde] bg-white text-[#191416] hover:bg-[#faf5f6]'
              }`}
            >
              <RotateCw className={`w-3.5 h-3.5 ${isPlaying ? 'animate-spin' : ''}`} />
              <span>{isPlaying ? 'Pause Orbit' : 'Auto-Rotate'}</span>
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Rotate right"
              className="w-10 h-10 rounded-lg border border-[#e5dcde] bg-white hover:bg-[#faf5f6] flex items-center justify-center text-[#191416] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  // 7. Beautiful Photo Collage
  const renderPhotoCollage = () => (
    <div className="grid grid-cols-2 md:grid-cols-4 auto-rows-[170px] sm:auto-rows-[210px] gap-4">
      {photos.map((photo, index) => {
        const spanClass =
          index === 0
            ? 'col-span-2 row-span-2'
            : index === 3 && photos.length >= 4
              ? 'col-span-2 row-span-1'
              : 'col-span-1 row-span-1';
        const isHovered = hoveredId === photo.id;

        return (
          <article
            key={photo.id}
            style={{ animationDelay: `${index * 65}ms` }}
            onMouseEnter={() => setHoveredId(photo.id)}
            onMouseLeave={() => setHoveredId(null)}
            onClick={() => openLightboxAt(index)}
            className={`group animate-photo-reveal relative rounded-2xl overflow-hidden border border-[#e6dbde] bg-white cursor-pointer animate-soft-glow ${spanClass}`}
          >
            <SecurePhoto
              src={photo.image_url}
              alt={photo.caption || `Collage photo ${index + 1}`}
              authToken={authToken}
              className="w-full h-full transition-transform duration-500 group-hover:scale-[1.04]"
            />
            <FloatingHeartsOverlay active={isHovered} density="subtle" />

            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-4 text-white">
              {photo.memory_date ? (
                <span className="text-[11px] text-white/80">
                  {formatMemoryDate(photo.memory_date)}
                </span>
              ) : null}
              <h3 className="font-display text-base sm:text-lg font-medium leading-tight">
                {photo.caption || 'Memory Frame'}
              </h3>
            </div>
          </article>
        );
      })}
    </div>
  );

  return (
    <section aria-label="Couple Photo Gallery" className="w-full">
      {renderControlsBar()}

      {displayStyle === 'romantic_gallery' && renderRomanticGallery()}
      {displayStyle === 'animated_slideshow' && renderAnimatedSlideshow()}
      {displayStyle === 'polaroid_frames' && renderPolaroidFrames()}
      {displayStyle === 'memory_timeline' && renderMemoryTimeline()}
      {displayStyle === 'heart_frames' && renderHeartFrames()}
      {displayStyle === 'rotating_3d' && renderRotating3D()}
      {displayStyle === 'photo_collage' && renderPhotoCollage()}

      {lightboxOpen && (
        <PhotoLightbox
          photos={photos}
          currentIndex={activeIndex}
          authToken={authToken}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onSelectIndex={setActiveIndex}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </section>
  );
}
