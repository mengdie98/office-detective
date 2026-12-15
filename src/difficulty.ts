import { groups, type Group } from './roles';

export type Counts = Readonly<Record<Group, number>>;
export interface Difficulty {
  level: number; stage: number; totalStages: number; budget: number; score: number; subtypeScore?: number;
  boardSize: 3 | 4; counts: Counts; surplus: Counts;
}
const counts = (Innocent: number, Meddler: number, Underling: number, Traitor: number): Counts =>
  Object.freeze({ Innocent, Meddler, Underling, Traitor });
export const threat = (c: Counts) => c.Meddler + 3 * c.Underling + 8 * c.Traitor;
export function smallStages(level: number) { return level <= 3 ? 5 : level <= 5 ? 4 : level === 6 ? 3 : 2; }
export function traitorLimit(level: number, stage: number, total: number) {
  if (level <= 3 || stage <= smallStages(level) || (stage - 1) / (total - 1) < .45) return 0;
  return level >= 8 && stage >= total - 1 ? 2 : 1;
}
export function difficultyFor(level: number, stage: number, totalStages: number, random: () => number): Difficulty {
  if (!Number.isInteger(level) || level < 0 || level > 10 || ![7, 8, 9].includes(totalStages) || !Number.isInteger(stage) || stage < 1 || stage > totalStages) throw new Error('难度须为0–10，关卡须在本轮7–9关范围内。');
  const boardSize = stage <= smallStages(level) ? 3 : 4;
  const progress = (stage - 1) / (totalStages - 1);
  const finalBudget = level <= 3 ? 6 + level * 5 / 3 : level <= 6 ? 14 + (level - 4) * 3.5 : 24 + (level - 7) * 7 / 3;
  const budget = Math.min(boardSize === 3 ? 10 : Infinity, finalBudget * (.25 + .75 * progress ** .85));
  const target = budget + (random() - .5) * 1.2;
  const maxM = level <= 3 ? 2 : 4, maxU = level <= 6 ? 3 : 4;
  const maxT = traitorLimit(level, stage, totalStages);
  let best = counts(3, 1, 1, 0), bestCost = Infinity;
  // Bounded proposals of category counts, not role-combination or solvability search.
  for (let i = 0; i < 96; i++) {
    const m = 1 + Math.floor(random() * maxM), u = 1 + Math.floor(random() * maxU), t = Math.floor(random() * (maxT + 1));
    const good = Math.max(3, m + 1, u + 1, t + 1, budget >= 12 ? 5 : 3);
    const c = counts(good, m, u, t);
    if (good + m + u + t > Math.min(14, boardSize ** 2 - 1) || threat(c) > Math.ceil(budget) + 1) continue;
    const cost = Math.abs(threat(c) - target) + random() * .35;
    if (cost < bestCost) { best = c; bestCost = cost; }
  }
  return { level, stage, totalStages, budget, score: threat(best), boardSize, counts: best,
    surplus: level <= 3 ? counts(3, 1, level >= 2 ? 1 : 0, 0) : level <= 6 ? counts(4, 2, 1, 1) : counts(4, 2, 1, 1) };
}
export function countGroups(ids: string[], groupOf: (id: string) => Group): Counts {
  const result = { Innocent: 0, Meddler: 0, Underling: 0, Traitor: 0 };
  for (const id of ids) result[groupOf(id)]++;
  return Object.freeze(result);
}
export function validateCounts(actual: Counts, candidates: Counts, config: Difficulty) {
  for (const group of groups) {
    if (actual[group] !== config.counts[group] || candidates[group] !== actual[group] + config.surplus[group]) throw new Error(`生成数量约束失败：${group}`);
  }
  if (groups.slice(1).some(group => actual.Innocent <= actual[group])) throw new Error('老实人数必须严格多于其他任一类别。');
  if (Object.values(actual).reduce((a, b) => a + b, 0) > config.boardSize ** 2 - 1) throw new Error('必须保留案发现场。');
  if (actual.Traitor > traitorLimit(config.level, config.stage, config.totalStages)) throw new Error('叛徒未到解锁关卡。');
}
