import type {
  DeterministicReport,
  HealthScore,
  ProcessingLevel,
  PositiveIngredient,
  ConcernItem,
  AllergenInfo,
  HealthConsideration,
  RecommendedAlternative,
  UnresolvedFallbackItem,
} from '../../types/health';

import healthRulesData from '../../data/health_rules.json';
import foodAdditivesData from '../../data/food_additives.json';
import commonIngredientsData from '../../data/common_ingredients.json';

interface AdditiveRecord {
  id: string;
  name: string;
  aliases: string[];
  ins_number?: string;
  e_number?: string;
  category: string;
  risk_level: 'low' | 'moderate' | 'high';
  concerns: string[];
  common_in: string[];
  allergen_flags: string[];
}

interface CanonicalIngredientRecord {
  id: string;
  canonical_name: string;
  aliases: string[];
  category?: string;
}

const additives: AdditiveRecord[] = foodAdditivesData as AdditiveRecord[];
const canonicalIngredients: CanonicalIngredientRecord[] = commonIngredientsData as CanonicalIngredientRecord[];

// Fast additive lookup index
const additiveNameIndex = new Map<string, AdditiveRecord>();
const additiveCodeIndex = new Map<string, AdditiveRecord>();

for (const a of additives) {
  additiveNameIndex.set(a.name.toLowerCase(), a);
  for (const alias of a.aliases) {
    additiveNameIndex.set(alias.toLowerCase(), a);
  }
  if (a.ins_number) {
    const rawNum = a.ins_number.replace(/\D/g, '');
    if (rawNum) {
      additiveCodeIndex.set(rawNum, a);
      additiveCodeIndex.set(`ins ${rawNum}`, a);
      additiveCodeIndex.set(`e${rawNum}`, a);
    }
  }
}

// Fast canonical ingredient lookup index
const canonicalIndex = new Map<string, CanonicalIngredientRecord>();
for (const ci of canonicalIngredients) {
  canonicalIndex.set(ci.canonical_name.toLowerCase(), ci);
  for (const al of ci.aliases) {
    canonicalIndex.set(al.toLowerCase(), ci);
  }
}

// Header stripping pattern
const HEADER_REGEX = /^[a-z]*ngredients?\s*[:\-–—]\s*/i;

export interface ParsedItem {
  raw_text: string;
  parent?: string;
}

export function parseIngredientList(text: string): ParsedItem[] {
  let cleaned = text.trim();
  const headerMatch = cleaned.match(HEADER_REGEX);
  if (headerMatch) {
    cleaned = cleaned.slice(headerMatch[0].length);
  }

  const items: ParsedItem[] = [];
  const topChunks = splitTopLevel(cleaned);

  for (const chunk of topChunks) {
    const { head, groups } = splitHeadAndGroups(chunk);
    if (head) {
      items.push({ raw_text: head });
    }
    for (const group of groups) {
      // Split sub-items by comma, semicolon, & or and
      const subItems = group.split(/\s*(?:[,;&]|\band\b)\s*/i).map((s) => s.trim()).filter(Boolean);
      for (const sub of subItems) {
        if (!isQuantity(sub)) {
          items.push({ raw_text: sub, parent: head || undefined });
        }
      }
    }
  }

  return items.length > 0 ? items : [{ raw_text: text }];
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let buffer = '';
  let depth = 0;

  for (const char of text) {
    if ('([{\uff08'.includes(char)) depth++;
    else if (')]}'.includes(char)) depth = Math.max(0, depth - 1);

    if (depth === 0 && (char === ',' || char === ';' || char === '&' || char === '\n')) {
      if (buffer.trim()) parts.push(buffer.trim());
      buffer = '';
    } else {
      buffer += char;
    }
  }
  if (buffer.trim()) parts.push(buffer.trim());
  return parts;
}

function splitHeadAndGroups(chunk: string): { head: string; groups: string[] } {
  let head = '';
  const groups: string[] = [];
  let currentGroup = '';
  let depth = 0;

  for (const char of chunk) {
    if ('([{\uff08'.includes(char)) {
      depth++;
      if (depth === 1) {
        currentGroup = '';
        continue;
      }
    } else if (')]}'.includes(char)) {
      depth = Math.max(0, depth - 1);
      if (depth === 0) {
        if (currentGroup.trim()) groups.push(currentGroup.trim());
        continue;
      }
    }

    if (depth === 0) {
      head += char;
    } else {
      currentGroup += char;
    }
  }

  if (depth > 0 && currentGroup.trim()) {
    groups.push(currentGroup.trim());
  }

  return { head: head.trim(), groups };
}

function isQuantity(text: string): boolean {
  return text.includes('%') && !/[a-zA-Z]/.test(text.replace(/%/g, ''));
}

export function analyzeIngredientsLocally(ingredientText: string): DeterministicReport {
  const parsedItems = parseIngredientList(ingredientText);
  const rules = healthRulesData as any;

  const resolvedItems: { name: string; canonical: string }[] = [];
  const unresolvedItems: { raw_text: string }[] = [];
  const matchedCategories: Record<string, string[]> = {};
  const matchedAdditives: AdditiveRecord[] = [];
  const matchedAdditiveIds = new Set<string>();

  const categoryMap: Record<string, string[]> = rules.ingredient_category_mapping || {};

  for (const item of parsedItems) {
    const raw = item.raw_text.trim();
    if (!raw) continue;
    const lower = raw.toLowerCase().replace(/^[•\-\*]\s*/, '');

    // 1. Check exact or alias canonical
    let canonical = canonicalIndex.get(lower);
    if (!canonical) {
      // Try sub-clean without code
      const stripped = lower.replace(/\bins\b|\be[- ]?\d+/gi, '').trim();
      canonical = canonicalIndex.get(stripped);
    }

    if (canonical) {
      resolvedItems.push({ name: raw, canonical: canonical.canonical_name });
    } else {
      unresolvedItems.push({ raw_text: raw });
    }

    // 2. Match categories
    for (const [catName, keywords] of Object.entries(categoryMap)) {
      for (const kw of keywords) {
        if (lower.includes(kw.toLowerCase()) || kw.toLowerCase().includes(lower)) {
          if (!matchedCategories[catName]) matchedCategories[catName] = [];
          if (!matchedCategories[catName].includes(raw)) {
            matchedCategories[catName].push(raw);
          }
          break;
        }
      }
    }

    // 3. Match Additives
    let foundAdditive: AdditiveRecord | undefined;

    // By name
    if (additiveNameIndex.has(lower)) {
      foundAdditive = additiveNameIndex.get(lower);
    } else {
      // By INS code match
      const codeMatch = lower.match(/\b(?:ins|e)?\s*(\d{3,4})[a-z]?\b/i);
      if (codeMatch && codeMatch[1]) {
        foundAdditive = additiveCodeIndex.get(codeMatch[1]);
      }
    }

    // Substring match for named additives
    if (!foundAdditive && lower.length >= 4) {
      for (const [addName, addRec] of additiveNameIndex.entries()) {
        if (addName.length >= 4 && lower.includes(addName)) {
          foundAdditive = addRec;
          break;
        }
      }
    }

    if (foundAdditive && !matchedAdditiveIds.has(foundAdditive.id)) {
      matchedAdditiveIds.add(foundAdditive.id);
      matchedAdditives.push(foundAdditive);
    }
  }

  // ── Scoring ──
  const scoring = rules.scoring || {};
  let score = scoring.base_score ?? 70;

  // Category Bonuses
  for (const [cat, bonus] of Object.entries(scoring.category_bonuses || {})) {
    if (matchedCategories[cat]) {
      score += Number(bonus);
    }
  }

  // Category Penalties
  for (const [cat, penalty] of Object.entries(scoring.category_penalties || {})) {
    if (matchedCategories[cat]) {
      score += Number(penalty);
    }
  }

  // Additive risk penalties
  const riskPenalties = scoring.additive_risk_penalties || { low: 0, moderate: -2, high: -5 };
  for (const a of matchedAdditives) {
    score += Number(riskPenalties[a.risk_level] ?? 0);
  }

  // Unresolved penalty
  const unresolvedPenalty = Math.max(
    scoring.max_unresolved_penalty ?? -10,
    unresolvedItems.length * (scoring.unresolved_penalty_per_item ?? -1)
  );
  score += unresolvedPenalty;

  // Clamp 0..100
  score = Math.max(scoring.min_score ?? 0, Math.min(scoring.max_score ?? 100, score));

  // Score label
  const scoreLabels = rules.score_labels || [];
  let scoreLabel = 'Good';
  let scoreColor = '#4285F4';
  for (const sl of scoreLabels) {
    if (score >= sl.min && score <= sl.max) {
      scoreLabel = sl.label;
      scoreColor = sl.color;
      break;
    }
  }

  const healthScore: HealthScore = {
    score,
    label: scoreLabel,
    color: scoreColor,
  };

  // ── Processing Level ──
  const processingDefs = rules.processing_levels || {};
  const thresholds = processingDefs.thresholds || {};
  const indicatorCategories = thresholds.indicators || [];
  const indicatorCount = indicatorCategories.filter((c: string) => matchedCategories[c]).length;
  const highRiskAdditiveCount = matchedAdditives.filter((a) => a.risk_level === 'high').length;
  const totalAdditiveCount = matchedAdditives.length;

  let levelId = 'minimally_processed';
  if (
    totalAdditiveCount >= (thresholds.ultra_processed_additive_count ?? 4) ||
    highRiskAdditiveCount >= 2 ||
    indicatorCount >= 3
  ) {
    levelId = 'ultra_processed';
  } else if (
    totalAdditiveCount >= (thresholds.highly_processed_additive_count ?? 2) ||
    highRiskAdditiveCount >= 1 ||
    indicatorCount >= 2
  ) {
    levelId = 'highly_processed';
  } else if (totalAdditiveCount >= 1 || indicatorCount >= 1) {
    levelId = 'processed';
  }

  const foundLevel = (processingDefs.levels || []).find((l: any) => l.id === levelId) || {
    id: levelId,
    label: 'Processed',
    description: 'Contains processed components or food additives.',
    color: '#FBBC04',
  };

  const processingLevel: ProcessingLevel = {
    id: foundLevel.id,
    label: foundLevel.label,
    description: foundLevel.description,
    color: foundLevel.color,
  };

  // ── Positive Ingredients ──
  const positiveDefs = rules.positive_categories || {};
  const positiveIngredients: PositiveIngredient[] = [];
  const seenPositives = new Set<string>();

  for (const [cat, benefit] of Object.entries(positiveDefs)) {
    for (const name of matchedCategories[cat] || []) {
      if (!seenPositives.has(name)) {
        seenPositives.add(name);
        positiveIngredients.push({ name, benefit: String(benefit) });
      }
    }
  }

  // ── Ingredients of Concern ──
  const concernDefs = rules.concern_categories || {};
  const ingredientsOfConcern: ConcernItem[] = [];
  const seenConcerns = new Set<string>();

  for (const [cat, info] of Object.entries(concernDefs) as [string, any][]) {
    for (const name of matchedCategories[cat] || []) {
      if (!seenConcerns.has(name)) {
        seenConcerns.add(name);
        ingredientsOfConcern.push({
          name,
          concern: info.concern,
          severity: info.severity,
        });
      }
    }
  }

  for (const add of matchedAdditives) {
    if (add.risk_level === 'moderate' || add.risk_level === 'high') {
      if (!seenConcerns.has(add.name)) {
        seenConcerns.add(add.name);
        ingredientsOfConcern.push({
          name: add.name,
          concern: add.concerns.length > 0 ? add.concerns.join('; ') : `${add.risk_level} risk additive`,
          severity: add.risk_level,
        });
      }
    }
  }

  // ── Allergens ──
  const allergenRules = rules.allergen_rules || [];
  const allergens: AllergenInfo[] = [];

  for (const aRule of allergenRules) {
    const triggers = (aRule.triggers || []).map((t: string) => t.toLowerCase());
    const triggeredBy = new Set<string>();

    for (const r of resolvedItems) {
      const lower = r.canonical.toLowerCase();
      for (const t of triggers) {
        if (lower.includes(t) || t.includes(lower)) {
          triggeredBy.add(r.canonical);
          break;
        }
      }
    }

    for (const u of unresolvedItems) {
      const lower = u.raw_text.toLowerCase();
      for (const t of triggers) {
        if (t.length >= 3 && lower.includes(t)) {
          triggeredBy.add(`${u.raw_text} (unlisted)`);
          break;
        }
      }
    }

    for (const add of matchedAdditives) {
      for (const flag of add.allergen_flags || []) {
        if ((aRule.additive_triggers || []).includes(flag)) {
          triggeredBy.add(`${add.name} (additive)`);
          break;
        }
      }
    }

    if (triggeredBy.size > 0) {
      allergens.push({
        name: aRule.name,
        triggered_by: Array.from(triggeredBy),
      });
    }
  }

  // ── Health Considerations ──
  const considerationRules = rules.health_considerations || [];
  const healthConsiderations: HealthConsideration[] = [];

  for (const cRule of considerationRules) {
    const triggerCategories = cRule.trigger_categories || [];
    const minCount = cRule.min_trigger_count || 1;
    let count = 0;
    for (const tc of triggerCategories) {
      count += (matchedCategories[tc] || []).length;
    }
    if (count >= minCount) {
      healthConsiderations.push({
        title: cRule.title,
        description: cRule.description,
        type: cRule.type,
      });
    }
  }

  // ── Recommended Alternatives ──
  const recommendedAlternatives: RecommendedAlternative[] = [];

  if (matchedCategories['refined_sugars'] || matchedCategories['artificial_sweeteners']) {
    recommendedAlternatives.push({
      name: 'Fresh Fruit Bowl / Date-Sweetened Whole Oats',
      category: 'Natural Sweet Swap',
      reason: '0% refined sugar, rich in dietary fiber, vitamins, and antioxidants.',
      estimated_score: 94,
      url: 'https://www.firstclub.site/',
    });
  }

  if (
    matchedCategories['hydrogenated_fats'] ||
    matchedAdditives.some((a) => ['palm oil', 'palmolein'].includes(a.name.toLowerCase()))
  ) {
    recommendedAlternatives.push({
      name: 'Dry-Roasted Whole Almonds, Walnuts & Chia Seeds',
      category: 'Healthy Fats Swap',
      reason: 'Rich in Omega-3 fatty acids, zero palm oil, and zero trans fats.',
      estimated_score: 92,
      url: 'https://www.firstclub.site/',
    });
  }

  if (matchedCategories['refined_flours']) {
    recommendedAlternatives.push({
      name: '100% Whole Wheat & Sprouted Ragi / Oats Bread',
      category: 'Whole Grain Swap',
      reason: 'Slow-digesting complex carbs with 3x higher fiber and zero refined maida.',
      estimated_score: 88,
      url: 'https://www.firstclub.site/',
    });
  }

  if (matchedCategories['artificial_preservatives'] || matchedCategories['excessive_sodium']) {
    recommendedAlternatives.push({
      name: 'Homemade Clean Seasoned Roasted Chana / Makhana',
      category: 'Low Sodium & Clean Swap',
      reason: 'Zero artificial preservatives (INS 282/211) and low sodium content.',
      estimated_score: 95,
      url: 'https://www.firstclub.site/',
    });
  }

  if (recommendedAlternatives.length < 2) {
    recommendedAlternatives.push({
      name: 'Fresh Organic Greek Yogurt with Berries & Honey',
      category: 'Probiotic Clean Swap',
      reason: 'Rich in natural protein, gut probiotics, and vitamins.',
      estimated_score: 96,
      url: 'https://www.firstclub.site/',
    });
  }

  // ── Unresolved Heuristics ──
  const unresolvedHeuristics: UnresolvedFallbackItem[] = [];
  for (const u of unresolvedItems) {
    const raw = u.raw_text.trim();
    const lower = raw.toLowerCase();

    if (/\b(?:ins|e)[- ]?\d{3,4}[a-z]?\b/i.test(lower)) {
      unresolvedHeuristics.push({
        name: raw,
        inferred_category: 'Additive Code',
        note: 'Identified numerical additive code (preservative, stabilizer, or color).',
        risk_indicator: 'concern',
      });
    } else if (
      ['syrup', 'nectar', 'dextrose', 'fructose', 'glucose', 'sweetener', 'sucralose', 'maltitol'].some((k) =>
        lower.includes(k)
      )
    ) {
      unresolvedHeuristics.push({
        name: raw,
        inferred_category: 'Sugar / Sweetener',
        note: 'Caloric or non-caloric sweetener derivative.',
        risk_indicator: 'concern',
      });
    } else if (
      ['extract', 'powder', 'leaf', 'seed', 'fruit', 'organic', 'juice', 'oil', 'butter', 'flour', 'root', 'pure'].some(
        (k) => lower.includes(k)
      )
    ) {
      unresolvedHeuristics.push({
        name: raw,
        inferred_category: 'Natural Derivative',
        note: 'Plant, fruit, or natural food extract evaluated via structural pattern.',
        risk_indicator: 'positive',
      });
    } else if (
      ['flavor', 'flavour', 'color', 'colour', 'preservative', 'synthetic', 'gum'].some((k) => lower.includes(k))
    ) {
      unresolvedHeuristics.push({
        name: raw,
        inferred_category: 'Flavoring / Processing Aid',
        note: 'Flavoring agent or processing aid.',
        risk_indicator: 'concern',
      });
    } else {
      unresolvedHeuristics.push({
        name: raw,
        inferred_category: 'Unlisted Ingredient',
        note: 'Evaluated using structural rules.',
        risk_indicator: 'neutral',
      });
    }
  }

  return {
    health_score: healthScore,
    processing_level: processingLevel,
    positive_ingredients: positiveIngredients,
    ingredients_of_concern: ingredientsOfConcern,
    health_considerations: healthConsiderations,
    allergens,
    recommended_alternatives: recommendedAlternatives.slice(0, 3),
    unresolved_ingredients: unresolvedItems.map((u) => u.raw_text),
    unresolved_heuristics: unresolvedHeuristics,
    ingredient_count: parsedItems.length,
    resolved_count: resolvedItems.length,
  };
}
