interface Env {
  AI?: any;
  GOOGLE_VISION_API_KEY?: string;
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const { request, env } = context;
    const contentType = request.headers.get('content-type') || '';

    if (!contentType.includes('multipart/form-data')) {
      return new Response(
        JSON.stringify({ error: { code: 'INVALID_IMAGE', message: 'Expected multipart/form-data' } }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const formData = await request.formData();
    const file = formData.get('image');

    if (!file || typeof file === 'string') {
      return new Response(
        JSON.stringify({ error: { code: 'NO_IMAGE', message: 'No image file uploaded' } }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const imageFile = file as File;
    const buffer = await imageFile.arrayBuffer();

    // 1. If Google Vision API key configured in Cloudflare environment
    if (env.GOOGLE_VISION_API_KEY) {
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
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
        }
      } catch {
        // Fallback
      }
    }

    // 2. If Cloudflare Workers AI is bound
    if (env.AI) {
      try {
        const aiResponse = await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', {
          image: [...new Uint8Array(buffer)],
          prompt: 'Transcribe all visible text from this ingredients label exactly as written. Return ONLY the extracted text.',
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
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
      } catch {
        // Fallback
      }
    }

    // 3. Signal to client that client-side OCR should be used
    return new Response(
      JSON.stringify({
        error: {
          code: 'OCR_CLIENT_FALLBACK',
          message: 'Client-side OCR is enabled for zero-latency processing.',
        },
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: {
          code: 'OCR_ERROR',
          message: err instanceof Error ? err.message : 'OCR processing failed.',
        },
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
