import { analyzeIngredientsLocally } from '../../../engine/analyzer';
import { chatLocally } from '../../../engine/explainer';
import type { GemmaMessage } from '../../../types/health';

export const onRequestPost: PagesFunction = async (context) => {
  try {
    const body = (await context.request.json()) as {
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
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const report = analyzeIngredientsLocally(ingredientText);
    const reply = chatLocally(report, messages, newMessage);

    return new Response(
      JSON.stringify({ reply }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Chat failed' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
