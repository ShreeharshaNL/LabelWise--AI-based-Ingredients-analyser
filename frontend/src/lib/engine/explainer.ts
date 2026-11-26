import type { DeterministicReport, GemmaMessage } from '../../types/health';

export function explainReportLocally(report: DeterministicReport): string {
  const score = report.health_score.score;
  const label = report.health_score.label;
  const proc = report.processing_level.label;
  const concerns = report.ingredients_of_concern;
  const positives = report.positive_ingredients;
  const allergens = report.allergens;

  let summary = `This product receives a health score of ${score}/100 (${label}) and is classified as ${proc}. `;

  if (concerns.length > 0) {
    const topConcerns = concerns.slice(0, 3).map((c) => c.name).join(', ');
    summary += `Key areas of concern include ${topConcerns}${concerns.length > 3 ? ` and ${concerns.length - 3} other ingredients` : ''}. `;
  } else {
    summary += `It contains zero high-risk additives or controversial ingredients. `;
  }

  if (positives.length > 0) {
    const topPositives = positives.slice(0, 2).map((p) => p.name).join(' and ');
    summary += `On the positive side, it features wholesome elements such as ${topPositives}. `;
  }

  if (allergens.length > 0) {
    const allNames = allergens.map((a) => a.name).join(', ');
    summary += `Notice for sensitive individuals: contains declared allergens (${allNames}). `;
  }

  if (score >= 70) {
    summary += `Overall, this is a relatively clean and nutritious choice.`;
  } else if (score >= 45) {
    summary += `Moderation is suggested, especially if consumed as a regular dietary staple.`;
  } else {
    summary += `Consider exploring cleaner whole-food swaps where possible.`;
  }

  return summary;
}

export function chatLocally(
  report: DeterministicReport,
  _messages: GemmaMessage[],
  newMessage: string
): string {
  const q = newMessage.toLowerCase();
  const score = report.health_score.score;
  const label = report.health_score.label;
  const proc = report.processing_level.label;
  const concerns = report.ingredients_of_concern;
  const positives = report.positive_ingredients;
  const allergens = report.allergens;
  const alts = report.recommended_alternatives || [];

  if (q.includes('score') || q.includes('rate') || q.includes('rating') || q.includes('health')) {
    return `The product has a health rating of ${score}/100, which is considered "${label}". It is classified as ${proc}.`;
  }

  if (q.includes('allergen') || q.includes('allergy') || q.includes('gluten') || q.includes('dairy') || q.includes('milk') || q.includes('nut')) {
    if (allergens.length === 0) {
      return `No major standard allergens were detected in the verified ingredient list.`;
    }
    const details = allergens.map((a) => `${a.name} (from ${a.triggered_by.join(', ')})`).join('; ');
    return `Allergens identified: ${details}.`;
  }

  if (q.includes('palm') || q.includes('oil') || q.includes('fat')) {
    const oilConcern = concerns.find((c) => c.name.toLowerCase().includes('oil') || c.name.toLowerCase().includes('fat'));
    if (oilConcern) {
      return `Yes, the product contains ${oilConcern.name}, which was flagged: ${oilConcern.concern}.`;
    }
    return `No high-risk hydrogenated fats or palm oil were identified in the flagged concerns.`;
  }

  if (q.includes('sugar') || q.includes('sweet') || q.includes('diabetic') || q.includes('diabetes')) {
    const sugarConcern = concerns.find((c) => c.name.toLowerCase().includes('sugar') || c.name.toLowerCase().includes('syrup') || c.name.toLowerCase().includes('sweetener'));
    if (sugarConcern) {
      return `The product contains ${sugarConcern.name} (${sugarConcern.concern}). Individuals monitoring blood glucose should exercise caution.`;
    }
    return `No excessive refined sugars or high-risk artificial sweeteners were highlighted in the concerns.`;
  }

  if (q.includes('child') || q.includes('kid') || q.includes('safe') || q.includes('baby')) {
    const highRisk = concerns.filter((c) => c.severity === 'high');
    if (highRisk.length > 0) {
      return `Caution is advised for children due to ${highRisk.map((c) => c.name).join(', ')}, which may carry specific sensitivity warnings.`;
    }
    if (score < 50) {
      return `Due to its ${proc.toLowerCase()} profile and score of ${score}/100, frequent consumption by children is not recommended.`;
    }
    return `This product does not contain high-risk additives flagged as unsuitable for children.`;
  }

  if (q.includes('alternative') || q.includes('swap') || q.includes('better') || q.includes('replace') || q.includes('healthier')) {
    if (alts.length > 0) {
      const top = alts[0];
      return `Recommended swap: ${top.name} (${top.category}) — ${top.reason} (Est. score: ${top.estimated_score}/100).`;
    }
    return `Look for whole-food alternatives with minimal processing and no synthetic additives.`;
  }

  if (q.includes('concern') || q.includes('bad') || q.includes('unhealthy') || q.includes('risk') || q.includes('danger')) {
    if (concerns.length === 0) {
      return `There are no critical ingredients of concern flagged in this analysis!`;
    }
    const top = concerns.slice(0, 3).map((c) => `${c.name} (${c.concern})`).join('; ');
    return `Primary concerns: ${top}.`;
  }

  if (q.includes('positive') || q.includes('good') || q.includes('benefit') || q.includes('nutrient')) {
    if (positives.length === 0) {
      return `The product does not contain significant whole foods or nutrient-dense ingredients.`;
    }
    const top = positives.slice(0, 3).map((p) => `${p.name} (${p.benefit})`).join('; ');
    return `Beneficial ingredients: ${top}.`;
  }

  // General fallback
  return `Based on the verified label, this product scores ${score}/100 (${proc}). It has ${concerns.length} flagged concern(s) and ${positives.length} beneficial ingredient(s).`;
}
