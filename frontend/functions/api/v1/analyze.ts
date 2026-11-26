import { analyzeIngredientsLocally } from '../../engine/analyzer';
import { explainReportLocally } from '../../engine/explainer';

export const onRequestPost: PagesFunction = async (context) => {
  try {
    const body = (await context.request.json()) as { ingredient_text?: string };
    const ingredientText = (body?.ingredient_text || '').trim();

    if (!ingredientText) {
      return new Response(
        JSON.stringify({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Field "ingredient_text" must not be empty.',
          },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const report = analyzeIngredientsLocally(ingredientText);
    const aiSummary = explainReportLocally(report);

    return new Response(
      JSON.stringify({
        report,
        ai_summary: aiSummary,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: {
          code: 'ANALYSIS_ERROR',
          message: err instanceof Error ? err.message : 'Analysis failed.',
        },
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
