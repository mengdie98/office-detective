import type { Game, Person } from './engine';

export type EffectKind = 'taint' | 'obscure' | 'alignment' | 'appearance' | 'identity' | 'death' | 'arrest';
export interface EffectRecord {
  kind: EffectKind; hour: number; source: number | null; sourceRole?: string;
  sourceAppearance?: string; from?: string; to?: string; endedAt?: number; legacy?: boolean;
}
export function record(g: Game, target: Person, kind: EffectKind, source?: Person, from?: string, to?: string) {
  const event: EffectRecord = { kind, hour: g.hour, source: source?.address ?? null,
    sourceRole: source?.realRole, sourceAppearance: source?.appearance, from, to };
  (target.effects ??= []).push(event);
  return event;
}
export function obscure(g: Game, target: Person, source: Person) {
  if (!target.effects?.some(e => e.kind === 'obscure' && e.source === source.address && e.endedAt === undefined)) record(g, target, 'obscure', source);
  target.obscured = true;
}
export function changeAlignment(g: Game, target: Person, value: Person['alignment'], source: Person) {
  if (target.alignment !== value) record(g, target, 'alignment', source, target.alignment, value);
  target.alignment = value;
}
// Compare only with recorded state, never infer historical causation from a final board.
export function syncTaint(g: Game) {
  for (const p of g.people) {
    const events = p.effects ??= [];
    const sources = [...new Set(p.taintSources)];
    for (const e of events) if (e.kind === 'taint' && e.endedAt === undefined && (e.source === null ? !sources.length : !sources.includes(e.source))) e.endedAt = g.hour;
    for (const address of sources) if (!events.some(e => e.kind === 'taint' && e.source === address && e.endedAt === undefined)) {
      const source = g.people.find(t => t.address === address);
      record(g, p, 'taint', source);
    }
  }
}
// Old saves keep their statements and source arrays byte-for-byte in memory; unknown
// history is explicit. New events can be recorded without backdating old causes.
export function beginTracking(g: Game) {
  for (const p of g.people) if (!p.effects) {
    p.effects = [];
    for (const kind of ['taint', 'obscure'] as const) if (kind === 'taint' ? p.taintSources.length : p.obscured) {
      const sources = kind === 'taint' ? [...new Set(p.taintSources)] : [null];
      for (const address of sources) {
        const e = record(g, p, kind); e.source = address; e.legacy = true;
      }
    }
  }
}
