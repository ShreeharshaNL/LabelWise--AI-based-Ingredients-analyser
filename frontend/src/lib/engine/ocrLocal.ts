import { createWorker } from 'tesseract.js';
import type { OcrBlock, OcrResult } from '../../types/ocr';

export async function runClientOcr(
  file: File,
  onProgress?: (progress: number, status: string) => void
): Promise<OcrResult> {
  if (onProgress) onProgress(0.2, 'Initializing OCR engine...');

  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && onProgress) {
        const p = 0.2 + (m.progress || 0) * 0.7;
        onProgress(Math.min(0.92, p), 'Reading label text...');
      }
    },
  });

  try {
    if (onProgress) onProgress(0.5, 'Extracting ingredient text...');
    const result = await worker.recognize(file);
    const rawText = result.data.text ? result.data.text.trim() : '';

    // Clean text: strip extraneous lines and noise
    const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean);
    const cleanedText = lines.join(' ');

    const rawLines = (result.data as any).lines || [];
    const blocks: OcrBlock[] = rawLines.length > 0
      ? rawLines.map((line: any) => ({
          text: line.text || '',
          confidence: (line.confidence ?? 80) / 100,
          bounding_box: line.bbox
            ? {
                x: line.bbox.x0,
                y: line.bbox.y0,
                width: line.bbox.x1 - line.bbox.x0,
                height: line.bbox.y1 - line.bbox.y0,
              }
            : null,
        }))
      : lines.map((l) => ({
          text: l,
          confidence: 0.85,
          bounding_box: null,
        }));

    const conf = Math.max(0.6, (result.data.confidence ?? 85) / 100);

    return {
      text: cleanedText || rawText || 'No text detected. Please enter ingredients manually.',
      blocks,
      metadata: {
        provider: 'tesseract_browser',
        confidence: conf,
      },
    };
  } finally {
    await worker.terminate().catch(() => {});
  }
}
