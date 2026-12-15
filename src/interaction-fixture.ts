// Fixed manual browser regression case; never loaded by the production entry point.
import type { Game, Person } from './engine';
import { byId, initialAlignment } from './roles';
import { countGroups } from './difficulty';

export function interactionFixture(): Game {
  const ids = ['Wannabe', 'Conman', 'Mobster', 'Tailor', 'Partner', 'Priest', 'Strangler', 'Critic'];
  const people = ids.map((id, i): Person => ({
    address: i + 1, tile: i, boardSize: 3, realRole: id, appearance: id,
    alignment: initialAlignment(byId[id]), detectedRole: id, detectedGroup: byId[id].group,
    detectedAlignment: initialAlignment(byId[id]), lying: byId[id].lies,
    taintSources: [], dead: false, arrested: false, investigated: false, revealed: false,
    publicRevealed: false, spent: [], snapshots: [], targets: {}, libraryRead: [],
  }));
  Object.assign(people[0], { appearance: 'Mobster', publicRole: 'Mobster', publicRevealed: true, targets: { Wannabe: 2 } });
  Object.assign(people[1], { appearance: 'Priest', revealed: true });
  Object.assign(people[2], { appearance: 'Priest' });
  Object.assign(people[4], { investigated: true, investigatedAt: 0 });
  Object.assign(people[6], { appearance: 'Tailor', revealed: true });
  people[6].snapshots.push({ hour: 0, kind: '测试隐藏快照', text: '此内容未开门不得显示', appearance: 'Strangler' });
  Object.assign(people[7], { appearance: 'Priest' });
  return {
    version: 3, reputationRules: 1, stageEntryReputation: 6, seed: 'MANUAL-UI-V5', rng: 1,
    boardSize: 3, difficulty: null, campaign: null, initialStats: countGroups(ids, id => byId[id].group),
    clockTile: null, bloodTile: null, clockSchedule: [], clockRings: [], hour: 0, reputation: 6,
    people, crimeTile: 8, candidates: ids, notes: {}, status: 'playing', verdict: '',
    judgeLock: false, judgeChance: .3, judgeLast: -100,
    log: [{ hour: 0, text: '#2 开局揭露为 诈骗犯。' }],
  };
}
