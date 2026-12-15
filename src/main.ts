import './style.css';
import { specialRule } from './constraints';
import { renderReview } from './review';
import { roles, byId, name, groupNames, type Group } from './roles';
import { newGame, nextStage, retryStage, dispatch, abilityAvailable, skillRole, restoreSave, type Game, type Action, type Person } from './engine';

import { visibleRole, visibleTitle, visibleClass, canReadStatements, visibleLog, sortRolesForDisplay, judgeNotice } from './presentation';
import { active } from './office-engine';
import { MAX_REPUTATION, reputationTier, reputationLabels } from './reputation';
import { groups } from './roles';

const app = document.querySelector<HTMLDivElement>('#app')!;
const storageKey = 'fog-city-office-v1';
let game: Game = newGame(randomSeed());
let selected: number | 'crime' | null = null;
let targets: number[] = [];
let selectingTargets = false;
let chosenLevel = 0;
let chosenRole = '';
let chosenLocation: number | null = null;
let message = '点「查看」读档案，不耗时。控制所有当前邪恶者即可破案。';
const compact = window.matchMedia('(max-width: 980px)');
const views = { map: '地图', dossier: '档案', codex: '资料', log: '日志' };
type View = keyof typeof views;
let view: View = 'map';
const scrollTop = { map: 0, dossier: 0, codex: 0, log: 0, picking: 0 };
// A display:none board reports zero scrollLeft, even while reading its selected record.
let boardLeft = 0;
function rememberBoard() {
  const grid = app.querySelector<HTMLElement>('.board');
  if (grid?.clientWidth && !selectingTargets) boardLeft = grid.scrollLeft;
}
let filter: 'all' | 'case' = 'case';
let search = '';
let saving = true;
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) {
    const parsed: unknown = JSON.parse(saved);
    const restored = restoreSave(parsed);
    if (restored) {
      if ((parsed as { version?: number }).version !== 3 && !localStorage.getItem(`${storageKey}-before-v3`)) localStorage.setItem(`${storageKey}-before-v3`, saved);
      if ((parsed as { reputationRules?: number }).reputationRules !== 1 && !localStorage.getItem(`${storageKey}-before-reputation6`)) localStorage.setItem(`${storageKey}-before-reputation6`, saved);
      game = restored; chosenLevel = game.campaign?.level ?? game.legacyDifficulty?.level ?? 0; message = game.initialStats ? '已恢复本地案件，包括开局统计、随机状态、证词和笔记。' : '已恢复旧档；开局人数与难度未知，不根据当前身份猜测。开启新案可生成初始统计。'; }
    else { saving = false; message = '此存档暂时无法读取，已原样保留；本页可试玩新一轮，自动存档已关闭。'; }
  }
} catch { saving = false; message = '本地存档不可用，本次仍可正常游玩。'; }
function randomSeed() { return `FOG-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase()}`; }
function esc(value: unknown) { return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); }
function save() { if (saving) try { localStorage.setItem(storageKey, JSON.stringify(game)); } catch { saving = false; message = '存档失败（可能存储已满），当前案件仍保留在页面中。'; } }
function updateStorageStatus() {
  app.querySelector<HTMLInputElement>('#autosave')!.checked = saving;
  app.querySelector<HTMLElement>('.notice')!.textContent = message;
  app.querySelectorAll('.note-state').forEach(el => { el.textContent = saving ? '自动保存' : '仅本页保留'; });
}
function writeNote(el: HTMLTextAreaElement) {
  const key = el.dataset.note!;
  game = dispatch(game, { type: 'note', key, text: el.value }).game;
  const wasSaving = saving;
  save();
  if (saving !== wasSaving) updateStorageStatus();
  const tiles = key === 'crime' ? '[data-crime]' : `[data-tile-address="${key}"]`;
  app.querySelectorAll<HTMLElement>(`${tiles} .note-dot`).forEach(dot => { dot.hidden = !game.notes[key]; });
}
function clearSkill() {
  targets = []; selectingTargets = false; chosenRole = ''; chosenLocation = null;
}
function act(action: Exclude<Action, { type: 'note' }>) {
  const result = dispatch(game, action);
  if (result.error) {
    message = result.error;
    app.querySelector<HTMLElement>('.notice')!.textContent = message;
    const error = app.querySelector<HTMLElement>('.ability-error');
    if (error) error.textContent = message;
    return;
  }
  const elapsed = result.game.hour - game.hour;
  game = result.game;
  clearSkill();
  const resident = 'address' in action ? game.people.find(p => p.address === action.address) : undefined;
  const outcome = action.type === 'investigate' ? `#${action.address} ${resident?.investigated ? '已调查' : '调查受阻'}`
    : action.type === 'arrest' ? `#${action.address} ${resident?.arrested ? '已逮捕' : '未被逮捕'}`
    : action.type === 'ability' ? `#${action.address} 已发动技能` : '已提交结案';
  message = `${outcome} · ${elapsed ? `经过 ${elapsed} 小时` : '未耗时'} · 详情见日志。`;
  save();
  scrollTop.log = scrollTop.dossier = 0;
  if (game.status !== 'playing') { view = 'map'; scrollTop.map = 0; }
  render();
  if (compact.matches || game.status !== 'playing') window.scrollTo(0, 0);
}
function title(p: Person) { return visibleTitle(game, p); }

function status(p: Person) { return p.dead ? '死亡' : p.arrested ? '已逮捕' : p.investigated ? '已调查' : '门未开'; }
function note(key: string, label: string) {
  return `<label class="note-label">${label}<small class="note-state">${saving ? '自动保存' : '仅本页保留'}</small><textarea data-note="${esc(key)}" maxlength="4000" placeholder="只属于你的判断，不会自动验证对错…">${esc(game.notes[key] ?? '')}</textarea></label>`;
}
function board() {
  return Array.from({ length: game.boardSize ** 2 }, (_, tile) => {
    const p = game.people.find(p => p.tile === tile);
    if (tile === game.clockTile) return `<div class="tile location"><strong>钟楼</strong><small>${game.clockRings.length ? '钟声敲响 · 详见日志' : '尚未响铃'}</small></div>`;
    if (tile === game.crimeTile || tile === game.bloodTile) {
      const blood = game.bloodTile !== null && (game.status === 'playing' || tile === game.bloodTile);
      return `<button class="tile crime ${selected === 'crime' ? 'selected' : ''}" data-crime ${selectingTargets ? 'disabled' : ''}><span class="tile-top">${Math.floor(tile / game.boardSize) + 1}行 · ${tile % game.boardSize + 1}列</span><strong>${blood ? '血迹' : '案发现场'}</strong><span class="note-dot" title="有笔记" ${game.notes.crime ? '' : 'hidden'}>●</span><span>查看案情</span></button>`;
    }
    if (!p) return `<div class="tile empty"><span>空地</span><small>无住户 · 无地址</small></div>`;
    const isTarget = targets.includes(p.address);
    const label = title(p);
    const tileTitle = label === '未调查的住户' ? '未调查<span class="wide-only">的住户</span>' : esc(label);
    const known = canReadStatements(game, p);
    const statements = known ? p.snapshots.map(s => `<p><small>${s.hour}小时 · ${esc(s.kind)}</small>${esc(s.text)}</p>`).join('') : '';
    return `<article class="tile ${p.investigated ? 'opened' : ''} ${p.dead ? 'dead' : ''} ${p.arrested ? 'arrested' : ''} ${selected === p.address ? 'selected' : ''} ${isTarget ? 'target' : ''}" data-tile-address="${p.address}"><span class="tile-top">#${p.address.toString().padStart(2, '0')} <small>${status(p)}</small></span><strong class="${visibleClass(game, p)}">${tileTitle}</strong>${statements ? `<div class="tile-statements">${statements}</div>` : ''}${selectingTargets ? `<button class="tile-target" data-target="${p.address}" aria-label="选择技能目标 #${p.address}" aria-pressed="${isTarget}"><span>${isTarget ? '取消目标' : '选择目标'}</span></button>` : `<button class="tile-view" data-address="${p.address}" aria-label="查看住户 #${p.address}" aria-pressed="${selected === p.address}"><span>查看</span></button>`}<span class="note-dot" title="有笔记" ${game.notes[String(p.address)] ? '' : 'hidden'}>●</span><b class="target-badge" ${isTarget ? '' : 'hidden'}>目标 ${targets.indexOf(p.address) + 1}</b></article>`;
  }).join('');
}
function dossier() {
  if (selected === 'crime') return `<p class="eyebrow">案件简报</p><h2>办公室的无声来客</h2><p>一份关键卷宗失窃后，现场留下了无人认领的血迹。你被派来调查这一街区。凶手和同伙可能正伪装成热心居民。</p><p>本作目标不是指认唯一凶手：找出并控制所有<strong>当前邪恶者</strong>。善良者也可能说谎，邪恶者也可能说真话。</p><div class="callout">此格为公开地点，不占住户地址。其余门牌按行优先连续编号；步数按棋盘上下左右计算。</div>${note('crime', '现场笔记')}`;
  const p = game.people.find(p => p.address === selected);
  if (!p) return `<p class="eyebrow">调查档案</p><h2>从一扇门开始</h2><p>点地图上住户门牌的「查看」。未调查者的身份尚未揭示，已知信息会保存在这里。</p><ol class="steps"><li>查看本局候选身份，了解可能的伪装。</li><li>调查开门，记录当时的证词。</li><li>用技能交叉验证，谨防转移目标。</li><li>逮捕可疑者，控制所有邪恶者后自动结案。</li></ol><div class="callout">普通误捕扣2名声；评论家和小孩子可能加倍。结案前请核对证词，并留意随时间变化的事件。</div>`;
  const ended = game.status !== 'playing';
  const shownRole = byId[visibleRole(game, p) ?? ''];
  const knows = !!shownRole;
  const r = skillRole(p);
  const available = abilityAvailable(p) && !ended;
  const actualInfo = ended ? '<p class="reveal"><span class="wide-only">完整身份、状态来源和原始证词见下方“终局完整复盘”。</span><button class="mobile-only" data-review>查看此人完整复盘 →</button></p>' : '';
  const snapshots = !canReadStatements(game, p) ? '<p class="muted">尚未调查，无法读取此人的证词。</p>' : p.snapshots.length ? p.snapshots.map(s => `<blockquote><header>${s.hour}小时 · ${esc(s.kind)} · <span class="${s.appearance ? `role-${byId[s.appearance].group.toLowerCase()}` : ''}">${s.appearance ? esc(name(s.appearance)) : '身份被遮蔽'}</span></header>${esc(s.text)}</blockquote>`).join('') : '<p class="muted">尚无声明；有些身份只在特定小时或技能发动时提供信息。</p>';
  return `<p class="eyebrow">住户 #${p.address.toString().padStart(2, '0')} / ${status(p)}</p><h2 class="${visibleClass(game, p)}">${esc(title(p))}</h2>
    <div class="actions"><button class="primary" data-investigate ${p.investigated || p.dead || p.arrested || ended ? 'disabled' : ''}>${p.investigated ? '已调查' : '调查 · 2小时'}</button><button class="danger" data-arrest ${p.dead || p.arrested || ended ? 'disabled' : ''}>${p.arrested ? '已逮捕' : '逮捕 · 1小时'}</button></div>
    ${knows ? `<p class="rule-summary">${esc(shownRole.rule)}</p><details class="special-rule" ${compact.matches ? '' : 'open'}><summary>特殊规则与来源</summary><p>${esc(specialRule(shownRole.id))}</p><a href="${shownRole.source}" target="_blank" rel="noopener noreferrer">规则原文 ↗</a></details>` : '<p>闭门之后，可能是目击者，也可能是另一个伪装。</p>'}
    ${available ? `<section class="ability"><h3>主动技能 · ${p.obscured ? '身份被遮蔽' : `<span class="role-${r.group.toLowerCase()}">${esc(r.name)}</span>`} <small>剩余 1 次 · 0小时</small></h3><p>${r.id === 'Mythomaniac' ? '选择一个候选老实人身份。' : r.id === 'Alerter' ? '选择一个地图地点。' : `请选择 ${r.targets} 个不同的住户地址。`}${['Mythomaniac', 'Alerter'].includes(r.id) ? '' : r.id === 'Doppelganger' ? '须为已调查且具有技能的其他人。' : r.id === 'Stalker' ? '须为八方向邻居。' : '可选择未调查、已捕或死亡者。'}</p>${r.id === 'Mythomaniac' ? `<label>选择候选老实人<select id="ability-role"><option value="">请选择</option>${game.candidates.filter(id => byId[id].group === 'Innocent').map(id => `<option value="${esc(id)}" ${chosenRole === id ? 'selected' : ''}>${esc(name(id))}</option>`).join('')}</select></label>` : r.id === 'Alerter' ? `<label>选择地点<select id="ability-location"><option value="">请选择</option>${[game.crimeTile, game.clockTile, game.bloodTile].filter((t): t is number => t !== null).sort((a, b) => a - b).map(t => `<option value="${t}" ${chosenLocation === t ? 'selected' : ''}>第${Math.floor(t! / game.boardSize) + 1}行第${t! % game.boardSize + 1}列</option>`).join('')}</select></label>` : `<button data-select-targets aria-pressed="${selectingTargets}">${selectingTargets ? '完成地图选点' : '在地图选择目标'}</button><div class="target-picker">${game.people.map(t => `<button class="${targets.includes(t.address) ? 'picked' : ''}" data-target="${t.address}" aria-label="选择技能目标 #${t.address}" aria-pressed="${targets.includes(t.address)}"><span>#${t.address}</span></button>`).join('')}</div>`}<button class="primary" data-ability disabled>确认发动</button><p class="ability-error" role="alert"></p></section>` : knows && r.targets ? `<p class="muted">技能${p.dead ? '因死亡不可用' : p.spent.includes(p.appearance) ? '已使用' : ended ? '在结案后关闭' : '未开放'}。</p>` : ''}
    <h3>证词快照 <small>查看不刷新</small></h3>${snapshots}${actualInfo}${note(String(p.address), `#${p.address} 私人笔记`)}`;
}
function codex() {
  const items = sortRolesForDisplay(roles);
  return `<div class="section-heading"><div><p class="eyebrow">身份手册</p><h2><span id="scope"></span> <small id="count" aria-live="polite"></small></h2></div><div class="filters"><button data-filter="case" class="${filter === 'case' ? 'active' : ''}">本案 ${game.candidates.length}</button><button data-filter="all" class="${filter === 'all' ? 'active' : ''}">全部 ${roles.length}</button></div></div><p class="muted">候选不代表实际在场。每种真实身份至多一人，但多人可以呈现为同一身份。候选中可有不在场的钟楼相关身份；没有钟楼也能成为线索。部分中文名为社区译名。</p><label class="search-label">查找身份<input id="role-search" value="${esc(search)}" placeholder="中文、英文或关键词" type="search" /></label><div class="role-list">${items.map(r => `<details class="role-card" data-role="${esc(r.id)}"><summary><span class="role-${r.group.toLowerCase()}">${esc(r.name)}</span><b class="group ${r.group.toLowerCase()}">${groupNames[r.group as Group]}</b></summary><p>${esc(r.rule)}</p><p><strong>特殊规则：</strong>${esc(specialRule(r.id))}</p><p class="muted">固有说谎：${r.lies ? '是' : '否'} · ${r.targets ? `主动技能：${r.targets} 目标` : '被动 / 调查规则'}${r.disguise ? ' · 有初始伪装' : ''}</p><a href="${r.source}" target="_blank" rel="noopener noreferrer">英文规则来源 ↗</a></details>`).join('')}<p id="no-results" hidden>没有匹配的身份。</p></div>`;
}
function filterRoles() {
  const query = search.trim().toLowerCase();
  let count = 0;
  app.querySelectorAll<HTMLElement>('.role-card').forEach(card => {
    const r = byId[card.dataset.role!];
    card.hidden = !(filter === 'all' || game.candidates.includes(r.id)) || !`${r.id} ${r.name} ${r.rule}`.toLowerCase().includes(query);
    if (!card.hidden) count++;
  });
  app.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(el => {
    const pressed = filter === el.dataset.filter;
    el.classList.toggle('active', pressed);
    el.setAttribute('aria-pressed', String(pressed));
  });
  app.querySelector('#scope')!.textContent = filter === 'case' ? '本案候选' : '全部身份';
  app.querySelector('#count')!.textContent = `${count} 项`;
  app.querySelector<HTMLElement>('#no-results')!.hidden = count > 0;
  app.querySelector('.role-list')!.scrollTop = 0;
}
function scrollKey(): keyof typeof scrollTop { return view === 'map' && selectingTargets ? 'picking' : view; }
function showView(next: View, fromTop = false) {
  if (compact.matches) {
    rememberBoard();
    scrollTop[scrollKey()] = window.scrollY;
  }
  view = next;
  app.dataset.view = view;
  const recordLabel = selected === 'crime' ? '现场' : selected === null ? '' : `#${selected}`;
  app.querySelector('[data-view-link="dossier"]')!.textContent = recordLabel ? `档案 ${recordLabel}` : '档案';
  app.querySelector('[data-view-link="map"]')!.textContent = selectingTargets && view !== 'dossier' ? '地图选点' : views.map;
  app.querySelectorAll<HTMLButtonElement>('[data-view-link]').forEach(el => {
    if (el.dataset.viewLink === view) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  if (fromTop) scrollTop[scrollKey()] = 0;
  if (compact.matches) {
    setSetup(false);
    if (view === 'map') app.querySelector('.board')!.scrollLeft = boardLeft;
    window.scrollTo(0, scrollTop[scrollKey()]);
  }
}
function setSetup(open: boolean) {
  app.querySelector('[data-setup]')!.setAttribute('aria-expanded', String(open));
  app.querySelector<HTMLElement>('#case-controls')!.hidden = !open;
}
function render(reset = false) {
  if (reset) boardLeft = 0;
  else rememberBoard();
  const seed = reset ? game.seed : app.querySelector<HTMLInputElement>('#seed')?.value ?? game.seed;
  const manual = reset ? null : app.querySelector<HTMLElement>('#codex');
  const manualScroll = manual?.querySelector('.role-list')?.scrollTop ?? 0;
  const helpOpen = !reset && app.querySelector<HTMLDetailsElement>('.help')?.open;
  const ended = game.status !== 'playing';
  const rep = game.reputation;
  const logEntries = visibleLog(game);
  const hiddenRep = !ended && active(game, 'Smoker');
  app.innerHTML = `<header class="masthead"><div><p class="eyebrow">雾城 · 办公室卷宗</p><h1>雾城档案<span>办公室推理</span></h1></div><button class="mobile-only setup-toggle" data-setup aria-controls="case-controls" aria-expanded="false">开局设置</button><div class="case-controls" id="case-controls" ${compact.matches ? 'hidden' : ''}><label>案件种子<input id="seed" value="${esc(seed)}" maxlength="100" placeholder="留空以随机" /></label><label>难度（新一轮生效）<select id="difficulty">${Array.from({ length: 11 }, (_, i) => `<option value="${i}" ${chosenLevel === i ? 'selected' : ''}>${i}</option>`).join('')}</select></label><button data-new>开启新一轮</button><button data-random title="随机种子并开新一轮">随机新一轮</button></div></header>
  <main><section class="statusbar"><div><span>调查时间</span><strong id="clock">${game.hour}<small> 小时</small></strong></div><div><span>名声 · ${hiddenRep ? '被隐藏' : reputationLabels[reputationTier(rep)]}</span><strong class="reputation">${hiddenRep ? '未知' : `${'●'.repeat(Math.max(0, rep))}${'○'.repeat(Math.max(0, MAX_REPUTATION - rep))}<small> ${rep}/${MAX_REPUTATION}</small>`}</strong></div><div class="case-state"><span>案件状态</span><strong>${ended ? game.status === 'won' ? '已破案' : '已终止' : game.judgeLock ? '法槌封锁' : '调查中'}</strong></div><div class="time-actions"><button class="primary" data-close ${ended ? 'disabled' : ''}>提交结案</button></div>${judgeNotice(game) ? `<p class="judge-notice" role="status">${judgeNotice(game)}</p>` : ''}</section>
  <section class="initial-stats"><strong>开局<span class="wide-only">人数（固定）</span></strong>${groups.map(group => `<span class="role-${group.toLowerCase()}" data-initial="${group}">${groupNames[group]} ${game.initialStats?.[group] ?? '未知'}</span>`).join('')}<p id="progress">${game.campaign ? `难度 ${game.campaign.level} · 第 ${game.campaign.stage} / ${game.campaign.totalStages} 关` : `旧版单案 · 难度 ${game.legacyDifficulty?.level ?? '未知'} · 关卡进度未知`}<span class="wide-only">。转身份、转阵营、死亡和逮捕均不改变开局统计。</span><span class="mobile-only"> · 开局人数固定</span></p></section>
  <div class="notice" role="status" aria-live="polite">${esc(message)}</div>
  ${ended ? `<section class="verdict ${game.status}"><p class="eyebrow">${game.status === 'won' && game.campaign?.stage === game.campaign?.totalStages && game.campaign ? '整轮通关' : '本关结案'}</p><h2>${esc(game.verdict)}</h2><p>可点击住户复盘。本关笔记和日志会在进入下一关后清空。</p>${game.campaign ? game.status === 'won' ? game.campaign.stage < game.campaign.totalStages ? '<button class="primary" data-next>下一关</button>' : '<strong>恭喜通关！可在顶部开启新一轮。</strong>' : '<button data-retry>重试本关</button><p>重试使用相同案件；也可在顶部重新开一轮。</p>' : '<p>这是旧版单案。可在顶部开启新的多关卡旅程。</p>'}</section>` : ''}
  <div class="investigation-layout"><section class="board-section"><div class="section-heading"><div><p class="eyebrow">封锁区域 / ${game.boardSize} × ${game.boardSize}</p><h2>封锁街区</h2></div><span class="chip">${game.people.length} 位住户</span><button class="mobile-only" data-statements aria-pressed="false">展开证词</button></div>
  <div class="target-mode" hidden><span role="status"></span><button data-finish-targets>完成地图选点</button></div><div class="board" style="--board-size:${game.boardSize};grid-template-columns:repeat(${game.boardSize},minmax(var(--tile-min, 0px),1fr))">${board()}</div><p class="board-caption">北 ↑ · 相邻 = 上下左右 · 周围 = 八方向<br/>门牌为住户连续编号；空地与现场不计入地址。</p>${note('global', '推理备忘录')}<details class="help"><summary>玩法与规则</summary><h3>调查不是验明正身</h3><p>外观可能是伪装。说谎或玷污以各身份规则制造错误信息，不是随机一半真一半假；二者叠加也不恢复真话。玷污不改变阵营。老实人和搅局者通常善良，但送奶工与警察可以改变当前阵营。</p><h3>时间与胜负</h3><p>只有调查与逮捕推进时间：调查2小时（话痨可能额外耗时），逮捕1小时。合法目标受角色规则阻挡时仍正常耗时，但不执行调查或逮捕效果；已调查、已捕、死亡等无效操作不重复耗时。查看、笔记和所有技能均不耗时，制表师的额外耗时在本版禁用。每一小时都会结算，不会跳过10/12/24小时等事件。误捕当前善良者扣2名声，名声归零优先判失败。完整行动及连锁事件结束后，若所有当前邪恶者已被捕或死亡，自动结案；提前手动结案仍可能失败。</p><h3>关卡旅程</h3><p>每轮7–9关，从第1关开始，成功结案后进入下一关，最后一关成功即通关。失败可重试本关，也可另开一轮。新一轮名声为6；1–2糟糕、3–4良好、5–6优秀，0失败。先完成行动和事件，再判断失败或结案，成功后结算出版商奖励；实际进入下一关时继承结算后名声并恢复1点（上限6）。末关没有跨关恢复。时间和技能每关重置；重试恢复本关入场名声。</p><p>0–3级全程没有叛徒，前5关为小地图；4–6级在后半程可能出现单叛徒，前3–4关为小地图；7–10级只有前2关是小地图，8级以上最后两关可能出现双叛徒。前期较温和，后期逐渐增加威胁。</p><h3>地点与记录</h3><p>案发现场始终占一个格子，清洁工会将它伪装成血迹并增添另一处血迹。钟楼和血迹可同时出现，空地没有住户。候选身份不一定在场，也不一定有对应地点。</p><p>证词保存说出时的信息，不会随着死亡、逮捕或阵营变化改写。死者不再作证，已取得的快照仍保留在格内、档案和日志中。查看不耗时、不刷新证词。请结合行动日志判断先后关系。</p></details></section>
  <aside class="dossier" tabindex="-1"><button class="mobile-only back-map" data-back>← 返回地图</button><div id="record">${dossier()}</div></aside></div>
  ${renderReview(game)}
  <div class="bottom-layout"><section class="codex" id="codex">${manual ? '' : codex()}</section><section class="log-panel"><div class="section-heading"><div><p class="eyebrow">行动日志</p><h2>已发生的事</h2></div><span class="chip">${logEntries.length} 条</span></div><p class="muted">由新到旧。不会因切换门牌或查看而生成事件。</p><ol class="log">${[...logEntries].reverse().map(e => `<li><time>${e.hour}小时</time><span>${esc(e.text)}</span></li>`).join('')}</ol></section></div>
  </main><footer><span>非官方《侦探杀：罪恶之城》办公室原型 · ${roles.length} 身份 · 规则差异见手册</span><label><input type="checkbox" id="autosave" ${saving ? 'checked' : ''} /> 本地自动存档（含隐藏真相）</label><button data-clear>清除本地存档</button></footer>
  <nav class="mobile-only view-nav" aria-label="案件导航">${Object.entries(views).map(([id, label]) => `<button data-view-link="${id}">${label}</button>`).join('')}</nav>`;
  if (manual) app.querySelector('#codex')!.replaceWith(manual);
  else filterRoles();
  app.querySelector('.role-list')!.scrollTop = manualScroll;
  app.querySelector<HTMLDetailsElement>('.help')!.open = !!helpOpen;
  app.querySelector('.board')!.scrollLeft = boardLeft;
  bind();
  showView(view, true);
}

function openRecord(address: number | 'crime') {
  if (selectingTargets) return;
  if (selected !== address) {
    selected = address;
    clearSkill();
    app.querySelector('#record')!.innerHTML = dossier();
    bindRecord();
    app.querySelectorAll<HTMLElement>('[data-tile-address], [data-crime]').forEach(tile => {
      const current = address === 'crime' ? tile.hasAttribute('data-crime') : Number(tile.dataset.tileAddress) === address;
      tile.classList.toggle('selected', current);
      tile.classList.remove('target');
      tile.querySelector('.target-badge')?.setAttribute('hidden', '');
      tile.querySelector('.tile-view')?.setAttribute('aria-pressed', String(current));
    });
  }
  showView('dossier', true);
  if (compact.matches) app.querySelector<HTMLElement>('.dossier')!.focus({ preventScroll: true });
}
function refreshBoard() {
  const grid = app.querySelector<HTMLElement>('.board')!;
  grid.innerHTML = board();
  app.querySelector<HTMLElement>('.target-mode')!.hidden = !selectingTargets;
  app.querySelector<HTMLElement>('[data-statements]')!.hidden = selectingTargets;
  grid.scrollLeft = boardLeft;
  const toggle = app.querySelector<HTMLButtonElement>('.ability [data-select-targets]');
  if (toggle) {
    toggle.textContent = selectingTargets ? '完成地图选点' : '在地图选择目标';
    toggle.setAttribute('aria-pressed', String(selectingTargets));
  }
  updateSkill();
}
function toggleTargets() {
  if (selectingTargets) {
    showView('dossier');
    selectingTargets = false;
    refreshBoard();
  } else {
    selectingTargets = true;
    refreshBoard();
    showView('map', true);
  }
  app.querySelector(selectingTargets ? '.target-mode' : '.ability')?.scrollIntoView({ block: 'start' });
}
function toggleTarget(address: number) {
  const p = game.people.find(p => p.address === selected);
  if (!p || !abilityAvailable(p) || game.status !== 'playing') return;
  if (targets.includes(address)) targets = targets.filter(a => a !== address);
  else if (targets.length < (skillRole(p).targets ?? 0)) targets.push(address);
  else targets = [...targets.slice(1), address];
  // Keep the pressed button and the scroll container mounted during multi-pick.
  app.querySelectorAll<HTMLButtonElement>('[data-target]').forEach(el => {
    const index = targets.indexOf(Number(el.dataset.target));
    el.setAttribute('aria-pressed', String(index >= 0));
    el.classList.toggle('picked', index >= 0);
    if (el.classList.contains('tile-target')) el.querySelector('span')!.textContent = index >= 0 ? '取消目标' : '选择目标';
  });
  app.querySelectorAll<HTMLElement>('[data-tile-address]').forEach(tile => {
    const index = targets.indexOf(Number(tile.dataset.tileAddress));
    tile.classList.toggle('target', index >= 0);
    const badge = tile.querySelector<HTMLElement>('.target-badge')!;
    badge.hidden = index < 0;
    badge.textContent = `目标 ${index + 1}`;
  });
  updateSkill();
}
function updateSkill() {
  const button = app.querySelector<HTMLButtonElement>('[data-ability]');
  const p = game.people.find(p => p.address === selected);
  if (!button || !p) return;
  const r = skillRole(p);
  app.querySelector('.ability-error')!.textContent = '';
  app.querySelector('.target-mode span')!.textContent = `#${selected} 选目标 · ${targets.length}/${r.targets} · 点住户格切换`;
  button.disabled = selectingTargets || (r.id === 'Mythomaniac' ? !chosenRole : r.id === 'Alerter' ? chosenLocation === null : targets.length !== r.targets);
  button.textContent = `确认发动${targets.length ? ` → #${targets.join('、#')}` : ''}`;
}
function bindRecord() {
  app.querySelector('[data-review]')?.addEventListener('click', () => {
    const index = game.people.findIndex(p => p.address === selected);
    const review = app.querySelectorAll<HTMLDetailsElement>('.review-person')[index];
    if (!review) return;
    showView('map');
    review.open = true;
    review.scrollIntoView({ block: 'start' });
  });
  const roleSelect = app.querySelector<HTMLSelectElement>('#ability-role');
  if (roleSelect) roleSelect.onchange = () => { chosenRole = roleSelect.value; updateSkill(); };
  const locationSelect = app.querySelector<HTMLSelectElement>('#ability-location');
  if (locationSelect) locationSelect.onchange = () => { chosenLocation = locationSelect.value === '' ? null : Number(locationSelect.value); updateSkill(); };
  app.querySelector('.ability [data-select-targets]')?.addEventListener('click', toggleTargets);
  app.querySelectorAll<HTMLButtonElement>('.target-picker [data-target]').forEach(el => el.onclick = () => toggleTarget(Number(el.dataset.target)));
  app.querySelector('[data-investigate]')?.addEventListener('click', () => {
    if (typeof selected !== 'number') return;
    const warning = game.judgeLock ? '法槌封锁中，本次调查会被阻挡，仍会耗时。' : '通常耗时 2 小时，受阻也会耗时。';
    if ((!compact.matches && !game.judgeLock) || confirm(`调查 #${selected}？${warning}`)) act({ type: 'investigate', address: selected });
  });
  app.querySelector('[data-arrest]')?.addEventListener('click', () => {
    if (typeof selected === 'number' && confirm(`逮捕 #${selected}？耗时1小时，若其当前善良，通常扣2名声；特殊身份可能加倍。`)) act({ type: 'arrest', address: selected });
  });
  app.querySelector('[data-ability]')?.addEventListener('click', () => {
    if (typeof selected !== 'number' || selectingTargets) return;
    const target = roleSelect?.selectedOptions[0]?.text || locationSelect?.selectedOptions[0]?.text || `#${targets.join('、#')}`;
    if (confirm(`#${selected} 对「${target}」发动技能？不耗时，将消耗本次机会。`)) act({ type: 'ability', address: selected, targets, roleId: chosenRole, location: chosenLocation ?? undefined });
  });
  updateSkill();
}
function bind() {
  bindRecord();
  app.querySelector<HTMLSelectElement>('#difficulty')!.onchange = e => { chosenLevel = Number((e.target as HTMLSelectElement).value); };
  app.querySelector<HTMLButtonElement>('[data-setup]')!.onclick = e => setSetup((e.currentTarget as HTMLElement).getAttribute('aria-expanded') !== 'true');
  app.querySelectorAll<HTMLButtonElement>('[data-view-link]').forEach(el => el.onclick = () => {
    const next = el.dataset.viewLink as View;
    if (next === 'dossier' && selectingTargets) toggleTargets();
    else showView(next, next === view);
  });
  app.querySelector<HTMLButtonElement>('[data-back]')!.onclick = () => {
    showView('map');
    app.querySelector<HTMLButtonElement>('.selected .tile-view, .selected[data-crime]')?.focus({ preventScroll: true });
  };
  app.querySelector<HTMLButtonElement>('[data-finish-targets]')!.onclick = toggleTargets;
  app.querySelector<HTMLElement>('.board')!.onclick = e => {
    const button = (e.target as Element).closest('button');
    if (!button) return;
    if (button.hasAttribute('data-target')) toggleTarget(Number(button.dataset.target));
    else if (button.hasAttribute('data-address')) openRecord(Number(button.dataset.address));
    else if (button.hasAttribute('data-crime')) openRecord('crime');
  };
  app.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => { if (confirm('提交最终结案？若仍有自由存活的当前邪恶者，案件将失败。')) act({ type: 'close' }); };
  const statements = app.querySelector<HTMLButtonElement>('[data-statements]')!;
  statements.disabled = !app.querySelector('.tile-statements');
  if (statements.disabled) app.classList.remove('show-statements');
  const syncStatements = () => {
    const expanded = app.classList.contains('show-statements');
    statements.setAttribute('aria-pressed', String(expanded));
    statements.textContent = statements.disabled ? '暂无证词' : expanded ? '收起证词' : '展开证词';
  };
  statements.onclick = () => { app.classList.toggle('show-statements'); syncStatements(); };
  syncStatements();
  const beginCase = (notice: string) => {
    clearSkill();
    selected = null; view = 'map'; search = ''; filter = 'case';
    scrollTop.map = scrollTop.dossier = scrollTop.codex = scrollTop.log = 0;
    app.classList.remove('show-statements');
    message = notice;
    save(); render(true); window.scrollTo(0, 0);
  };
  const start = (random: boolean) => {
    if (!confirm(`开启${random ? '随机' : ''}新一轮（难度 ${chosenLevel}）？当前进度、日志和笔记将被替换。`)) return;
    const seed = random ? randomSeed() : app.querySelector<HTMLInputElement>('#seed')!.value.trim() || randomSeed();
    try { game = newGame(seed, chosenLevel); } catch (error) { message = String(error); updateStorageStatus(); return; }
    beginCase('新案已生成。相同种子、难度与相同行动顺序可重现结果。');
  };
  const advance = (retry: boolean) => {
    if (!confirm(`${retry ? '重试本关' : '进入下一关'}？本关笔记、日志与复盘将清空。`)) return;
    try { game = retry ? retryStage(game) : nextStage(game); }
    catch (error) { message = String(error); updateStorageStatus(); return; }
    beginCase(retry ? '本关已重新开始。' : '进入下一关，新的案件等待调查。');
  };
  app.querySelector<HTMLButtonElement>('[data-next]')?.addEventListener('click', () => advance(false));
  app.querySelector<HTMLButtonElement>('[data-retry]')?.addEventListener('click', () => advance(true));
  app.querySelector<HTMLButtonElement>('[data-new]')!.onclick = () => start(false);
  app.querySelector<HTMLButtonElement>('[data-random]')!.onclick = () => start(true);
  app.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(el => el.onclick = () => { filter = el.dataset.filter as typeof filter; filterRoles(); });

  app.querySelector<HTMLInputElement>('#autosave')!.onchange = e => {
    const checkbox = e.target as HTMLInputElement;
    if (checkbox.checked && !confirm('启用自动存档会用当前案件覆盖浏览器中的旧存档。继续？')) {
      checkbox.checked = false;
      return;
    }
    saving = checkbox.checked;
    message = saving ? '已开启本地自动存档。' : '自动存档已关闭。新进度和笔记仅保留在本页。';
    save(); updateStorageStatus();
  };
  app.querySelector<HTMLButtonElement>('[data-clear]')!.onclick = () => {
    if (!confirm('只清除浏览器存档，当前页面的案件会保留，并关闭自动存档。继续？')) return;
    try { localStorage.removeItem(storageKey); saving = false; message = '已清除存档并关闭自动存档。'; } catch { message = '浏览器拒绝了存储操作。'; }
    updateStorageStatus();
  };
}
// Neither IME composition nor cursor movement should remount an editor.
function updateEditor(e: Event) {
  const el = e.target;
  if (el instanceof HTMLTextAreaElement && el.hasAttribute('data-note')) {
    if (game.notes[el.dataset.note!] !== el.value) writeNote(el);
  } else if (el instanceof HTMLInputElement && el.id === 'role-search' && search !== el.value) {
    if (e instanceof InputEvent && e.isComposing) return;
    search = el.value;
    filterRoles();
  }
}
app.addEventListener('input', updateEditor);
app.addEventListener('compositionend', updateEditor);
compact.addEventListener('change', () => {
  setSetup(!compact.matches);
  if (compact.matches) window.scrollTo(0, scrollTop[scrollKey()]);
});
render();
