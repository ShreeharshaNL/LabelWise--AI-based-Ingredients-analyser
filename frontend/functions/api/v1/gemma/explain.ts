import { analyzeIngredientsLocally } from '../../../engine/analyzer';
import { explainReportLocally } from '../../../engine/explainer';

export const onRequestPost: PagesFunction = async (context) => {
  try {
    const body = (await context.request.json()) as { ingredient_text?: string };
    const ingredientText = (body?.ingredient_text || '').trim();

    if (!ingredientText) {
      return new Response(
        JSON.stringify({ error: 'ingredient_text is required' }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const report = analyzeIngredientsLocally(ingredientText);
    const summary = explainReportLocally(report);

    return new Response(
      JSON.stringify({ summary }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Explain failed' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
