// Bounded, explicit rule regression cases; not a solver or an automatic playthrough.
import { newGame, nextStage, retryStage, restoreSave, dispatch, type Game, type Person, type Action } from './engine';
import { officeInitialize, officeRefresh, officeClose, reputationStatus } from './office-engine';
import { reputationTier, reputationLabels } from './reputation';
import { byId, roles, initialAlignment } from './roles';
import { visibleRole, visibleClass, visibleTitle, visibleLog, canReadStatements, sortRolesForDisplay } from './presentation';
import { abilityAvailable } from './engine';
import { countGroups } from './difficulty';

let checks = 0;
function check(ok: unknown, label: string): asserts ok { if (!ok) throw new Error(label); checks++; }
const base = newGame('rule-regression-v4', 5);
function fixture(ids: string[], rep = 6): Game {
  const g = structuredClone(base);
  g.campaign = null; g.difficulty = null; g.boardSize = 4; g.crimeTile = 15;
  g.clockTile = null; g.bloodTile = null; g.clockSchedule = []; g.clockRings = [];
  g.hour = 0; g.reputation = rep; g.stageEntryReputation = Math.max(1, rep); g.log = []; g.rng = 0;
  g.people = ids.map((id, i): Person => ({ address: i + 1, tile: i, boardSize: 4, realRole: id, appearance: id,
    alignment: initialAlignment(byId[id]), detectedRole: id, detectedGroup: byId[id].group, detectedAlignment: initialAlignment(byId[id]),
    lying: byId[id].lies, taintSources: [], dead: false, arrested: false, investigated: false, revealed: false, publicRevealed: false,
    spent: [], snapshots: [], targets: {}, libraryRead: [] }));
  g.candidates = [...new Set([...ids, 'Priest', 'Mobster', 'Critic'])];
  g.initialStats = countGroups(ids, id => byId[id].group);
  return g;
}
function act(g: Game, action: Action) { const r = dispatch(g, action); check(!r.error, `action ${JSON.stringify(action)}: ${r.error}`); return r.game; }
function text(g: Game, address = 1) { return g.people[address - 1].snapshots.map(s => s.text).join('\n'); }
function context(g: Game) {
  const c = {
    random: () => 0, pick: <T>(xs: T[]) => xs[0], shuffle: <T>(xs: T[]) => [...xs],
    log: (s: string) => { g.log.push({ hour: g.hour, text: s }); }, say: () => {},
    kill: (p: Person) => { p.dead = true; },
    distance: (a: Person, b: Person) => Math.abs(a.tile % 4 - b.tile % 4) + Math.abs(Math.floor(a.tile / 4) - Math.floor(b.tile / 4)),
    near: (a: Person, b: Person) => Math.abs(a.tile % 4 - b.tile % 4) + Math.abs(Math.floor(a.tile / 4) - Math.floor(b.tile / 4)) === 1,
    bad: (p: Person) => p.lying || p.taintSources.length > 0,
    refresh: () => officeRefresh(g, c), announce: () => {}, copy: () => {},
  };
  return c;
}
check(roles.length === 81, '81 office identities');
check(base.reputation === 6, 'new round starts at six');
for (const rep of [1, 2, 3, 4, 5, 6]) {
  const tier = rep <= 2 ? 'poor' : rep <= 4 ? 'good' : 'excellent';
  check(reputationTier(rep) === tier, `tier ${rep}`);
  let g = fixture(['Journalist', 'Mobster'], rep);
  g = act(g, { type: 'investigate', address: 1 });
  check(text(g).includes(reputationLabels[tier]), `journalist ${rep}`);
  g = fixture(['Journalist', 'Mobster'], rep); g.people[0].lying = true;
  g = act(g, { type: 'investigate', address: 1 });
  check(!text(g).includes(reputationLabels[tier]), `lying journalist ${rep}`);
  g = act(fixture(['Skeptic', 'Mobster'], rep), { type: 'investigate', address: 1 });
  check(text(g).includes('不值得信任') === (tier === 'poor'), `skeptic ${rep}`);
  g = act(fixture(['Sawbones', 'Priest', 'Mobster'], rep), { type: 'investigate', address: 1 });
  check(g.people.some(p => p.dead) === (tier !== 'good'), `sawbones ${rep}`);
  g = fixture(['Detractor', 'Priest', 'Therapist', 'Critic'], rep); g.people[3].dead = true;
  officeInitialize(g, context(g));
  check(g.people[1].taintSources.length > 0 === (tier === 'good'), `adjacent detractor ${rep}`);
  check(g.people[2].taintSources.length > 0 === (tier === 'excellent'), `distant detractor ${rep}`);
  g = fixture(['Journalist', 'Critic'], rep);
  check(reputationStatus(g) === 'poor', `critic detection ${rep}`);
  g = act(g, { type: 'investigate', address: 1 }); check(text(g).includes('糟糕'), `critic journalist ${rep}`);
  g.people[1].arrested = true; check(reputationStatus(g) === tier, `arrested critic ${rep}`);
  g.people[1].arrested = false; g.people[1].taintSources = [1]; check(reputationStatus(g) === tier, `tainted critic ${rep}`);
  g = fixture(['Detractor', 'Priest', 'Therapist', 'Critic'], rep); officeInitialize(g, context(g));
  check(!g.people.some(p => p.taintSources.length), `critic suppresses detractor ${rep}`);
}
check(reputationTier(0) === 'failed' && reputationStatus(fixture(['Critic'], 0)) === 'failed', 'zero outranks critic');
let g = act(fixture(['Priest', 'Critic']), { type: 'arrest', address: 1 }); check(g.reputation === 2, 'critic doubles loss');
g = act(fixture(['Youngster', 'Critic']), { type: 'arrest', address: 1 }); check(g.reputation === 0 && g.status === 'lost', 'youngster critic clamp and failure');
g = act(fixture(['Skeptic', 'Critic']), { type: 'investigate', address: 1 }); check(text(g).includes('不值得信任'), 'critic skeptic');
g = act(fixture(['Sawbones', 'Priest', 'Critic'], 4), { type: 'investigate', address: 1 }); check(g.people.some(p => p.dead), 'critic sawbones');

// Settlement, recovery and restore are distinct operations.
for (const rep of [1, 2, 3, 4, 5, 6]) {
  g = fixture(['Publisher', 'Priest', 'Mobster'], rep);
  g.people[0].targets = { Publisher: 2, publisherBonus: 1 };
  g = act(g, { type: 'arrest', address: 3 });
  check(g.status === 'won' && g.reputation === Math.min(6, rep + 1), `publisher ${rep}`);
  const balance = g.reputation; officeClose(g, context(g)); check(g.reputation === balance, 'publisher idempotent');
  g.campaign = { ...base.campaign! }; g.difficulty = { ...base.difficulty! }; // transition uses campaign, not fixture board
  const next = nextStage(g), again = nextStage(g);
  check(next.reputation === Math.min(6, balance + 1), `carry ${rep}`);
  check(JSON.stringify(next) === JSON.stringify(again), 'repeated transition does not stack');
  const restored = restoreSave(next); check(restored?.reputation === next.reputation, 'refresh does not recover');
  let rejected = false; try { nextStage(next); } catch { rejected = true; } check(rejected, 'playing stage cannot advance again');
  next.status = 'lost'; next.reputation = 0;
  check(retryStage(next).reputation === next.stageEntryReputation, 'retry entry balance');
}
g = fixture(['Publisher', 'Priest', 'Mobster'], 0); g.people[0].targets = { Publisher: 2, publisherBonus: 1 };
g = act(g, { type: 'arrest', address: 3 }); check(g.status === 'lost' && g.reputation === 0, 'publisher cannot rescue zero');
g = fixture(['Mobster'], 4); g = act(g, { type: 'arrest', address: 1 });
g.campaign = { ...base.campaign!, stage: base.campaign!.totalStages };
let rejected = false; try { nextStage(g); } catch { rejected = true; }
check(rejected && g.reputation === 4, 'final has no fictitious recovery');
check(!!dispatch(g, { type: 'close' }).error, 'ended settlement cannot repeat');
for (const rep of [-3, 0, 1, 5, 6, 9]) {
  const old = fixture(['Priest', 'Mobster'], rep); delete old.reputationRules; delete old.stageEntryReputation;
  const before = JSON.stringify(old), restored = restoreSave(old);
  check(restored?.reputation === Math.max(0, Math.min(6, rep)), `legacy clamp ${rep}`);
  check(JSON.stringify(old) === before && restored?.rng === old.rng && JSON.stringify(restored.people) === JSON.stringify(old.people), 'migration preserves input, RNG and people');
  check(restoreSave(restored)?.reputation === restored.reputation, 'migration repeat does not award');
}
for (const version of [1, 2]) {
  const old = { ...fixture(['Priest', 'Mobster'], 5), version }; delete old.reputationRules; delete old.stageEntryReputation;
  check(restoreSave(old)?.reputation === 5, `schema ${version} compatibility`);
}

// Nonzero integer offsets within +/-4, filtered before drawing to stay nonnegative.
const offsets = new Set<number>();
for (const rng of [0, 5, 10, 50, 100]) {
  for (const mode of ['truth', 'lie', 'poison', 'both']) {
    g = fixture(['Mathematician', 'Poisoner']); g.rng = rng;
    g.people[0].lying = mode === 'lie' || mode === 'both';
    if (mode === 'poison' || mode === 'both') g.people[1].targets.Poisoner = 1;
    g = act(g, { type: 'investigate', address: 1 });
    const result = Number(text(g).match(/是 (-?\d+)/)?.[1]);
    check(mode === 'truth' ? result === 2 : result >= 0 && [-4, -3, -2, -1, 1, 2, 3, 4].includes(result - 2), `math ${mode} ${rng}`);
    if (mode !== 'truth') offsets.add(result - 2);
  }
}
check(offsets.size > 2 && [...offsets].every(d => d >= -2 && d !== 0 && d <= 4), 'small sums draw varied legal offsets without negative statements');
for (const role of ['Copycat', 'Mobster', 'Conman', 'Preacher']) {
  g = fixture([role, 'Mobster']); g.people[0].appearance = 'Priest';
  if (role === 'Preacher') g.people[0].publicRole = 'Critic';
  g = act(g, { type: 'arrest', address: 1 });
  check(visibleRole(g, g.people[0]) === (role === 'Conman' ? 'Priest' : role === 'Preacher' ? 'Critic' : role), `arrest projection ${role}`);
}
for (const role of ['Conman', 'Preacher']) {
  g = fixture(['Wannabe', role, 'Mobster']);
  g.people[0].appearance = 'Mobster'; g.people[0].publicRole = 'Mobster'; g.people[0].publicRevealed = true; g.people[0].targets.Wannabe = 2;
  g.people[1].appearance = 'Priest'; officeInitialize(g, context(g));
  const initialStats = JSON.stringify(g.initialStats);
  for (const p of g.people.slice(0, 2)) {
    check(visibleRole(g, p) === null && visibleClass(g, p) === '' && visibleTitle(g, p) === '未调查的住户', 'closed door hides internal revelation');
    check(!canReadStatements(g, p) && !abilityAvailable(p), 'closed door hides snapshots and abilities');
  }
  check(g.people[1].revealed && g.log.length === 0, 'internal target reveal emits no public log');
  g.log.push({ hour: 0, text: `#2 开局揭露为 ${byId[role].name}。` });
  check(visibleLog(g).length === 0, 'legacy initialization leak hidden in projection');
  const saved = JSON.stringify(g), restored = restoreSave(g)!;
  check(JSON.stringify(g) === saved && visibleRole(restored, restored.people[0]) === null && visibleLog(restored).length === 0, 'restore preserves bytes without exposing internal reveal');
  g = act(g, { type: 'investigate', address: 1 });
  check(visibleRole(g, g.people[1]) === null, 'investigating wannabe does not open target door');
  g = act(g, { type: 'investigate', address: 2 });
  check(JSON.stringify(g.initialStats) === initialStats, 'investigation preserves initial true counts');
  check(visibleRole(g, g.people[1]) === role && visibleClass(g, g.people[1]) === 'role-underling', `wannabe reveals ${role}`);
  check(visibleRole(g, g.people[0]) === 'Mobster' && visibleClass(g, g.people[0]) === 'role-underling' && g.people[0].alignment === 'good' && byId[g.people[0].realRole].group === 'Meddler', 'wannabe presentation not alignment');
  check(g.people[1].snapshots.length === 0, 'revealed target does not speak disguise');
  g = act(g, { type: 'arrest', address: 2 }); check(visibleRole(g, g.people[1]) === role, 'arrest preserves true reveal');
}
g = fixture(['Mobster', 'Milkman']); g.hour = 23; g = act(g, { type: 'arrest', address: 1 });
check(g.hour === 24 && g.status === 'playing' && g.people[1].alignment === 'evil', 'settle after all hourly events');
g = fixture(['Vigilante', 'Mobster']); g.people[0].investigated = true;
g = act(g, { type: 'ability', address: 1, targets: [2] }); check(g.hour === 0 && g.status === 'won', 'zero-time skill auto-closes');
g = fixture(['Vigilante', 'Watchmaker', 'Mobster']); g.people[0].investigated = true; g.clockTile = 14; g.clockSchedule = [1];
g = act(g, { type: 'ability', address: 1, targets: [3] }); check(g.hour === 0 && g.clockRings.length === 0, 'watchmaker cannot consume skill time');
g = act(g, { type: 'arrest', address: 2 }); check(g.hour === 1 && g.clockRings.length === 1 && g.status === 'won', 'arrest still triggers clock before victory');
g = fixture(['Priest', 'Mobster']); check(!!dispatch(g, { type: 'wait' } as unknown as Action).error, 'wait removed');
g = fixture(['Mobster', 'Preacher', 'Smoker']);
g.people[0].appearance = 'Priest'; g.people[1].appearance = 'Priest'; g.people[1].publicRole = 'Critic';
g = act(g, { type: 'arrest', address: 1 }); check(visibleRole(g, g.people[0]) === 'Priest', 'smoker hides ordinary underling');
g = act(g, { type: 'arrest', address: 2 }); check(visibleRole(g, g.people[1]) === 'Critic', 'preacher exception under smoker');
g = fixture(['Priest', 'Mobster']);
g.people[0].snapshots.push({ hour: 0, kind: '历史', text: '历史证词', appearance: 'Priest' });
const unchanged = JSON.stringify(g), restoredHistory = restoreSave(g)!;
check(JSON.stringify(g) === unchanged && restoredHistory.people[0].snapshots[0].text === '历史证词', 'restore preserves hidden snapshot without regenerating');
check(visibleRole(restoredHistory, restoredHistory.people[0]) === null, 'uninvestigated snapshot does not expose role');
g = fixture(['Publisher', 'Priest', 'Mobster'], 4); g.people[0].targets = { Publisher: 2, publisherBonus: 1 };
g = act(g, { type: 'arrest', address: 3 });
const wonSave = restoreSave(g)!; check(wonSave.reputation === 5 && wonSave.status === 'won' && !!dispatch(wonSave, { type: 'close' }).error, 'won save cannot reaward publisher');
// UI ordering must never reorder the engine's registry/candidate/disguise inputs.
const roleOrder = roles.map(r => r.id).join(',');
const ordered = sortRolesForDisplay(roles);
check(ordered.map(r => r.group).join(',') === ['Innocent', 'Meddler', 'Underling', 'Traitor'].flatMap(group => roles.filter(r => r.group === group).map(r => r.group)).join(','), 'category order blue yellow red purple');
check(roles.map(r => r.id).join(',') === roleOrder, 'registry order untouched');
for (const group of ['Innocent', 'Meddler', 'Underling', 'Traitor']) check(ordered.filter(r => r.group === group).map(r => r.id).join(',') === roles.filter(r => r.group === group).map(r => r.id).join(','), 'stable within category');
g = fixture(['Wannabe', 'Conman', 'Mobster']);
g.people[0].appearance = 'Mobster'; g.people[0].publicRole = 'Mobster'; g.people[0].publicRevealed = true; g.people[0].targets.Wannabe = 2;
g.people[1].appearance = 'Priest'; officeInitialize(g, context(g));
const arrestStats = JSON.stringify(g.initialStats);
g = act(g, { type: 'arrest', address: 2 });
check(visibleRole(g, g.people[1]) === 'Conman' && !g.people[1].investigated, 'direct arrest legally exposes internally revealed conman');
g = act(g, { type: 'arrest', address: 1 });
check(visibleRole(g, g.people[0]) === 'Wannabe' && visibleClass(g, g.people[0]) === 'role-meddler', 'arrest exposes true wannabe');
check(JSON.stringify(g.initialStats) === arrestStats, 'arrest preserves initial true counts');
g = fixture(['Partner', 'Mobster']); g.people[0].investigated = true; g.people[0].investigatedAt = 0;
check(visibleRole(g, g.people[0]) === 'Partner', 'initially investigated partner stays visible');
g = fixture(['Tailor', 'Mobster']); g.people[0].revealed = true;
check(!abilityAvailable(g.people[0]), 'internal reveal cannot expose active skill');
g.people[0].snapshots.push({ hour: 0, kind: '历史', text: '秘密', appearance: 'Strangler' });
check(!canReadStatements(g, g.people[0]), 'internal reveal cannot expose hidden snapshot');
g = fixture(['Plant', 'Mobster']); g.hour = 18; g.people[0].revealed = true;
check(visibleRole(restoreSave(g)!, restoreSave(g)!.people[0]) === null, 'legacy timed revelation cannot expose a closed-door Plant');
console.log(JSON.stringify({ checks, result: 'PASS', scope: 'explicit rule cases only; no automated rounds or solvability search' }, null, 2));
