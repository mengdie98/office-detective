import type { Game, Person } from './engine';
import { name, groupNames, byId } from './roles';
import type { EffectRecord } from './provenance';

const esc = (value: unknown) => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const labels = { taint: '玷污', obscure: '遮蔽', alignment: '阵营变化', appearance: '呈现变化', identity: '身份变化', death: '死亡', arrest: '被捕' };
function source(e: EffectRecord) {
  return e.legacy || e.source === null ? '来源未知（旧记录未保存或无角色来源）' : `#${e.source} ${esc(name(e.sourceRole ?? '未知身份'))}${e.sourceAppearance && e.sourceAppearance !== e.sourceRole ? `（当时呈现：${esc(name(e.sourceAppearance))}）` : ''}`;
}
function eventText(e: EffectRecord) {
  const value = (s: string) => s === 'good' ? '善良' : s === 'evil' ? '邪恶' : name(s);
  return `${e.legacy ? '旧档已存在，开始时间未知' : `${e.hour}小时`} · ${labels[e.kind]} · ${source(e)}${e.from !== undefined ? ` · ${esc(value(e.from))} → ${esc(value(e.to ?? ''))}` : ''}${e.kind === 'taint' || e.kind === 'obscure' ? e.endedAt === undefined ? ' · 当前有效' : ` · 已于${e.endedAt}小时解除` : ''}`;
}
function statusSources(p: Person, kind: 'taint' | 'obscure', active: boolean) {
  if (!active) return '当前未' + labels[kind];
  const events = p.effects?.filter(e => e.kind === kind && e.endedAt === undefined) ?? [];
  return `当前被${labels[kind]}：${events.length ? events.map(source).join('；') : '来源未知（旧档未记录）'}`;
}
export function renderReview(g: Game): string {
  // Single hard gate for all truth/provenance markup, including aria and collapsed content.
  if (g.status === 'playing') return '';
  return `<section class="case-review" aria-label="终局完整复盘"><h2>终局完整复盘</h2><p>以下为真实状态。来源按发生时记录；已解除效果与历史证词不会回写。</p>${g.people.map(p => {
    const outgoing = g.people.flatMap(t => (t.effects ?? []).filter(e => e.source === p.address && !e.legacy && (e.kind === 'taint' || e.kind === 'obscure')).map(e => `<li>对 #${t.address} ${esc(name(t.realRole))}：${eventText(e)}</li>`));
    const history = p.effects?.map(e => `<li>${eventText(e)}</li>`).join('') ?? '';
    const statements = p.snapshots.length ? p.snapshots.map(s => `<li><p>${s.hour}小时 · ${esc(s.kind)} · 当时呈现：${esc(name(s.originalAppearance ?? (s.appearance || '旧档未记录')))}</p><p>玩家可见：${esc(s.text)}</p><p>原始证词：${esc(s.originalText ?? (s.appearance ? s.text : '旧档未保存原文，无法还原'))}</p>${s.originalText !== undefined && s.text !== s.originalText ? `<p>当时遮蔽来源：${s.obscuredBy?.length ? s.obscuredBy.map(a => `#${a}`).join('、') : '未知'}</p>` : ''}</li>`).join('') : `<li>${p.investigated ? '已调查，无已生成证词' : '未调查，无已生成证词'}</li>`;
    return `<details class="review-person"><summary>#${p.address} ${esc(name(p.realRole))} · ${p.dead ? '死亡' : p.arrested ? '被捕' : '存活自由'}</summary><dl><dt>真实身份 / 分类</dt><dd>${esc(name(p.realRole))} / ${groupNames[byId[p.realRole].group]}</dd><dt>当前呈现 / 公开宣称</dt><dd>${esc(name(p.appearance))} / ${p.publicRole ? esc(name(p.publicRole)) : '无'}</dd><dt>当前阵营 / 检测阵营</dt><dd>${p.alignment === 'good' ? '善良' : '邪恶'} / ${p.detectedAlignment === 'good' ? '善良' : '邪恶'}</dd><dt>说谎与玷污</dt><dd>${p.lying ? '固有说谎' : '无固有说谎'}；${statusSources(p, 'taint', !!p.taintSources.length)}${p.realRole === 'Wannabe' ? '；冒牌货的伪装能力视为玷污（不是外来源玷污）' : ''}</dd><dt>遮蔽</dt><dd>${statusSources(p, 'obscure', !!p.obscured)}</dd><dt>调查 / 生死 / 逮捕</dt><dd>${p.investigated ? '已调查' : '未调查'} / ${p.dead ? '死亡' : '存活'} / ${p.arrested ? '被捕' : '未捕'}</dd></dl><h3>自身施加的玷污与遮蔽</h3><ul>${outgoing.join('') || `<li>${p.effects ? '没有已记录的施加效果' : '旧档来源历史未知'}</li>`}</ul><details><summary>状态来源与已解除历史</summary><ul>${history || '<li>没有已记录的变更；旧档未记录部分无法还原。</li>'}</ul></details><details><summary>全部证词与遮蔽前原文（${p.snapshots.length}）</summary><ol>${statements}</ol></details></details>`;
  }).join('')}</section>`;
}
