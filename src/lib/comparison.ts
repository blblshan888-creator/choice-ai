import type { AppState, ComparePriority, DecisionInput, Place, RecommendationItem, RecommendationResult } from './types';
import { knownPrice } from './execution-guide';

export const COMPARISON_PRIORITIES: Array<{ value: ComparePriority; label: string }> = [
  { value: 'none', label: '综合考虑' }, { value: 'distance', label: '更近' }, { value: 'budget', label: '预算' },
  { value: 'atmosphere', label: '氛围' }, { value: 'ease', label: '省心' }, { value: 'novelty', label: '新鲜感' },
];
export interface ComparisonSelection { candidateIds: string[]; places: Place[]; names: string[] }
export function parseComparisonNames(text: string) {
  return text.split(/[\n,，、]/).map(name => name.trim()).filter(Boolean);
}
function normalize(value: string) { return value.normalize('NFKC').toLowerCase().replace(/[\s·•,，.。()（）\-_—]/g, ''); }
export function placeToComparisonItem(place: Place): RecommendationItem {
  return { plan: { id: `place_${place.provider}_${place.providerPlaceId}`, name: place.name, source: 'personal', durationMin: 60, durationMax: 150, budgetMin: 0, budgetMax: 0, intensity: 'low', companions: ['solo', 'partner', 'friends', 'colleagues', 'family'], indoorOutdoor: place.category === 'park' ? 'outdoor' : 'indoor', moodTags: ['relax', 'decide'], novelty: 'novel', mobilityCost: place.distanceM && place.distanceM > 5000 ? 'high' : place.distanceM && place.distanceM > 1800 ? 'medium' : 'low', cityDependency: 'strong', components: [place.category], constraints: [], description: place.provider === 'personal' ? '来自你提供的候选，未知信息需要在决定前确认。' : '来自地点搜索，未知信息需要在出发前再次确认。', category: place.category }, place, score: 50, reasons: [], sourceLabel: place.provider === 'amap' ? '来自高德地点服务' : place.provider === 'personal' ? '来自个人候选或粘贴文本' : '演示地点 · 非真实商户', confidence: place.provider === 'amap' ? 'high' : 'low' };
}
function personalPlace(id: string, name: string, now: string, fields: Partial<Place> = {}): Place {
  return { provider: 'personal', providerPlaceId: id, name, branchOrArea: '来自粘贴文本', category: 'generic', address: null,
    location: null, distanceM: null, travelTimeMin: null, priceText: null, openStatus: null, rating: null, reviewCount: null,
    imageUrl: null, sourceUrl: null, actionUrl: null, fetchedAt: now, expiresAt: now, fieldConfidence: { name: 'high', facts: 'low' }, stale: false, ...fields };
}

/** Explicit candidates stay explicit. Never replace them with generated plans. */
export function buildComparisonResult(input: DecisionInput, state: AppState, selection: ComparisonSelection): RecommendationResult {
  const now = new Date().toISOString();
  const candidates = selection.candidateIds.map(id => state.candidates.find(candidate => candidate.id === id)).filter(candidate => Boolean(candidate));
  const entries = [
    ...candidates.map(candidate => ({ place: personalPlace(candidate!.id, candidate!.name, now, {
      branchOrArea: candidate!.region, address: [candidate!.city, candidate!.region].filter(Boolean).join(' · ') || null,
      priceText: candidate!.budgetMax !== null ? `候选预算上限 ¥${candidate!.budgetMax}` : null,
    }), reference: candidate!.placeRef ? `${candidate!.placeRef.provider}:${candidate!.placeRef.providerPlaceId}` : null })),
    ...selection.places.map(place => ({ place, reference: null })),
    ...selection.names.map((name, index) => ({ place: personalPlace(`paste-${index}-${name}`, name.trim(), now), reference: null })),
  ];
  const seen = new Set<string>();
  const unique: Place[] = [];
  for (const entry of entries) {
    const place = entry.place;
    if (!place.name.trim() || place.name.length > 80) throw new Error('候选名称需为1至80字。');
    const keys = [`${place.provider}:${place.providerPlaceId}`,
      `name-address:${normalize(place.name)}:${normalize(place.address || '')}`,
      ...(entry.reference ? [entry.reference] : [])];
    if (keys.some(key => seen.has(key))) continue;
    keys.forEach(key => seen.add(key)); unique.push(place);
  }
  if (unique.length < 2 || unique.length > 4) throw new Error('请提供2至4个不同候选；同一地点只计一次。');
  const priority = input.comparePriority ?? 'none';
  const unavailableDimension = ['atmosphere', 'ease', 'novelty'].includes(priority);
  const ranked = unique.map((place, index) => {
    const knownFacts = [place.address, place.priceText, place.distanceM, place.travelTimeMin].filter(value => value !== null && value !== undefined && value !== '').length;
    let score = knownFacts * 10 - index * .01;
    let tier = 0, metric = 0;
    let judgment = knownFacts ? '已知信息相对更完整' : '可核实信息同样不足，暂按输入顺序';
    if (priority === 'distance') {
      tier = place.travelTimeMin !== null ? 0 : place.distanceM !== null ? 1 : 2;
      metric = place.travelTimeMin ?? place.distanceM ?? 0;
      if (place.travelTimeMin !== null) { score += 1000 - Math.min(place.travelTimeMin, 900); judgment = '按已知通勤时间优先比较，未知项不补造'; }
      else if (place.distanceM !== null) { score += 100 - Math.min(place.distanceM / 1000, 90); judgment = '仅有距离信息，通勤时间仍待核实'; }
    } else if (priority === 'budget') {
      const price = knownPrice(place);
      tier = price !== null ? 0 : 1; metric = price ?? 0;
      if (price !== null) { score += 1000 - Math.min(price, 900); judgment = place.provider === 'personal' ? '按你提供的候选预算比较，不代表商户实际价格' : '按已有参考人均比较，实际费用仍需核实'; }
    } else if (unavailableDimension) judgment = '暂无可核实的该维度信息，暂按已知信息完整度比较';
    const item = placeToComparisonItem(place);
    return { tier, metric, item: { ...item, score, reasons: [judgment, place.address ? '地点信息相对更完整' : '仍需补齐预算、路程等信息'], tradeoffs: [place.priceText ?? '预算未知', place.travelTimeMin !== null ? `约 ${place.travelTimeMin} 分钟` : '路程未知'] } };
  }).sort((a, b) => a.tier - b.tier || a.metric - b.metric || b.item.score - a.item.score);
  const items = ranked.map(entry => entry.item);
  return { main: items[0], alternatives: items.slice(1), conflicts: [], relaxSuggestions: [], source: 'personal', degradationReason: items.some(item => item.place?.provider === 'mock') ? '比较中包含演示地点，不代表真实商户' : unavailableDimension ? '氛围、省心或新鲜感缺少可验证资料，未按名称推断。' : null, generatedAt: now };
}

export function comparisonRows(result: RecommendationResult) {
  return [result.main, ...result.alternatives].filter(Boolean).map((item, index) => ({
    id: item!.plan.id, letter: String.fromCharCode(65 + index), title: item!.place?.name || item!.plan.name,
    address: item!.place?.address || '未知', price: item!.place?.priceText || '预算未知',
    travel: item!.place?.travelTimeMin !== null && item!.place?.travelTimeMin !== undefined ? `约 ${item!.place.travelTimeMin} 分钟`
      : item!.place?.distanceM !== null && item!.place?.distanceM !== undefined ? `约 ${Math.round(item!.place.distanceM)} 米，通勤未知` : '路程未知',
    judgment: item!.reasons[0] || '信息待核实', tradeoffs: item!.tradeoffs || [],
  }));
}
