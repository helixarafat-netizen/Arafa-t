const ALLOWED_CLIENT_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const MAX_CLIENT_BYTES = 8 * 1024 * 1024;
const MAX_DIMENSION = 2048;

export function validateClientImageFile(file: File): string | null {
  const type = file.type.toLowerCase();
  if (!ALLOWED_CLIENT_TYPES.has(type)) {
    return `"${file.name}" is not a supported image format. Use JPG, JPEG, PNG, or WEBP.`;
  }
  if (file.size > 25 * 1024 * 1024) {
    return `"${file.name}" exceeds the 25 MB browser intake limit.`;
  }
  return null;
}

export async function optimizeImageForUpload(file: File): Promise<File> {
  // Keep smaller optimal images untouched for lossless preservation
  if (file.size <= 1.6 * 1024 * 1024) {
    return file;
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
          const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const targetMime =
          file.type === 'image/webp'
            ? 'image/webp'
            : file.type === 'image/png' && file.size <= MAX_CLIENT_BYTES
              ? 'image/png'
              : 'image/jpeg';

        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob || blob.size >= file.size) {
              if (file.size <= MAX_CLIENT_BYTES) {
                resolve(file);
              } else if (blob && blob.size <= MAX_CLIENT_BYTES) {
                const ext = targetMime === 'image/webp' ? 'webp' : 'jpg';
                resolve(new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.${ext}`, { type: targetMime }));
              } else {
                reject(new Error(`"${file.name}" could not be compressed under 8 MB.`));
              }
              return;
            }

            const ext =
              targetMime === 'image/webp'
                ? 'webp'
                : targetMime === 'image/png'
                  ? 'png'
                  : 'jpg';
            const cleanBase = file.name.replace(/\.[^.]+$/, '') || 'memory';
            resolve(new File([blob], `${cleanBase}.${ext}`, { type: targetMime }));
          },
          targetMime,
          0.9
        );
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Could not read "${file.name}".`));
    };
    img.src = objectUrl;
  });
}

export function formatMemoryDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}
