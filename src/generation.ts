import { roles, byId, groups, canDisguiseAs, initialAlignment, type Role } from './roles';
import { clockRoles } from './office-roles';
import { countGroups, validateCounts, type Difficulty } from './difficulty';
import type { Person } from './engine';
import { validOfficeLayout } from './constraints';
import { roleThreat, threatCorrection, weightedUnderlings } from './threat';

export function generate(config: Difficulty, random: () => number): { people: Person[]; candidates: string[]; crimeTile: number; clockTile: number | null; bloodTile: number | null; difficulty: Difficulty } {
  const pick = <T>(xs: T[]) => xs[Math.floor(random() * xs.length)];
  const shuffle = <T>(xs: T[]) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const size = config.boardSize;
  // Structural retries only: no deduction, solvability scoring, or game simulation.
  for (let attempt = 0; attempt < 500; attempt++) {
    const excluded = new Set<string>();
    if (!config.surplus.Traitor) excluded.add('Preacher');
    if (config.counts.Underling < 2) excluded.add('Sawbones');
    const mode = Math.floor(random() * 3);
    if (mode === 0) { excluded.add('Accountant'); excluded.add('Scrambler'); }
    else { excluded.add('Doppelganger'); if (mode === 1) excluded.add('Scrambler'); else excluded.add('Accountant'); }
    const pool = roles.filter(r => !excluded.has(r.id));
    const chosen: Role[] = groups.flatMap(group => group === 'Underling'
      ? weightedUnderlings(pool.filter(r => r.group === group), config.counts[group], config.level, (config.stage - 1) / (config.totalStages - 1), random)
      : shuffle(pool.filter(r => r.group === group)).slice(0, config.counts[group]));
    const includes = (id: string) => chosen.some(r => r.id === id);
    const force = (id: string) => { if (includes(id)) return; const r = byId[id]; const i = chosen.findIndex(t => t.group === r.group && !['Romantic', 'Good Cop', 'Bad Cop', 'Drunkard', 'Wanderer'].includes(t.id)); if (i >= 0) chosen[i] = r; };
    if (includes('Good Cop') || includes('Bad Cop')) { force('Good Cop'); force('Bad Cop'); }
    if (includes('Casanova')) force('Romantic');
    if (includes('Barkeep')) force('Drunkard');
    if (includes('Fugitive')) force('Wanderer');
    if ((includes('Good Cop') !== includes('Bad Cop')) || (includes('Casanova') && !includes('Romantic')) || (includes('Barkeep') && !includes('Drunkard')) || (includes('Fugitive') && !includes('Wanderer'))) continue;
    const clock = chosen.some(r => clockRoles.includes(r.id));
    const blood = includes('Cleanup Crew');
    const places = 1 + Number(clock) + Number(blood);
    if (chosen.length + places > size * size) {
      const removable = chosen.findIndex(r => r.group === 'Meddler' && !['Drunkard', 'Wanderer', 'Belfry'].includes(r.id));
      if (removable < 0 || chosen.length + places - 1 > size * size) continue;
      chosen.splice(removable, 1);
    }
    const ids = chosen.map(r => r.id);
    const actual = countGroups(ids, id => byId[id].group);
    const resolved = { ...config, counts: actual, score: ids.reduce((n, id) => n + roleThreat(id), 0), subtypeScore: threatCorrection(ids) };
    // The minimum legal roster costs four; otherwise subtype premiums share the
    // existing budget headroom instead of silently exceeding the difficulty cap.
    if (resolved.score > Math.max(4, Math.ceil(config.budget) + 1) + 1e-8) continue;
    for (let layout = 0; layout < 800; layout++) {
      const tiles = shuffle(Array.from({ length: size * size }, (_, i) => i));
      const crimeTile = tiles.pop()!, clockTile = clock ? tiles.pop()! : null, bloodTile = blood ? tiles.pop()! : null;
      const people: Person[] = shuffle(chosen).map((r, i) => ({ address: 0, tile: tiles[i], boardSize: size, realRole: r.id, appearance: r.id, alignment: initialAlignment(r), detectedRole: r.id, detectedGroup: r.group, detectedAlignment: initialAlignment(r), lying: r.lies, taintSources: [], dead: false, arrested: false, investigated: false, revealed: false, publicRevealed: false, spent: [], snapshots: [], targets: {}, libraryRead: [], effects: [] }));
      const dist = (a: number, b: number) => Math.abs(Math.floor(a / size) - Math.floor(b / size)) + Math.abs(a % size - b % size);
      const near = (a: number, b: number) => a !== b && Math.max(Math.abs(Math.floor(a / size) - Math.floor(b / size)), Math.abs(a % size - b % size)) === 1;
      const isInnocent = (p: Person) => byId[p.realRole].group === 'Innocent';
      if (people.some(p => {
        const adjacent = people.filter(t => t !== p && dist(p.tile, t.tile) === 1);
        const around = people.filter(t => near(p.tile, t.tile));
        if (['Romantic', 'Idol', 'Detractor'].includes(p.realRole) && !adjacent.some(isInnocent)) return true;
        if (p.realRole === 'Gentleman' && !adjacent.some(t => isInnocent(t) && byId[t.realRole].targets)) return true;
        if (['Kingpin', 'Poisoner'].includes(p.realRole) && !around.some(isInnocent)) return true;
        if (p.realRole === 'Serial Killer' && !adjacent.some(isInnocent)) return true;
        if (p.realRole === 'Mole' && !near(p.tile, crimeTile)) return true;
        if (p.realRole === 'Sniper' && (clockTile === null || dist(p.tile, clockTile) !== 1)) return true;
        if (p.realRole === 'Interceptor' && !people.some(t => t !== p && isInnocent(t) && byId[t.realRole].targets && (Math.floor(t.tile / size) === Math.floor(p.tile / size) || t.tile % size === p.tile % size))) return true;
        return false;
      })) continue;
      people.sort((a, b) => a.tile - b.tile).forEach((p, i) => p.address = i + 1);
      const romantic = people.find(p => p.realRole === 'Romantic');
      if (romantic) {
        const casanova = people.find(p => p.realRole === 'Casanova');
        const lovers = people.filter(t => t !== romantic && isInnocent(t) && dist(romantic.tile, t.tile) === 1 && (!casanova || near(casanova.tile, t.tile)));
        if (!lovers.length) continue;
        romantic.targets.Romantic = pick(lovers).address;
      }
      // The actual board is settled before decoys; candidates never allocate locations.
      const candidates = [...ids];
      for (const group of groups) {
        const options = shuffle(pool.filter(r => r.group === group && !ids.includes(r.id)));
        if (options.length < config.surplus[group]) throw new Error(`办公室身份池不足：${group}。没有截断候选。`);
        candidates.push(...options.slice(0, config.surplus[group]).map(r => r.id));
      }
      if (candidates.includes('Good Cop') !== candidates.includes('Bad Cop')) {
        const missing = candidates.includes('Good Cop') ? 'Bad Cop' : 'Good Cop';
        const index = candidates.findIndex(id => !ids.includes(id) && byId[id].group === byId[missing].group);
        if (index < 0) continue;
        candidates[index] = missing;
      }
      const absentGood = candidates.filter(id => !ids.includes(id) && canDisguiseAs(byId[id]) && byId[id].group === 'Innocent');
      if (!absentGood.length || !chosen.some(r => canDisguiseAs(r) && r.group === 'Innocent')) continue;
      for (const p of people) {
        const r = byId[p.realRole];
        if (!r.disguise || ['underling', 'evil-guise'].includes(r.disguise)) continue;
        if (r.disguise === 'cop') { p.appearance = 'Good Cop'; continue; }
        let options = candidates.filter(id => canDisguiseAs(byId[id]));
        if (r.disguise === 'present') options = options.filter(id => ids.includes(id) && (r.id !== 'Copycat' || id !== 'Milkman') && (r.id !== 'Jinx' || byId[id].group === 'Innocent'));
        if (r.disguise === 'absent') options = options.filter(id => !ids.includes(id) && (!['Drunkard', 'Sawbones'].includes(r.id) || byId[id].group === 'Innocent'));
        if (r.disguise === 'ability') options = options.filter(id => byId[id].targets && !['Mythomaniac', 'Alerter'].includes(id));
        if (!options.length) break;
        p.appearance = pick(options);
      }
      if (people.some(p => byId[p.realRole].disguise && p.appearance === p.realRole && !['Wannabe', 'Plant'].includes(p.realRole))) continue;
      const plant = people.find(p => p.realRole === 'Plant');
      if (plant) { const options = people.filter(p => p.alignment === 'evil' && p.appearance !== p.realRole); if (!options.length) continue; plant.appearance = pick(options).appearance; }
      const wannabe = people.find(p => p.realRole === 'Wannabe');
      if (wannabe) { const t = pick(people.filter(p => byId[p.realRole].group === 'Underling')); if (!t) continue; wannabe.appearance = pick(people.filter(p => byId[p.realRole].group === 'Underling')).realRole; wannabe.publicRole = wannabe.appearance; wannabe.publicRevealed = true; wannabe.targets.Wannabe = t.address; }
      const barkeep = people.find(p => p.realRole === 'Barkeep');
      if (barkeep) { const drunk = people.find(p => p.realRole === 'Drunkard')!; const before = pick(absentGood);
        // Reserve one Meddler slot for the Barkeep's setup transformation, rather than adding a person.
        drunk.realRole = before; drunk.appearance = before; drunk.lying = false;
        barkeep.targets.Barkeep = drunk.address;
        drunk.effects!.push({ kind: 'identity', hour: 0, source: barkeep.address, sourceRole: barkeep.realRole, sourceAppearance: barkeep.appearance, from: before, to: 'Drunkard' });
        drunk.realRole = 'Drunkard'; drunk.lying = true; drunk.detectedRole = 'Drunkard'; drunk.detectedGroup = 'Meddler'; }
      let validRomantics = true;
      for (const p of people.filter(p => p.appearance === 'Romantic' && !p.lying)) {
        const casanova = people.find(t => t.realRole === 'Casanova');
        const lovers = people.filter(t => t !== p && isInnocent(t) && dist(p.tile, t.tile) === 1 && (!casanova || near(casanova.tile, t.tile)));
        if (!lovers.length) { validRomantics = false; break; }
        p.targets.Romantic ??= pick(lovers).address;
      }
      if (!validRomantics || !validOfficeLayout(people, candidates, crimeTile, clockTile)) continue;
      for (const p of people) if (p.appearance !== p.realRole) p.effects!.push({ kind: 'appearance', hour: 0, source: p.address, sourceRole: p.realRole, sourceAppearance: p.appearance, from: p.realRole, to: p.appearance });
      validateCounts(actual, countGroups(candidates, id => byId[id].group), resolved);
      return { people, candidates: shuffle(candidates), crimeTile, clockTile, bloodTile, difficulty: resolved };
    }
  }
  // Preserve all previously successful seeds. At the budget ceiling three
  // distinct underlings cannot all have zero premium. Relax one quota only
  // after exhaustion, then enforce the same budget, layout and decoy rules.
  // The sum strictly decreases; never remove the last underling or meddler.
  const c = config.counts;
  const slot = c.Meddler > 1 ? 'Meddler' : c.Underling > 1 ? 'Underling' : c.Traitor > 0 ? 'Traitor' : null;
  if (slot) {
    const counts = Object.freeze({ ...c, [slot]: c[slot] - 1 });
    return generate({ ...config, counts }, random);
  }
  throw new Error('无法在有限办公室身份池中满足本档结构约束，请换一个案件种子。未生成不合规案件。');
}
