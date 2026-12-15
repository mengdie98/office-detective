import { newGame, restoreSave, validateSave } from './engine';
import { roles, byId, groups } from './roles';
import { clockRoles } from './office-roles';
import { difficultyFor, countGroups, validateCounts, smallStages } from './difficulty';
import { generate } from './generation';
import { visibleClass } from './presentation';
import { validOfficeLayout } from './constraints';
import { roleThreat } from './threat';

const assert = (test: unknown, message: string) => { if (!test) throw new Error(message); };
const rng = (seed: number) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const report: unknown[] = [];
let noTowerDecoy = 0, bothLocations = 0, reduced = 0, full = 0;
// Fixed, bounded structural samples only. No dispatch, auto-play, solution search or role enumeration.
for (const [level, total] of [[0, 7], [1, 8], [2, 9], [3, 7], [4, 8], [6, 9], [7, 7], [8, 8], [10, 9]]) {
  const scores: number[] = [];
  for (let stage = 1; stage <= total; stage++) {
    const random = rng(123456 + level * 100 + stage);
    const config = difficultyFor(level, stage, total, random);
    const g = generate(config, random);
    assert(validOfficeLayout(g.people, g.candidates, g.crimeTile, g.clockTile), 'final true identity/position constraints');
    assert(Math.abs(g.difficulty.score - g.people.reduce((n, p) => n + roleThreat(p.realRole), 0)) < 1e-8, 'subtype weights included in actual score');
    const actual = countGroups(g.people.map(p => p.realRole), id => byId[id].group);
    const candidates = countGroups(g.candidates, id => byId[id].group);
    validateCounts(actual, candidates, g.difficulty);
    assert(level > 3 || actual.Traitor === 0 && candidates.Traitor === 0, '低难度不可出现叛徒');
    assert(config.boardSize === (stage <= smallStages(level) ? 3 : 4), '地图关数阈值错误');
    assert(actual.Innocent <= 5 && actual.Underling <= (level <= 6 ? 3 : 4) && actual.Meddler <= (level <= 3 ? 2 : 4), '分类边界错误');
    assert(new Set(g.people.map(p => p.realRole)).size === g.people.length, '真实身份必须唯一');
    assert(new Set(g.candidates).size === g.candidates.length, '候选必须去重');
    assert(g.people.every(p => g.candidates.includes(p.realRole) && g.candidates.includes(p.appearance)), '候选须包含真实与伪装身份');
    const used = [...g.people.map(p => p.tile), g.crimeTile, ...[g.clockTile, g.bloodTile].filter(t => t !== null)];
    assert(new Set(used).size === used.length && used.length <= config.boardSize ** 2 && used.every(t => Number.isInteger(t) && t! >= 0 && t! < config.boardSize ** 2), '地图容量或重叠错误');
    assert((g.clockTile !== null) === g.people.some(p => clockRoles.includes(p.realRole)), '地点只能来自实际身份');
    assert((g.bloodTile !== null) === g.people.some(p => p.realRole === 'Cleanup Crew'), '清洁工必须有额外血迹');
    if (g.clockTile === null && g.candidates.some(id => clockRoles.includes(id))) noTowerDecoy++;
    if (g.clockTile !== null && g.bloodTile !== null) bothLocations++;
    if (actual.Meddler < config.counts.Meddler) reduced++;
    if (used.length === config.boardSize ** 2) full++;
    const real = g.people.map(p => p.realRole);
    assert(real.includes('Good Cop') === real.includes('Bad Cop'), '真实警察双向配对');
    for (const p of g.people.filter(p => p.realRole === 'Gentleman' || p.appearance === 'Gentleman')) {
      assert(g.people.some(t => t !== p && byId[t.realRole].group === 'Innocent' && !!byId[t.realRole].targets
        && Math.abs(t.tile % config.boardSize - p.tile % config.boardSize) + Math.abs(Math.floor(t.tile / config.boardSize) - Math.floor(p.tile / config.boardSize)) === 1), '绅士上下左右必须有真实主动技能老实人');
    }
    assert(g.difficulty.score <= Math.max(4, Math.ceil(config.budget) + 1) + 1e-8, '具体爪牙权重不能超预算');
    scores.push(Number(g.difficulty.score.toFixed(2)));
  }
  assert(scores.at(-1)! > scores[0] && Math.min(...scores.slice(-2)) >= Math.max(...scores.slice(0, 2)), '前期到后期应有明显威胁增长');
  assert(scores.every((s, i) => i === 0 || s >= scores[i - 1] - 3), '威胁不应大幅倒退');
  report.push({ level, total, smallStages: smallStages(level), scores });
}
// Explicit crowded layouts: a requested 14-person final stage must also allow both locations.
for (const seed of [11, 29, 73, 137, 251, 509, 1021, 2039]) {
  const random = rng(seed);
  const config = difficultyFor(10, 9, 9, random);
  config.counts = Object.freeze({ Innocent: 5, Meddler: 3, Underling: 4, Traitor: 2 });
  const g = generate(config, random);
  validateCounts(g.difficulty.counts, countGroups(g.candidates, id => byId[id].group), g.difficulty);
  if (g.clockTile !== null && g.bloodTile !== null) { bothLocations++; assert(g.people.length === 13, '双地点竞争时须少一名搅局者'); reduced++; }
}
for (const level of [0, 3, 6, 10]) {
  const g = newGame(`结构检查-${level}`, level);
  assert(validateSave(g), '生成存档校验失败');
  const before = JSON.stringify(g.initialStats);
  const restored = restoreSave(JSON.parse(JSON.stringify(g)))!;
  assert(restored && JSON.stringify(restored.initialStats) === before && Object.isFrozen(restored.initialStats), '统计恢复/冻结失败');
  for (const p of g.people) if (!p.investigated && !p.revealed) assert(visibleClass(g, p) === '', '隐藏身份不得决定颜色');
  restored.people[0].dead = true; restored.people[1].arrested = true; restored.people[2].alignment = 'evil'; restored.people[0].realRole = 'Milkman';
  assert(JSON.stringify(restored.initialStats) === before, '状态变动不应改变初始统计');
  const legacy2 = { ...g, version: 2, difficulty: { level: 7, stageRoll: 9, score: 55 }, campaign: undefined };
  const migrated = restoreSave(legacy2);
  assert(migrated?.campaign === null && migrated.legacyDifficulty?.level === 7 && JSON.stringify(migrated.initialStats) === before, 'v2应保留已知数据，不虚构进程');
  const legacy1 = { ...g, version: 1, boardSize: 4, initialStats: undefined, difficulty: undefined, campaign: undefined };
  assert(restoreSave(legacy1)?.initialStats === null, 'v1不得猜测初始统计');
}
assert(noTowerDecoy > 0 && bothLocations > 0 && reduced > 0 && full > 0, '样本须覆盖无塔候选、双地点、容量竞争和无空格');
assert(roles.length === 81 && groups.length === 4, '办公室目录错误');
console.log(JSON.stringify({ cases: 80, noTowerDecoy, bothLocations, reduced, full, curves: report }, null, 2));

// Regression: a base score of 10 previously left no room for a third distinct underling.
for (const [seed, level, stage, totalStages] of [['phone13', 2, 8, 9], ['phone102', 3, 6, 8]] as const) {
  const campaign = { level, stage, totalStages };
  const g = newGame(seed, level, campaign);
  assert(g.difficulty!.score <= Math.ceil(g.difficulty!.budget) + 1, 'fallback respects threat cap');
  assert(g.initialStats!.Underling >= 1 && g.initialStats!.Traitor === 0, 'fallback respects unlocks');
  assert(validOfficeLayout(g.people, g.candidates, g.crimeTile, g.clockTile), 'fallback layout');
  assert(restoreSave(JSON.parse(JSON.stringify(g))), 'fallback save');
  assert(JSON.stringify(newGame(seed, level, campaign)) === JSON.stringify(g), 'fallback deterministic');
}
