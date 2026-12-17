import { useEffect, useState } from 'react';
import { Heart } from 'lucide-react';

interface SecurePhotoProps {
  src: string;
  alt: string;
  authToken?: string | null;
  className?: string;
  loading?: 'lazy' | 'eager';
  fallbackTitle?: string;
}

export function SecurePhoto({
  src,
  alt,
  authToken,
  className = '',
  loading = 'lazy',
  fallbackTitle,
}: SecurePhotoProps) {
  const requiresAuthFetch = src.startsWith('/api/surprises/');
  const [resolvedUrl, setResolvedUrl] = useState<string>(() =>
    requiresAuthFetch ? '' : src
  );
  const [hasError, setHasError] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setHasError(false);
    setLoaded(false);

    if (!requiresAuthFetch) {
      setResolvedUrl(src);
      return;
    }

    if (!authToken) {
      setHasError(true);
      return;
    }

    let active = true;
    let objectUrl: string | null = null;

    fetch(src, {
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    })
      .then((res) => {
        if (!res.ok) {
          throw new Error('Failed to load private photo');
        }
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setResolvedUrl(objectUrl);
      })
      .catch(() => {
        if (active) {
          setHasError(true);
        }
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src, authToken, requiresAuthFetch]);

  if (hasError || (!resolvedUrl && !requiresAuthFetch)) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#f8eff1] via-[#f4e5e8] to-[#ebd4da] text-[#8f384e] p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Heart className="w-6 h-6 mb-2 opacity-60" />
        {fallbackTitle ? (
          <span className="font-display text-sm font-medium line-clamp-2 max-w-[16rem]">
            {fallbackTitle}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#f4eff0] ${className}`}>
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-[#f7f2f3] to-[#efe6e8]"
        />
      )}
      {resolvedUrl ? (
        <img
          src={resolvedUrl}
          alt={alt}
          loading={loading}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setHasError(true)}
          className={`w-full h-full object-cover transition-opacity duration-500 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ) : null}
    </div>
  );
}
