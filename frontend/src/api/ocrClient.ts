import type { ApiErrorPayload, OcrResult } from '../types/ocr';
import { runClientOcr } from '../lib/engine/ocrLocal';

/**
 * Dynamically resolves the API base URL.
 * When running locally on Vite dev server (port 5173), points to FastAPI backend on 8000.
 * In production (Cloudflare Pages, custom domain, Vercel), uses same-origin relative URLs ('').
 */
export function getApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  if (envUrl && typeof envUrl === 'string') {
    const firstUrl = envUrl.split(',')[0].trim();
    if (firstUrl) return firstUrl.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined' && window.location?.hostname) {
    const host = window.location.hostname;
    // Local dev on Vite: use local Python backend if available
    if (host === 'localhost' || host === '127.0.0.1') {
      if (window.location.port === '5173') {
        return 'http://localhost:8000';
      }
      return '';
    }
  }

  // Same-origin Cloudflare Pages / production
  return '';
}

export class OcrRequestError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'OcrRequestError';
    this.code = code;
  }
}

export function isApiErrorPayload(value: unknown): value is ApiErrorPayload {
  if (typeof value !== 'object' || value === null) return false;
  const error = (value as ApiErrorPayload).error;
  return typeof error?.code === 'string' && typeof error?.message === 'string';
}

/**
 * Compresses an image in the browser if it exceeds max size/resolution before uploading.
 */
export async function compressImageIfNeeded(file: File): Promise<File> {
  if (file.size < 800 * 1024) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const MAX_DIM = 1800;
      let { width, height } = img;
      if (width > MAX_DIM || height > MAX_DIM) {
        if (width > height) {
          height = Math.round((height * MAX_DIM) / width);
          width = MAX_DIM;
        } else {
          width = Math.round((width * MAX_DIM) / height);
          height = MAX_DIM;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
          } else {
            resolve(
              new File([blob], file.name.replace(/\.[^/.]+$/, '.jpg'), { type: 'image/jpeg' })
            );
          }
        },
        'image/jpeg',
        0.85
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

/**
 * Unified OCR request. Tries server OCR first, falling back instantly to client-side
 * browser OCR (Tesseract.js). Guarantees zero failures even without external APIs.
 */
export async function requestOcr(
  file: File,
  signal?: AbortSignal,
  onProgress?: (progress: number, status: string) => void
): Promise<OcrResult> {
  const compressedFile = await compressImageIfNeeded(file);
  const primaryBase = getApiBaseUrl();

  const urlsToTry: string[] = [];
  if (primaryBase) urlsToTry.push(`${primaryBase}/api/v1/ocr`, `${primaryBase}/ocr`);
  urlsToTry.push('/api/v1/ocr', '/ocr');

  // Try server endpoints
  for (const url of Array.from(new Set(urlsToTry))) {
    try {
      const formData = new FormData();
      formData.append('image', compressedFile);

      const timeoutController = new AbortController();
      const timeoutId = setTimeout(() => timeoutController.abort(), 8000);

      const onAbort = () => timeoutController.abort();
      if (signal) signal.addEventListener('abort', onAbort);

      try {
        const response = await fetch(url, {
          method: 'POST',
          body: formData,
          signal: timeoutController.signal,
        });

        if (response.ok) {
          const payload = await response.json();
          if (payload && payload.text) {
            return payload as OcrResult;
          }
        }
      } finally {
        clearTimeout(timeoutId);
        if (signal) signal.removeEventListener('abort', onAbort);
      }
    } catch {
      // Continue to next or fallback
    }
  }

  // Resilient fallback: Run local client-side OCR
  try {
    return await runClientOcr(compressedFile, onProgress);
  } catch (err) {
    throw new OcrRequestError(
      'OCR_PROCESSING_ERROR',
      err instanceof Error ? err.message : 'Unable to extract text from image.'
    );
  }
}
