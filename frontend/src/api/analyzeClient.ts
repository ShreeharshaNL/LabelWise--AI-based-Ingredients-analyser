import type {
  DeterministicReport,
  GemmaMessage,
} from '../types/health';
import { getApiBaseUrl } from './ocrClient';
import { analyzeIngredientsLocally } from '../lib/engine/analyzer';
import { explainReportLocally, chatLocally } from '../lib/engine/explainer';

async function fetchWithFallback(path: string, options: RequestInit): Promise<Response> {
  const primaryBase = getApiBaseUrl();
  const urlsToTry: string[] = [];
  if (primaryBase) urlsToTry.push(`${primaryBase}${path}`);
  urlsToTry.push(path);

  let lastError: unknown = null;
  for (const url of Array.from(new Set(urlsToTry))) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeoutId);
      if (res.ok) {
        return res;
      }
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error(`Server request to ${path} could not be completed.`);
}

export async function analyzeIngredients(
  ingredientText: string
): Promise<{ report: DeterministicReport }> {
  try {
    const response = await fetchWithFallback('/api/v1/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ingredient_text: ingredientText }),
    });

    if (response.ok) {
      const data = await response.json();
      if (data && data.report) {
        return data;
      }
    }
  } catch {
    // Graceful fallback to client-side rule engine
  }

  // Client-side deterministic execution guarantees instantaneous response & 100% uptime
  const localReport = analyzeIngredientsLocally(ingredientText);
  return { report: localReport };
}

export async function explainReport(ingredientText: string): Promise<string> {
  try {
    const response = await fetchWithFallback('/api/v1/gemma/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ingredient_text: ingredientText }),
    });

    if (response.ok) {
      const data = await response.json();
      if (data && data.summary) return data.summary;
    }
  } catch {
    // Fallback
  }

  const report = analyzeIngredientsLocally(ingredientText);
  return explainReportLocally(report);
}

export async function chatWithGemma(
  ingredientText: string,
  messages: GemmaMessage[],
  newMessage: string
): Promise<string> {
  try {
    const response = await fetchWithFallback('/api/v1/gemma/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ingredient_text: ingredientText,
        messages,
        new_message: newMessage,
      }),
    });

    if (response.ok) {
      const data = await response.json();
      if (data && data.reply) return data.reply;
    }
  } catch {
    // Fallback
  }

  const report = analyzeIngredientsLocally(ingredientText);
  return chatLocally(report, messages, newMessage);
}
