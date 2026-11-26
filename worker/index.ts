import { analyzeIngredientsLocally } from './engine/analyzer';
import { explainReportLocally, chatLocally } from './engine/explainer';
import type { GemmaMessage } from './types/health';

interface Env {
  ASSETS?: {
    fetch: (request: Request | string) => Promise<Response>;
  };
  AI?: any;
  GOOGLE_VISION_API_KEY?: string;
  ENVIRONMENT?: string;
}

function corsHeaders(origin: string = '*'): HeadersInit {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '*';

    // 1. Handle CORS Preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(origin),
      });
    }

    // 2. Health Endpoint
    if ((url.pathname === '/health' || url.pathname === '/api/health') && request.method === 'GET') {
      return new Response(
        JSON.stringify({
          status: 'ok',
          service: 'LabelWise Cloudflare Worker API',
          timestamp: new Date().toISOString(),
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders(origin),
          },
        }
      );
    }

    // 3. Analyze Endpoint
    if (
      (url.pathname === '/api/v1/analyze' || url.pathname === '/analyze') &&
      request.method === 'POST'
    ) {
      try {
        const body = (await request.json()) as { ingredient_text?: string };
        const ingredientText = (body?.ingredient_text || '').trim();

        if (!ingredientText) {
          return new Response(
            JSON.stringify({
              error: {
                code: 'VALIDATION_ERROR',
                message: 'Field "ingredient_text" must not be empty.',
              },
            }),
            {
              status: 422,
              headers: {
                'Content-Type': 'application/json',
                ...corsHeaders(origin),
              },
            }
          );
        }

        const report = analyzeIngredientsLocally(ingredientText);
        const aiSummary = explainReportLocally(report);

        return new Response(
          JSON.stringify({
            report,
            ai_summary: aiSummary,
          }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          }
        );
      } catch (err) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'ANALYSIS_ERROR',
              message: err instanceof Error ? err.message : 'Analysis failed.',
            },
          }),
          {
            status: 500,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          }
        );
      }
    }

    // 4. Gemma Explain Endpoint
    if (
      (url.pathname === '/api/v1/gemma/explain' || url.pathname === '/gemma/explain') &&
      request.method === 'POST'
    ) {
      try {
        const body = (await request.json()) as { ingredient_text?: string };
        const ingredientText = (body?.ingredient_text || '').trim();

        if (!ingredientText) {
          return new Response(
            JSON.stringify({ error: 'ingredient_text is required' }),
            {
              status: 422,
              headers: {
                'Content-Type': 'application/json',
                ...corsHeaders(origin),
              },
            }
          );
        }

        const report = analyzeIngredientsLocally(ingredientText);
        const summary = explainReportLocally(report);

        return new Response(
          JSON.stringify({ summary }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          }
        );
      } catch (err) {
        return new Response(
          JSON.stringify({ error: err instanceof Error ? err.message : 'Explain failed' }),
          {
            status: 500,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          }
        );
      }
    }

    // 5. Gemma Chat Endpoint
    if (
      (url.pathname === '/api/v1/gemma/chat' || url.pathname === '/gemma/chat') &&
      request.method === 'POST'
    ) {
      try {
        const body = (await request.json()) as {
          ingredient_text?: string;
          messages?: GemmaMessage[];
          new_message?: string;
        };

        const ingredientText = (body?.ingredient_text || '').trim();
        const newMessage = (body?.new_message || '').trim();
        const messages = body?.messages || [];

        if (!ingredientText || !newMessage) {
          return new Response(
            JSON.stringify({ error: 'ingredient_text and new_message are required' }),
            {
              status: 422,
              headers: {
                'Content-Type': 'application/json',
                ...corsHeaders(origin),
              },
            }
          );
        }

        const report = analyzeIngredientsLocally(ingredientText);
        const reply = chatLocally(report, messages, newMessage);

        return new Response(
          JSON.stringify({ reply }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          }
        );
      } catch (err) {
        return new Response(
          JSON.stringify({ error: err instanceof Error ? err.message : 'Chat failed' }),
          {
            status: 500,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          }
        );
      }
    }

    // 6. OCR Endpoint
    if ((url.pathname === '/api/v1/ocr' || url.pathname === '/ocr') && request.method === 'POST') {
      try {
        const contentType = request.headers.get('content-type') || '';

        if (!contentType.includes('multipart/form-data')) {
          return new Response(
            JSON.stringify({
              error: { code: 'INVALID_IMAGE', message: 'Expected multipart/form-data' },
            }),
            {
              status: 400,
              headers: {
                'Content-Type': 'application/json',
                ...corsHeaders(origin),
              },
            }
          );
        }

        const formData = await request.formData();
        const file = formData.get('image');

        if (!file || typeof file === 'string') {
          return new Response(
            JSON.stringify({ error: { code: 'NO_IMAGE', message: 'No image file uploaded' } }),
            {
              status: 400,
              headers: {
                'Content-Type': 'application/json',
                ...corsHeaders(origin),
              },
            }
          );
        }

        const imageFile = file as File;
        const buffer = await imageFile.arrayBuffer();

        // Check Google Vision API
        if (env?.GOOGLE_VISION_API_KEY) {
          try {
            const base64 = btoa(
              new Uint8Array(buffer).reduce((data, byte) => data + String.fromCharCode(byte), '')
            );
            const visionRes = await fetch(
              `https://vision.googleapis.com/v1/images:annotate?key=${env.GOOGLE_VISION_API_KEY}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  requests: [
                    {
                      image: { content: base64 },
                      features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
                    },
                  ],
                }),
              }
            );

            if (visionRes.ok) {
              const visionData: any = await visionRes.json();
              const text = visionData?.responses?.[0]?.fullTextAnnotation?.text;
              if (text) {
                return new Response(
                  JSON.stringify({
                    text: text.trim(),
                    blocks: [{ text: text.trim(), confidence: 0.95, bounding_box: null }],
                    metadata: { provider: 'google_vision_cloud', confidence: 0.95 },
                  }),
                  {
                    status: 200,
                    headers: {
                      'Content-Type': 'application/json',
                      ...corsHeaders(origin),
                    },
                  }
                );
              }
            }
          } catch {
            // fall through
          }
        }

        // Check Cloudflare Workers AI
        if (env?.AI) {
          try {
            const aiResponse = await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', {
              image: [...new Uint8Array(buffer)],
              prompt:
                'Transcribe all visible text from this ingredients label exactly as written. Return ONLY the extracted text.',
              max_tokens: 512,
            });

            if (aiResponse && aiResponse.description) {
              const extracted = aiResponse.description.trim();
              return new Response(
                JSON.stringify({
                  text: extracted,
                  blocks: [{ text: extracted, confidence: 0.9, bounding_box: null }],
                  metadata: { provider: 'cloudflare_workers_ai', confidence: 0.9 },
                }),
                {
                  status: 200,
                  headers: {
                    'Content-Type': 'application/json',
                    ...corsHeaders(origin),
                  },
                }
              );
            }
          } catch {
            // fall through
          }
        }

        // Fallback to client-side OCR
        return new Response(
          JSON.stringify({
            error: {
              code: 'OCR_CLIENT_FALLBACK',
              message: 'Client-side OCR is enabled for zero-latency processing.',
            },
          }),
          {
            status: 503,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          }
        );
      } catch (err) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'OCR_ERROR',
              message: err instanceof Error ? err.message : 'OCR processing failed.',
            },
          }),
          {
            status: 500,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          }
        );
      }
    }

    // 7. Serve Static Frontend Assets (Cloudflare Workers Assets)
    if (env?.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      if (assetResponse.status === 404 && request.method === 'GET') {
        // SPA Fallback: serve index.html for unknown routes
        const rootUrl = new URL('/', request.url);
        return env.ASSETS.fetch(new Request(rootUrl.toString(), request));
      }
      return assetResponse;
    }

    return new Response('Not Found', { status: 404 });
  },
};
