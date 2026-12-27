import imageCompression from 'browser-image-compression';

export const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024; // 15MB pre-compression limit
export const MAX_FALLBACK_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB fallback limit

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
] as const;

export type UploadableImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export interface CompressedImageResult {
  file: File;
  mimeType: UploadableImageMime;
  contentType: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  wasCompressed: boolean;
  wasFallback: boolean;
}

function getNormalizedExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot === -1) return '';
  return fileName.slice(dot).toLowerCase();
}

export function renameWithExtension(fileName: string, extension: string): string {
  const cleanExt = extension.startsWith('.') ? extension : `.${extension}`;
  const dot = fileName.lastIndexOf('.');
  const base = (dot > 0 ? fileName.slice(0, dot) : fileName)
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'image';
  return `${base}${cleanExt}`;
}

export function isAllowedImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (ALLOWED_IMAGE_MIME_TYPES.includes(mime as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return true;
  }
  // Some mobile browsers report HEIC as image/heif or an empty MIME type
  if (mime === 'image/heif') return true;
  const ext = getNormalizedExtension(file.name);
  if (!mime && ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'].includes(ext)) {
    return true;
  }
  return false;
}

function resolveUploadMimeType(file: File): UploadableImageMime | null {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/webp') return 'image/webp';
  if (mime === 'image/png') return 'image/png';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'image/jpeg';
  const ext = getNormalizedExtension(file.name);
  if (ext === '.webp') return 'image/webp';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  return null;
}

/**
 * Validates and compresses an image on the client side into a lightweight WebP file
 * (<= 200KB, max 1200px) using a Web Worker so mobile screens stay responsive.
 *
 * Usage with Supabase Storage:
 *   const { file, contentType } = await compressImage(rawFile);
 *   await supabase.storage.from('product-images').upload(file.name, file, { contentType });
 */
export async function compressImage(rawFile: File): Promise<CompressedImageResult> {
  if (!isAllowedImageFile(rawFile)) {
    throw new Error('Please select a valid JPG, PNG, WebP, or HEIC image.');
  }

  if (rawFile.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error('Image must be smaller than 15MB before optimization.');
  }

  try {
    const compressedBlob = await imageCompression(rawFile, {
      maxSizeMB: 0.2,
      maxWidthOrHeight: 1200,
      fileType: 'image/webp',
      useWebWorker: true,
    });

    const webpFileName = renameWithExtension(rawFile.name, '.webp');
    const webpFile = new File([compressedBlob], webpFileName, {
      type: 'image/webp',
      lastModified: Date.now(),
    });

    return {
      file: webpFile,
      mimeType: 'image/webp',
      contentType: 'image/webp',
      originalSizeBytes: rawFile.size,
      compressedSizeBytes: webpFile.size,
      wasCompressed: true,
      wasFallback: false,
    };
  } catch (err) {
    console.warn('Client-side image compression failed, evaluating fallback:', err);

    const fallbackMime = resolveUploadMimeType(rawFile);
    if (fallbackMime && rawFile.size < MAX_FALLBACK_IMAGE_BYTES) {
      return {
        file: rawFile,
        mimeType: fallbackMime,
        contentType: fallbackMime,
        originalSizeBytes: rawFile.size,
        compressedSizeBytes: rawFile.size,
        wasCompressed: false,
        wasFallback: true,
      };
    }

    throw new Error(
      'Could not optimize this image in your browser. Please try a JPG, PNG, or WebP photo under 2MB.',
    );
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

export function formatFileSizeKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}
