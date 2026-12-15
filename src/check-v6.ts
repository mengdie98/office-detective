// Limited, named regression scenarios. No playthroughs or solution search.
import { newGame, dispatch, restoreSave, type Game, type Person } from './engine';
import { byId, roles, initialAlignment } from './roles';
import { officeInitialize } from './office-engine';
import { obscure, syncTaint } from './provenance';
import { renderReview } from './review';
import { validOfficeLayout } from './constraints';
import { roleThreat, underlingThreat, weightedUnderlings } from './threat';
import { countGroups } from './difficulty';
import { visibleLog, visibleRole } from './presentation';
let checks = 0;
function check(test: unknown, label: string): asserts test { if (!test) throw new Error(label); checks++; }
const base = newGame('v6-named-tests', 0);
function fixture(ids: string[]): Game {
  const g = structuredClone(base);
  Object.assign(g, { campaign: null, difficulty: null, boardSize: 4, crimeTile: 15, clockTile: null, bloodTile: null, clockSchedule: [], clockRings: [], hour: 0, reputation: 6, rng: 0, log: [], judgeLock: false, status: 'playing', verdict: '' });
  g.people = ids.map((id, i): Person => ({ address: i + 1, tile: i, boardSize: 4, realRole: id, appearance: id, alignment: initialAlignment(byId[id]), detectedRole: id, detectedGroup: byId[id].group, detectedAlignment: initialAlignment(byId[id]), lying: byId[id].lies, taintSources: [], dead: false, arrested: false, investigated: false, revealed: false, publicRevealed: false, spent: [], snapshots: [], targets: {}, libraryRead: [], effects: [] }));
  g.candidates = [...new Set([...ids, 'Priest', 'Mathematician'])]; g.initialStats = countGroups(ids, id => byId[id].group);
  return g;
}
function investigate(g: Game, address: number) { const r = dispatch(g, { type: 'investigate', address }); check(!r.error, 'legal investigation accepted'); return r.game; }
for (const blocker of ['Wanderer', 'Fugitive', 'Hermit', 'Landlord', 'Travel Agent', 'Judge']) {
  let g = fixture(['Priest', 'Private Eye', 'Mobster', 'Maid', blocker]);
  g.hour = 9; g.clockTile = 14; g.clockSchedule = [10];
  const p = g.people[0], b = g.people[4];
  if (blocker === 'Wanderer' || blocker === 'Fugitive') { p.appearance = blocker; p.realRole = blocker; }
  if (blocker === 'Hermit') { p.appearance = 'Hermit'; g.people[2].tile = 4; g.people[2].investigated = true; }
  if (blocker === 'Landlord') b.targets.Landlord = 1;
  if (blocker === 'Travel Agent') for (const t of g.people.slice(1)) t.investigated = true;
  if (blocker === 'Judge') g.judgeLock = true;
  g = investigate(g, 1);
  check(g.hour === 11 && !g.people[0].investigated && !g.people[0].snapshots.length && !g.people[0].arrested, blocker + ': time without target effects');
  check(g.clockRings.includes(10) && g.people[1].snapshots.some(s => s.hour === 10) && g.people[3].targets.maidPending === 1, blocker + ': real hourly effects');
  check(g.log[0].text === '无法调查 #1' && !g.log.some(e => /门没有打开|未消耗|隐士|房东/.test(e.text)), blocker + ': private neutral failure');
}
let g = fixture(['Chatter Box', 'Landlord', 'Mobster']); g.people[1].targets.Landlord = 1;
g = investigate(g, 1); check(g.hour === 5 && !g.people[0].investigated, 'blocked chatter uses normal five-hour rule');
g = fixture(['Scoundrel', 'Mobster', 'Milkman']); g.hour = 23; g.judgeLock = true;
let result = dispatch(g, { type: 'arrest', address: 1 });
check(!result.error && result.game.hour === 24 && !result.game.people[0].arrested && !result.game.people[0].revealed && result.game.reputation === 6, 'blocked arrest costs one without arrest effects');
check(result.game.people[2].alignment === 'evil' && !result.game.judgeLock && result.game.log[0].text === '无法逮捕 #1', 'blocked arrest ticks and releases judge');
g = fixture(['Wanderer', 'Fearmonger']); g.hour = 29; g.clockTile = 14; g.clockRings = [6, 12, 18, 24]; g.clockSchedule = [30];
g = investigate(g, 1); check(g.status === 'lost' && g.reputation === 0 && g.hour === 31, 'blocked action settles timed failure after full cost');
g = fixture(['Wanderer', 'Mobster', 'Sniper']); g.hour = 0; g.clockTile = 14; g.clockSchedule = [1, 2]; g.people[2].tile = 4; g.people[1].tile = 3;
g = investigate(g, 1); check(g.clockRings.length === 2, 'all blocked hours tick even if target dies');
for (const invalid of ['none', 'investigated', 'dead', 'arrested', 'ended']) {
  g = fixture(['Priest', 'Mobster']);
  if (invalid === 'ended') g.status = 'lost';
  else if (invalid !== 'none') g.people[0][invalid as 'investigated' | 'dead' | 'arrested'] = true;
  const before = JSON.stringify(g); result = dispatch(g, { type: 'investigate', address: invalid === 'none' ? 999 : 1 });
  check(!!result.error && result.game === g && JSON.stringify(g) === before, 'invalid UI does not advance: ' + invalid);
}
const offsets = new Set<number>();
for (const sum of [0, 1, 2, 3, 4, 5, 9]) for (const mode of ['lie', 'taint', 'disguise']) for (const rng of [0, 5]) {
  g = fixture(['Mathematician', 'Poisoner', 'Mobster']); g.rng = rng;
  g.people.forEach(p => p.detectedAlignment = 'good');
  // A fixed address sum exercises the announcement input, before tick refresh.
  if (sum) { g.people[2].address = sum; g.people[2].detectedAlignment = 'evil'; }
  if (mode === 'lie') g.people[0].lying = true;
  if (mode === 'taint') { g.people[1].targets.Poisoner = 1; g.people[0].taintSources = [2]; }
  if (mode === 'disguise') { g.people[0].realRole = 'Mobster'; g.people[0].lying = true; }
  // officeInvestigate refreshes detection: use a single evil at the requested address.
  g.people.forEach(p => { p.alignment = 'good'; });
  if (sum) g.people[2].alignment = 'evil';
  g = investigate(g, 1);
  const n = Number(g.people[0].snapshots[0].text.match(/是 (-?\d+)/)?.[1]);
  check(n >= 0 && [-4, -3, -2, -1, 1, 2, 3, 4].includes(n - sum), `math ${sum}/${mode}/${rng}`);
  if (sum >= 4) offsets.add(n - sum);
}
check([...offsets].some(d => d < 0) && [...offsets].some(d => d > 0), 'legal positive and negative offsets exercised');
g = fixture(['Mathematician', 'Mobster']); g.people[0].snapshots.push({ hour: 0, kind: '调查声明', text: '我算出的邪恶地址之和是 -2。', appearance: 'Mathematician' });
let restored = restoreSave(g)!;
check(restored.people[0].snapshots[0].text.includes('-2') && restored.rng === g.rng, 'old negative testimony preserved, not fabricated');

// Multiple taint sources, persistent obscuring, release and copied effects.
g = fixture(['Priest', 'Poisoner', 'Idol', 'Spectre', 'Mobster']);
g.people[1].targets.Poisoner = 1; g.people[2].tile = 4; g.people[4].tile = 5; obscure(g, g.people[0], g.people[3]);
g = investigate(g, 1);
check(g.people[0].effects?.filter(e => e.kind === 'taint' && e.endedAt === undefined).length === 2, 'two distinct taint sources');
const snapshot = JSON.stringify(g.people[0].snapshots);
check(g.people[0].snapshots[0].text !== g.people[0].snapshots[0].originalText && g.people[0].snapshots[0].obscuredBy?.[0] === 4, 'original and obscured text plus cause stored');
check(renderReview(g) === '' && visibleRole(g, g.people[0]) === null && !visibleLog(g).some(e => e.text.includes(g.people[0].snapshots[0].originalText!)), 'no provenance or original text rendered before ending');
g = dispatch(g, { type: 'arrest', address: 2 }).game;
check(g.people[0].effects?.some(e => e.kind === 'taint' && e.source === 2 && e.endedAt !== undefined) && g.people[0].taintSources.includes(3), 'source arrest ends only its own taint');
g = dispatch(g, { type: 'arrest', address: 4 }).game;
check(g.people[0].obscured && g.people[0].effects?.some(e => e.kind === 'obscure' && e.source === 4 && e.endedAt === undefined), 'spectre obscure persists after arrest');
g = dispatch(g, { type: 'close' }).game;
check(g.status === 'lost' && renderReview(g).includes('原始证词') && renderReview(g).includes('已于') && renderReview(g).includes('未调查，无已生成证词'), 'actual failure review includes raw testimony and release history');
check(JSON.stringify(g.people[0].snapshots) === snapshot, 'review never rewrites or generates testimony');
restored = restoreSave(g)!; check(JSON.stringify(restored.people[0].effects) === JSON.stringify(g.people[0].effects), 'provenance roundtrip');
g = fixture(['Priest', 'Poisoner']); delete g.people[0].effects; g.people[0].taintSources = [2]; g.people[1].targets.Poisoner = 1;
const old = JSON.stringify(g); restored = restoreSave(g)!; check(JSON.stringify(g) === old && !restored.people[0].effects, 'old saves not changed on read');
g = investigate(restored, 1); g = dispatch(g, { type: 'close' }).game;
check(g.people[0].effects?.filter(e => e.kind === 'taint').every(e => e.legacy) && renderReview(g).includes('来源未知'), 'legacy cause stays unknown, not reconstructed');
g = fixture(['Good Cop', 'Mobster']); g.people[0].investigated = true;
g = dispatch(g, { type: 'ability', address: 1, targets: [2] }).game;
check(g.status === 'won' && renderReview(g).includes('终局完整复盘') && g.people[1].effects?.some(e => e.kind === 'alignment' && e.source === 1), 'successful ending records conversion cause');
g = fixture(['Doppelganger', 'Tailor', 'Mobster']); g.people[0].investigated = true; g.people[1].investigated = true;
g = dispatch(g, { type: 'ability', address: 1, targets: [2] }).game;
check(g.people[0].effects?.some(e => e.kind === 'appearance' && e.source === 2 && e.from === 'Doppelganger' && e.to === 'Tailor'), 'copy appearance keeps source and old identity');
g.people[0].taintSources = [2]; syncTaint(g); g.people[0].taintSources = []; syncTaint(g);
check(g.people[0].effects?.some(e => e.kind === 'taint' && e.endedAt !== undefined), 'explicit effect release tracked');

// Distinguish true roles from merely suspected/disguised roles.
g = fixture(['Gentleman', 'Tailor', 'Good Cop', 'Bad Cop']); g.people[0].tile = 0; g.people[1].tile = 1;
check(validOfficeLayout(g.people, g.candidates, 15, 14), 'real ability neighbor and real cop pair accepted');
g.people[1].tile = 5; g.people[2].tile = 7;
check(!validOfficeLayout(g.people, g.candidates, 15, 14), 'diagonal ability neighbor rejected');
g.people[1].tile = 1; g.people[1].realRole = 'Mobster';
check(!validOfficeLayout(g.people, g.candidates, 15, 14), 'ability disguise is not true innocent');
g = fixture(['Good Cop', 'Mobster']); g.people[1].appearance = 'Bad Cop'; g.candidates.push('Bad Cop');
check(!validOfficeLayout(g.people, g.candidates, 15, null), 'suspected or disguised bad cop cannot satisfy actual pairing');
g = fixture(['Bad Cop', 'Copycat']); g.people[1].appearance = 'Good Cop'; g.candidates.push('Good Cop');
check(!validOfficeLayout(g.people, g.candidates, 15, null), 'reverse actual pairing enforced');
check(roles.filter(r => r.group === 'Underling').every(r => Number.isFinite(underlingThreat[r.id])), 'every office underling has explicit correction');
check(roleThreat('Poisoner') > roleThreat('Mobster') && roleThreat('Idol') === 8, 'taint premium and unchanged traitor weight');
const pool = [byId.Mobster, byId.Poisoner];
check(weightedUnderlings(pool, 1, 0, 1, () => .6)[0].id === 'Mobster' && weightedUnderlings(pool, 1, 10, 1, () => .6)[0].id === 'Poisoner', 'same draw selects lower threat at low difficulty');
// Repeated blocked attempts and invalid arrests never accidentally reveal targets.
g = fixture(['Wanderer', 'Jinx', 'Maid', 'Mobster']);
g.people[1].targets.jinxPending = 1; g.people[2].targets.maidPending = 1;
for (let i = 1; i <= 2; i++) {
  g = investigate(g, 1);
  check(g.hour === i * 2 && !g.people[0].obscured && !g.people[0].snapshots.length, 'blocked attempt has no investigation side effects');
  check(g.people[1].targets.jinxPending === 1 && g.people[2].targets.maidPending === 1, 'blocked attempt preserves pending investigation triggers');
}
for (const invalid of ['none', 'dead', 'arrested', 'ended']) {
  g = fixture(['Priest', 'Mobster']);
  if (invalid === 'ended') g.status = 'won';
  else if (invalid !== 'none') g.people[0][invalid as 'dead' | 'arrested'] = true;
  const before = JSON.stringify(g); result = dispatch(g, { type: 'arrest', address: invalid === 'none' ? 999 : 1 });
  check(!!result.error && result.game === g && JSON.stringify(g) === before, 'invalid arrest unchanged: ' + invalid);
}
g = fixture(['Priest', 'Spectre', 'Jinx', 'Mobster']);
g.people[2].targets.jinxPending = 1; obscure(g, g.people[0], g.people[1]);
g = investigate(g, 1);
check(g.people[0].snapshots[0].obscuredBy?.join(',') === '2,3', 'multiple obscure sources recorded on same testimony');
g.people[0].snapshots.push({ hour: 2, kind: '<unsafe>', text: '▪ 123', appearance: '', originalText: '<img src=x onerror=alert(1)> 123', originalAppearance: 'Priest', obscuredBy: [2] });
check(renderReview(g) === '', 'even malicious raw testimony absent before ending');
g.status = 'lost';
check(renderReview(g).includes('&lt;img') && !renderReview(g).includes('<img'), 'raw testimony escaped in ending review');
delete g.people[0].snapshots[0].originalText;
check(renderReview(g).includes('旧档未保存原文，无法还原'), 'legacy obscured statement is not guessed');
g = fixture(['Mathematician', 'Poisoner', 'Mobster']); g.people[0].lying = true; g.people[0].taintSources = [2]; g.people[1].targets.Poisoner = 1;
g = investigate(g, 1);
check(g.people[0].taintSources.includes(2) && [-4, -3, -2, -1, 1, 2, 3, 4].includes(Number(g.people[0].snapshots[0].text.match(/是 (\d+)/)?.[1]) - 5), 'lying and taint do not cancel or double the math offset');
console.log(JSON.stringify({ checks, result: 'PASS', scope: 'named v6 scenarios only' }));
