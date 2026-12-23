'use strict';

/* ------------------------------------------------------------------
   포켓몬 분석 — 고른 포켓몬(또는 타입)의 상성, 포켓몬이면 기술·개체값·체급까지 탭으로 나눠 본다
   개체값 탭은 iv-panel.js (IvPanel) 가 그린다. 포켓몬·상대·탭은 여기서 정해 넘긴다

   타입 상성

   data.js 의 TYPES.chart[공격타입][방어타입] = 배율.
   PvPoke DamageCalculator 의 타입별 약점/저항/무효 표에서 뽑았고,
   공식 GAME_MASTER 의 attackScalar 와 324칸 전부 대조해 검증했다.

   포켓몬 GO에는 '완전 무효'가 없다. 본편에서 ×0 인 조합도 여기서는
   ×0.390625 (이중 저항) 로 들어간다. 데미지가 줄 뿐 0은 아니다.

   기술표
   data/moves.js 의 MOVES[기술id] = [한글명, 타입, 위력, 턴(노말)/에너지(스페셜), 에너지획득(노말), 능력치변화?]
     능력치변화 = [대상(s 자신 / o 상대), 공격 단계, 방어 단계, 발동 확률]
   MOVESETS[포켓몬id] = [노말어택들, 스페셜어택들, 추천 노말, 추천 스페셜들, 대단한 기술 머신 필요, 이벤트 한정]
   (scripts/build_moves.py 가 PvPoke 에서 만든다)
   포켓몬 GO에는 물리/특수 구분이 없다. 기술은 타입·위력·에너지로만 정해진다.
------------------------------------------------------------------ */

const T = window.TYPES || { order: [], ko: {}, chart: {}, mult: {} };
const TKO = t => T.ko[t] || t;

function bucket(v) {
  if (v > 1.1) return { cls: 'super', mark: '●', label: '효과가 굉장하다', x: '×1.6' };
  if (v < 0.5) return { cls: 'double', mark: '✕', label: '효과가 별로다 (이중 저항)', x: '×0.39' };
  if (v < 0.9) return { cls: 'resist', mark: '▲', label: '효과가 별로다', x: '×0.625' };
  return { cls: 'neutral', mark: '', label: '보통', x: '×1' };
}

/* 방어/공격 타입 -> 최종 배율 */
const mult = (atk, defs) => defs.reduce((m, d) => m * ((T.chart[atk] && T.chart[atk][d] != null) ? T.chart[atk][d] : 1), 1);
const badge = (t, cls = '') => `<span class="tbadge ty ty-${t} ${cls}">${esc(TKO(t))}</span>`;
const fmt = m => String(Number(m.toFixed(Math.abs(m - 0.625) < 1e-6 ? 3 : 2)));

const defHost = document.getElementById('def-pick');
const picked = host => [...host.querySelectorAll('.on')].map(b => b.dataset.t);
const MOVES = window.MOVES || {};
const SETS = window.MOVESETS || {};
const f1 = n => String(Number(n.toFixed(2)));
let mon = null;
let foe = [];       // 기술표에서 맞는 상대 타입(0~2개)
let rival = null;   // 상대 포켓몬 — 고르면 foe 는 그 타입이 되고, 개체값 지점도 이 상대 기준
let basis = null;   // 노말어택 횟수 계산에 쓰는 노말어택 id

function buildPick(host) {
  host.innerHTML = T.order.map(t =>
    `<button type="button" class="ty ty-${t}" data-t="${t}" aria-pressed="false">${esc(TKO(t))}</button>`).join('');
  host.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const max = +host.dataset.multi;
    const on = [...host.querySelectorAll('.on')];
    if (b.classList.contains('on')) b.classList.remove('on');
    else { if (on.length >= max) on[0].classList.remove('on'); b.classList.add('on'); }
    host.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.classList.contains('on'))));
    // 타입을 직접 만지면 포켓몬 선택은 풀린다
    if (host === defHost) { mon = null; document.querySelector('#src-mon .chosen').hidden = true; }
    render();
    if (host === defHost) syncUrl();
  });
}
function setPick(host, types) {
  host.querySelectorAll('button').forEach(b => {
    const on = types.includes(b.dataset.t);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

/* 받는 피해: 이 타입(조합)이 어떤 기술에 약한가 */
function defCol(types) {
  const rows = T.order.map(a => ({ a, m: mult(a, types) }));
  const lv = f => rows.filter(r => f(r.m)).sort((x, y) => y.m - x.m);
  const g16 = lv(m => m > 2.5), g4 = lv(m => m > 1.1 && m < 2.5);
  const gr = lv(m => m < 0.9 && m >= 0.5), grr = lv(m => m < 0.5);
  const line = (cls, x, list) => `
    <div class="lvl ${cls}"><div class="lvl-x">${x}</div>
      <div class="tchips">${list.length ? list.map(r => badge(r.a, cls[0] === 'x' ? 'x4' : '')).join('') : '<span class="none">없음</span>'}</div></div>`;
  return `
    <div class="duo-col def" id="dmg-in">
      <h3>🛡 받는 피해 <span class="duo-sum"><b class="weak">약점 ${g16.length + g4.length}</b> · <b class="res">저항 ${gr.length + grr.length}</b></span></h3>
      ${g16.length ? line('x16', '×2.56', g16) : ''}
      ${line('x4', '×1.6', g4)}
      ${line('r', '×0.625', gr)}
      ${grr.length ? line('rr', '×0.39', grr) : ''}
    </div>`;
}

/* 주는 피해: 이 타입의 기술로 때리면 누가 약한가 (타입별) */
function atkCol(types) {
  const chips = l => l.length ? l.map(d => badge(d)).join('') : '<span class="none">없음</span>';
  const one = atk => {
    const rows = T.order.map(d => ({ d, m: T.chart[atk][d] }));
    const sup = rows.filter(r => r.m > 1.1).map(r => r.d);
    const res = rows.filter(r => r.m < 0.9 && r.m >= 0.5).map(r => r.d);
    const dbl = rows.filter(r => r.m < 0.5).map(r => r.d);
    return `
      <div class="atk-type">
        <div class="atk-type-head">${badge(atk)} 기술 <b class="weak">${sup.length}</b>종을 잘 잡음</div>
        <div class="lvl x4"><div class="lvl-x">×1.6</div><div class="tchips">${chips(sup)}</div></div>
        <div class="lvl r"><div class="lvl-x">×0.625</div><div class="tchips">${chips(res)}</div></div>
        ${dbl.length ? `<div class="lvl rr"><div class="lvl-x">×0.39</div><div class="tchips">${chips(dbl)}</div></div>` : ''}
      </div>`;
  };
  return `
    <div class="duo-col atk" id="dmg-out">
      <h3>⚔ 주는 피해 <small>이 타입 기술로 때릴 때</small></h3>
      ${types.map(one).join('')}
    </div>`;
}

function render() {
  const ts = picked(defHost);
  defHost.classList.toggle('has-sel', ts.length > 0);
  renderMoves();
  const box = document.getElementById('out-def');
  if (!ts.length) box.innerHTML = '<p class="placeholder">포켓몬을 검색하거나 타입을 1~2개 고르세요.</p>';
  else box.innerHTML = `<div class="duo">${defCol(ts)}${atkCol(ts)}</div>`;
  applyView();
}

/* 포켓몬을 골랐으면 ?p=, 타입을 직접 골랐으면 ?t=, 둘 다 없으면 주소를 비운다 */
function syncUrl() {
  const ts = picked(defHost);
  urlSet('p', mon ? mon.id : null);
  urlSet('t', !mon && ts.length ? ts.join(',') : null);
}

function paintMon(m) {
  mon = m; basis = null;
  const chosen = document.querySelector('#src-mon .chosen');
  chosen.hidden = !m;
  // 포켓몬을 골랐으면 타입 버튼은 접어 둔다
  document.getElementById('def-fold').open = !m;
  if (m) {
    chosen.querySelector('.chosen-img').src = 'images/' + encodeURIComponent(m.img);
    chosen.querySelector('.chosen-img').alt = `${m.ko} 이미지`;
    chosen.querySelector('.chosen-name').innerHTML = nameHtml(m);
    chosen.querySelector('.chosen-rank').textContent = `${rankText(m)} · ${m.types.map(TKO).join(' / ')}`;
    setPick(defHost, m.types);
  } else setPick(defHost, []);
  if (window.IvPanel) IvPanel.setMon(m);
  render();
  if (view === 'size') sizeInit(m); else if (!m || SIZE.cmp === m.id) SIZE.cmp = null;
}

/* ------------------------------------------------------------------
   탭 — 한 번에 한 칸만 보인다. 타입만 골랐으면 상성·상성표만
------------------------------------------------------------------ */
const VIEWS = [['sx', '상성'], ['mv', '기술'], ['iv', '개체값'], ['pt', '브레이크<br>벌크'], ['size', '체급'], ['chart', '상성표']];
const MON_ONLY = ['mv', 'iv', 'pt', 'size'];
let view = 'sx';
const tabsEl = document.getElementById('an-tabs');
const PANES = { sx: ['out-def'], mv: ['mv-result'], iv: ['iv-result'], pt: ['iv-result'], size: ['size-result'], chart: ['chart', 'help'] };

function applyView() {
  if (!mon && MON_ONLY.includes(view)) view = 'sx';
  tabsEl.innerHTML = VIEWS.filter(([k]) => mon || !MON_ONLY.includes(k)).map(([k, name]) =>
    `<button type="button" class="chip" role="tab" data-view="${k}" aria-selected="${view === k}" aria-pressed="${view === k}">${name}</button>`).join('');
  Object.values(PANES).flat().forEach(id => { document.getElementById(id).hidden = !PANES[view].includes(id); });
  if (window.IvPanel) IvPanel.setActive(mon && (view === 'iv' || view === 'pt') ? view : null);
  placeFoe();
  if (view === 'size' && mon) sizeInit(mon);
}

function setView(v, scroll) {
  view = v;
  urlSet('tab', v === 'sx' ? null : v);
  applyView();
  // 긴 칸을 보다가 탭을 바꾸면 새 칸의 처음부터 보이게 한다
  if (scroll) {
    const top = document.getElementById('an-top');
    const y = top.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--me-top')) || 0);
    if (scrollY > y) scrollTo({ top: y });
  }
}
/* 상대 칸은 상대에 따라 달라지는 곳 바로 위에 둔다 — 기술 탭은 기술표 위, 브레이크·벌크 탭은 지점 위 */
function placeFoe() {
  const box = document.getElementById('foe-box');
  const inPt = view === 'pt';
  box.hidden = !mon || !(view === 'mv' || inPt);
  if (box.hidden) return;
  const host = document.getElementById(inPt ? 'iv-out' : 'mv-result');
  if (box.nextElementSibling !== host) host.before(box);
  box.classList.toggle('inner', inPt);
}
// 내 개체(개체값 탭에서 넣은 것) — 체급 표에 같이 보여 준다
let myBuild = null;
addEventListener('iv-me', e => { myBuild = e.detail; if (view === 'size' && mon) renderSize(); if (view === 'mv' && mon && rival) renderMoves(); });
// 개체값 탭의 지점 요약을 누르면 브레이크·벌크 탭으로 간다
addEventListener('iv-points', () => setView('pt', true));

tabsEl.addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view, true); });
// 내 개체 줄의 [수정] — 입력 칸이 있는 탭(개체값·브레이크·벌크)이면 그 자리에서, 아니면 개체값 탭으로 가서 입력 칸을 잡는다
addEventListener('iv-edit', () => {
  setView(view === 'pt' ? 'pt' : 'iv', true);
  const first = document.querySelector('#iv-result .iv-input');
  if (first) first.focus({ preventScroll: true });
});

/* ------------------------------------------------------------------
   상대 — 포켓몬을 고르면 타입이 따라오고, 타입만 따로 고를 수도 있다
------------------------------------------------------------------ */
const foeHost = document.getElementById('foe-pick');
function syncFoe() {
  setPick(foeHost, foe);
  foeHost.classList.toggle('has-sel', foe.length > 0);
  document.getElementById('foe-chosen').innerHTML = rival ? `
    <div class="bp-vs-head">
      <img src="images/${encodeURIComponent(rival.img)}" alt="" width="40" height="40">
      <div><strong>${nameHtml(rival)}</strong><span>${rankText(rival)} · ${rival.types.map(TKO).join(' / ')}</span></div>
      <button type="button" class="chip" id="foe-clear">상대 지우기</button>
    </div>` : '';
}
function setRival(m) {
  rival = m || null;
  if (rival) foe = rival.types.slice(0, 2);
  urlSet('vs', rival ? rival.id : null);
  if (window.IvPanel) IvPanel.setRival(rival);
  syncFoe();
  renderMoves();
}

/* ------------------------------------------------------------------
   기술표 (노말어택 / 스페셜어택) — 포켓몬을 골랐을 때만 나온다
------------------------------------------------------------------ */

/* 스페셜어택을 5번 쓸 때마다 노말어택을 몇 번 치는지 (남는 에너지는 이월, 최대 100) */
function tapCounts(gain, cost, times = 5) {
  const out = [];
  let energy = 0;
  for (let i = 0; i < times; i++) {
    let n = 0;
    while (energy < cost) { energy = Math.min(100, energy + gain); n++; }
    energy -= cost;
    out.push(n);
  }
  return out;
}

function buffText(buff) {
  if (!buff) return '';
  const [who, atk, def, chance] = buff;
  const parts = [];
  if (atk) parts.push(`공격 ${atk > 0 ? '+' : ''}${atk}`);
  if (def) parts.push(`방어 ${def > 0 ? '+' : ''}${def}`);
  const good = (who === 's') === (atk + def > 0);   // 자신 강화 또는 상대 약화
  const pct = chance < 1 ? ` (${Math.round(chance * 100)}%)` : '';
  return `<span class="mv-buff ${good ? 'up' : 'down'}">${who === 's' ? '자신' : '상대'} ${parts.join(' ')}${pct}</span>`;
}

/* 자속 / 추천 / 대단한 기술 머신 / 이벤트 한정 태그 */
function tags(id, type, rec) {
  const [, , , , elite, legacy] = SETS[mon.id];
  return (mon.types.includes(type) ? '<em class="mv-tag stab">자속</em>' : '') +
    (rec ? '<em class="mv-tag rec">추천</em>' : '') +
    (elite.includes(id) ? '<em class="mv-tag elite" title="대단한 기술머신이 있어야 배울 수 있는 기술">대단한 기술머신</em>' : '') +
    (legacy.includes(id) ? '<em class="mv-tag legacy" title="이벤트로만 얻을 수 있었던 기술">이벤트</em>' : '');
}

/* 상대 타입을 골랐으면: 위력 × 상성 × 자속(1.2) = 실제로 들어가는 위력 */
/* 상대 포켓몬을 골랐으면 실제 데미지 — 내 개체값과 상대 대표 개체로 계산한다 (방어막·능력치 변화 없음) */
let rivalBuildCache = null;
function rivalStats() {
  if (!rival) return null;
  if (!rivalBuildCache || rivalBuildCache.id !== rival.id) rivalBuildCache = { id: rival.id, b: BattleCore.buildFor(rival, rival.pvIv ? { ivs: rival.pvIv } : {}) };
  return rivalBuildCache.b;
}
function realLine(id) {
  const rb = rivalStats();
  if (!rb || !myBuild || !mon) return '';
  const mv = BattleCore.moveFromRow(id, MOVES[id]);
  if (!mv || !(mv.power > 0)) return '';
  const side = (m, stats) => ({ types: m.types, shadow: !!m.shadow, stats, boosts: { atk: 0, def: 0 } });
  const dmg = BattleCore.damage(side(mon, myBuild), side(rival, rb), mv);
  return ` <span class="mv-real" title="내 개체값 ${myBuild.ivs.join('/')} → ${esc(rival.ko)} 대표 개체 ${rb.ivs.join('/')} (HP ${rb.hp})">→ 실제 딜 <b>${dmg}</b> <small>확정 ${Math.ceil(rb.hp / dmg)}타</small></span>`;
}

function effLine(type, power, id) {
  const stab0 = mon.types.includes(type) ? 1.2 : 1;
  // 상대를 안 골랐으면 보통 / 반감 / 이중 반감일 때 위력을 나란히 보여 준다
  if (!foe.length) {
    const v = x => f1(power * stab0 * x);
    return `<span class="mv-eff cmp" title="위력 × 상성${stab0 > 1 ? ' × 자속(1.2)' : ''}">보통 <b>${v(1)}</b> · 반감 <b class="r">${v(0.625)}</b> · 이중반감 <b class="r">${v(0.390625)}</b></span>`;
  }
  const m = mult(type, foe);
  const stab = mon.types.includes(type) ? 1.2 : 1;
  const b = bucket(m);
  return `<span class="mv-eff ${b.cls}" title="위력 × 상성 × 자속(1.2)">상대에게 <b>${f1(power * m * stab)}</b> <small>${b.x}${stab > 1 ? ' · 자속 ×1.2' : ''}</small>${realLine(id)}</span>`;
}

function normalList(ids, recId) {
  return ids.map(id => {
    const [name, type, power, turns, gain] = MOVES[id];
    return `<li class="mv-item ${id === basis ? 'on' : ''}" data-id="${id}" tabindex="0" role="button" aria-pressed="${id === basis}">
      <i class="mv-dot ty ty-${type}" title="${esc(TKO(type))}"></i>
      <span class="mv-name">${esc(name)}${tags(id, type, id === recId)}</span>
      <span class="mv-stats"><b>${power}</b><small>위력</small><b>${turns}</b><small>턴</small><b class="gain">+${gain}</b><small>에너지</small></span>
      ${effLine(type, power, id)}
    </li>`;
  }).join('');
}

function specialList(ids, recIds) {
  const g = basis ? MOVES[basis][4] : 0;
  return ids.map(id => {
    const [name, type, power, energy, , buff] = MOVES[id];
    const taps = g ? tapCounts(g, energy).join('-') : '';
    // '+' 기술(메가 전용)은 이름 뒤에 +를 붙이고, 메가 레벨별 위력을 보여 준다
    const plus = window.BattleCore && BattleCore.isPlusMove(id);
    const label = plus && !/\+$/.test(name) ? name + '+' : name;
    // 위력이 레벨마다 커지니 DPE(위력÷에너지)도 같이 커진다
    const lv = BattleCore.MEGA_LEVELS;
    const mega = plus ? `<table class="mv-mega" aria-label="메가 레벨별 위력과 DPE">
      <tr><th>메가 레벨</th>${lv.map(m => `<td>${m.name}</td>`).join('')}</tr>
      <tr><th>위력</th>${lv.map(m => `<td><b>${Number((power * m.mult).toFixed(1))}</b></td>`).join('')}</tr>
      <tr><th>DPE</th>${lv.map(m => `<td><b>${f1(power * m.mult / energy)}</b></td>`).join('')}</tr>
    </table>` : '';
    return `<li class="mv-item sp">
      <i class="mv-dot ty ty-${type}" title="${esc(TKO(type))}"></i>
      <span class="mv-name">${esc(label)}${tags(id, type, recIds.includes(id))}</span>
      ${taps ? `<span class="mv-taps" title="이 기술을 쓰려면 노말어택을 몇 번씩 써야 하는지">노말어택 ${taps}회</span>` : ''}
      <span class="mv-stats"><b>${power}</b><small>위력</small><b class="cost">${energy}</b><small>에너지</small><b>${f1(power / energy)}</b><small>DPE</small></span>
      ${effLine(type, power, id)}
      ${buff || mega ? `<span class="mv-sub">${buffText(buff)}${mega ? `${buff ? '<br>' : ''}${mega}` : ''}</span>` : ''}
    </li>`;
  }).join('');
}

/* 타입만 직접 골랐으면 기술표는 숨긴다 */
function renderMoves() {
  const box = document.getElementById('mv-result');
  if (!mon) { box.innerHTML = ''; return; }
  const set = SETS[mon.id];
  if (!set) { box.innerHTML = '<p class="placeholder">이 포켓몬의 기술 정보가 없습니다.</p>'; return; }
  const [fast, charged, recFast, recCharged, elite] = set;
  const eff = id => MOVES[id][2] / MOVES[id][3];
  if (!basis || !fast.includes(basis)) basis = recFast || fast[0];

  // 추천을 맨 위로, 나머지는 효율(위력÷턴 또는 위력÷에너지) 높은 순
  const fs = fast.slice().sort((a, b) => (b === recFast) - (a === recFast) || eff(b) - eff(a));
  const cs = charged.slice().sort((a, b) => recCharged.includes(b) - recCharged.includes(a) || eff(b) - eff(a));
  const eliteNote = elite.length
    ? `<p class="mv-foot"><em class="mv-tag elite">대단한 기술머신</em> ${elite.map(id => esc(MOVES[id][0])).join(', ')} — 대단한 기술머신이 있어야 배울 수 있습니다</p>` : '';

  box.innerHTML = `
    <div class="mv-col">
      <h3>노말어택 <small>${fast.length}</small></h3>
      <ul class="mv-list" id="mv-normal">${normalList(fs, recFast)}</ul>
      <p class="mv-hint">누르면 그 노말어택 기준으로 오른쪽 횟수가 바뀝니다</p>
    </div>
    <div class="mv-col">
      <h3>스페셜어택 <small>${charged.length}</small></h3>
      <ul class="mv-list">${specialList(cs, recCharged)}</ul>
    </div>
    ${eliteNote}`;
}

const mvBox = document.getElementById('mv-result');
foeHost.innerHTML = T.order.map(t => `<button type="button" class="ty ty-${t}" data-t="${t}" aria-pressed="false">${esc(TKO(t))}</button>`).join('');
foeHost.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const t = b.dataset.t;
  if (foe.includes(t)) foe = foe.filter(x => x !== t);
  else foe = [...foe, t].slice(-2);
  // 타입을 직접 만지면 상대 포켓몬은 풀린다
  if (rival) { rival = null; urlSet('vs', null); if (window.IvPanel) IvPanel.setRival(null); }
  syncFoe();
  renderMoves();
});
setupSearch(document.getElementById('foe-mon'), m => setRival(m));
document.getElementById('foe-chosen').addEventListener('click', e => {
  if (e.target.closest('#foe-clear')) { foe = []; setRival(null); }
});
function pickBasis(e) {
  const li = e.target.closest('#mv-normal .mv-item'); if (!li) return false;
  basis = li.dataset.id; renderMoves(); return true;
}
mvBox.addEventListener('click', pickBasis);
mvBox.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && pickBasis(e)) e.preventDefault();
});

/* ------------------------------------------------------------------
   18 x 18 상성표
------------------------------------------------------------------ */

function buildChart() {
  const host = document.getElementById('type-table');
  const types = T.order;
  const mark = { super: '●', resist: '▲', double: '✕', neutral: '' };
  let cellIndex = 0;

  let html = '<thead><tr><th class="corner">방어↓ 공격→</th>' +
    types.map(a => `<th class="ty ty-${a}" data-atk="${a}">${esc(TKO(a))}</th>`).join('') + '</tr></thead><tbody>';
  for (const d of types) {
    html += `<tr><th class="ty ty-${d}" data-def="${d}">${esc(TKO(d))}</th>`;
    for (const a of types) {
      const b = bucket(T.chart[a][d]);
      html += `<td class="${b.cls}" data-atk="${a}" data-def="${d}" role="button" tabindex="${cellIndex++ === 0 ? '0' : '-1'}" aria-label="${esc(TKO(a))} 기술이 ${esc(TKO(d))} 타입을 공격: ${b.label} ${b.x}">${mark[b.cls]}</td>`;
    }
    html += '</tr>';
  }
  // 맨 아래: 이 타입 기술이 약점을 찌르는 타입 수
  html += '</tbody><tfoot><tr><td class="lbl">잡는 수</td>' +
    types.map(a => `<td>${types.filter(d => T.chart[a][d] > 1.1).length}</td>`).join('') + '</tr></tfoot>';
  host.innerHTML = html;

  // 칸을 누르면 같은 행·열을 강조하고 설명을 보여준다 (폰에는 hover가 없다)
  function selectCell(td) {
    host.querySelectorAll('td[data-atk]').forEach(cell => { cell.tabIndex = cell === td ? 0 : -1; });
    host.querySelectorAll('.sel,.hl').forEach(el => el.classList.remove('sel', 'hl'));
    td.classList.add('sel');
    const { atk, def } = td.dataset;
    host.querySelectorAll(`[data-atk="${atk}"],[data-def="${def}"]`).forEach(el => el.classList.add('hl'));
    const b = bucket(T.chart[atk][def]);
    document.getElementById('cell-detail').innerHTML =
      `${badge(atk)} 기술 → ${badge(def)} 타입 &nbsp;<b>${b.label}</b> ${b.x}`;
  }
  host.addEventListener('click', e => {
    const td = e.target.closest('td[data-atk]'); if (!td) return;
    selectCell(td);
  });
  host.addEventListener('keydown', e => {
    const td = e.target.closest('td[data-atk]'); if (!td) return;
    if (['Enter', ' '].includes(e.key)) {
      e.preventDefault();
      selectCell(td);
      return;
    }
    const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!move) return;
    e.preventDefault();
    const row = types.indexOf(td.dataset.def);
    const col = types.indexOf(td.dataset.atk);
    const nextRow = Math.max(0, Math.min(types.length - 1, row + move[0]));
    const nextCol = Math.max(0, Math.min(types.length - 1, col + move[1]));
    const next = host.querySelector(`td[data-def="${types[nextRow]}"][data-atk="${types[nextCol]}"]`);
    selectCell(next);
    next.focus();
  });
}

/* ------------------------------------------------------------------
   체급 — 지금 포맷의 CP 상한에서 만들 수 있는 최대 스탯곱(공×방×HP)이 비슷한 포켓몬
   1등 개체 기준. 개체값 4,096조합을 레벨 이분탐색으로 훑어서 전체 순위 목록을 한 번만 계산한다
------------------------------------------------------------------ */

const sizeBox = document.getElementById('size-result');
const sizeBody = document.getElementById('size-body');
const SIZE = { cmp: null, extra: {}, f: { p: true }, range: 0.05, all: 0, rows: [], ready: false, started: false };

function bestProduct(base, cap, maxLv, lo) {
  const top = Math.round((maxLv - 1) * 2);
  let best = null;
  for (let a = lo; a < 16; a++) for (let d = lo; d < 16; d++) for (let h = lo; h < 16; h++) {
    const A = base[0] + a, D = base[1] + d, H = base[2] + h;
    let l = 0, r = top;
    while (l < r) {                                   // CP 가 상한 이하인 가장 높은 레벨
      const m = (l + r + 1) >> 1, c = CPM[m];
      if (Math.floor(A * c * Math.sqrt(D * c) * Math.sqrt(H * c) / 10) <= cap) l = m; else r = m - 1;
    }
    const c = CPM[l], hp = Math.max(10, Math.floor(H * c)), p = A * c * D * c * hp;
    if (!best || p > best.p) best = { p, atk: A * c, def: D * c, hp, level: 1 + l / 2, ivs: [a, d, h], cp: Math.max(10, Math.floor(A * c * Math.sqrt(D * c) * Math.sqrt(H * c) / 10)) };
  }
  return best;
}

function computeSizes(done) {
  const lg = BattleCore.league();
  const uncapped = BattleCore.isUncapped(lg);
  const maxLv = BattleCore.maxLevel();
  const list = DATA.slice();
  let i = 0;
  (function step() {
    const end = Math.min(list.length, i + 40);
    for (; i < end; i++) {
      const m = list[i];
      const b = uncapped ? bestProduct(m.base, 1e9, maxLv, 15) : bestProduct(m.base, lg.cap, maxLv, m.ivFloor || 0);
      SIZE.rows.push(Object.assign({ mon: m }, b));
    }
    if (i < list.length) setTimeout(step, 0); else done();
  })();
}

const fmtN = n => n.toFixed(1);
/* 조건 칩 — 고른 값이 전부 범위 안인 포켓몬만 남긴다. 방체 = 방어×HP */
const METRICS = [
  ['p', '스탯곱', r => r.p],
  ['atk', '공격', r => eAtk(r.mon, r.atk)],
  ['def', '방어', r => eDef(r.mon, r.def)],
  ['hp', 'HP', r => r.hp],
  ['bulk', '방체', r => eDef(r.mon, r.def) * r.hp],
];
const activeMetrics = () => { const a = METRICS.filter(m => SIZE.f[m[0]]); return a.length ? a : [METRICS[0]]; };
const sizeRow = id => SIZE.rows.find(r => r.mon.id === id) || SIZE.extra[id] || (() => {
  const m = ALL.find(x => x.id === id); return m ? (SIZE.extra[id] = computeOne(m)) : null; })();
/* 그림자는 실전 공격 ×1.2 · 방어 ÷1.2 (스탯곱은 그대로, CMP 는 보정 전 공격) */
const eAtk = (m, x) => x * (m.shadow ? 1.2 : 1);
const eDef = (m, x) => x / (m.shadow ? 1.2 : 1);
const prodText = p => p >= 1e6 ? (p / 1e6).toFixed(2) + 'M' : (p / 1e3).toFixed(0) + 'K';

function renderSize() {
  if (!mon) { sizeBody.innerHTML = ''; return; }
  const lg = BattleCore.league();
  const pre = BattleCore.presets(mon);
  if (myBuild) pre.mine = myBuild;
  const lines = [['mine', '내 개체'], ['rank1', '1등 개체'], ['maxAtk', '공격 최대'], ['hundo', '15·15·15'], ['pvpoke', 'PvPoke 기본']]
    .filter(([k]) => pre[k]).map(([k, label]) => {
      const b = pre[k];
      return `<tr${k === 'mine' ? ' class="me"' : ''}><th>${label}</th><td>${b.ivs.join('/')}</td><td>${b.level}</td><td>${b.cp}</td>
        <td>${fmtN(eAtk(mon, b.atk))}</td><td>${fmtN(eDef(mon, b.def))}</td><td>${b.hp}</td><td><strong>${prodText(b.atk * b.def * b.hp)}</strong></td></tr>`;
    }).join('');
  const head = `<h3>체급·개체값 <small>${esc(FORMAT.ko)} · CP ${lg.cap >= 10000 ? '제한 없음' : lg.cap}</small></h3>
    <div class="size-scroll"><table class="size-tbl">
      <thead><tr><th></th><th>개체값</th><th>Lv</th><th>CP</th><th>공격</th><th>방어</th><th>HP</th><th>스탯곱</th></tr></thead>
      <tbody>${lines}</tbody></table></div>`;

  let near = '<p class="placeholder">비슷한 체급을 계산하는 중…</p>';
  if (SIZE.ready) {
    const me = SIZE.rows.find(r => r.mon.id === mon.id) || computeOne(mon);
    const ms = activeMetrics();
    const rel = (r, m) => m[2](r) / m[2](me) - 1;
    const rows = SIZE.rows.filter(r => r.mon.id !== mon.id && ms.every(m => Math.abs(rel(r, m)) <= SIZE.range))
      .map(r => ({ r, s: ms.reduce((t, m) => t + Math.abs(rel(r, m)), 0) })).sort((x, y) => x.s - y.s).map(x => x.r);
    const shown = SIZE.all ? rows : rows.slice(0, 20);
    const pc = v => (v >= 0 ? '+' : '') + (v * 100).toFixed(1) + '%';
    near = `<div class="size-ctl">
        <b>비슷한 포켓몬 찾기</b> <small>${ms.map(m => m[1]).join(' · ')} ±${Math.round(SIZE.range * 100)}% 이내 · ${rows.length}마리</small>
        <span class="size-range">${[0.03, 0.05, 0.1].map(v => `<button type="button" data-r="${v}" class="${v === SIZE.range ? 'on' : ''}">±${v * 100}%</button>`).join('')}</span>
      </div>
      <div class="size-chips" role="group" aria-label="비슷해야 하는 조건">${METRICS.map(m =>
        `<button type="button" data-m="${m[0]}" class="${SIZE.f[m[0]] ? 'on' : ''}" aria-pressed="${!!SIZE.f[m[0]]}">${m[1]}</button>`).join('')}</div>
      <ul class="size-list">${shown.map(r => `<li class="size-item ${SIZE.cmp === r.mon.id ? 'on' : ''}" tabindex="0" role="button" aria-pressed="${SIZE.cmp === r.mon.id}" data-id="${esc(r.mon.id)}">
          <span class="size-name">${nameHtml(r.mon)}<small class="size-diffs">${ms.map(m => { const v = rel(r, m); return `${m[1]} <b class="${Math.abs(v) < 0.0005 ? '' : v > 0 ? 'up' : 'dn'}">${pc(v)}</b>`; }).join(' · ')}</small></span>
          <span class="size-stat">${fmtN(eAtk(r.mon, r.atk))} · ${fmtN(eDef(r.mon, r.def))} · ${r.hp}</span>
          <span class="size-rank">${r.mon.rank ? r.mon.rank + '위' : '순위 외'}</span></li>`
      ).join('') || '<li class="placeholder">이 조건에 맞는 포켓몬이 없어요. 범위를 넓히거나 조건을 줄여 보세요.</li>'}</ul>
      ${rows.length > 20 ? `<button type="button" class="size-more">${SIZE.all ? '접기' : `전체 ${rows.length}마리 보기`}</button>` : ''}
      <p class="mv-hint">공격 · 방어 · HP는 각 포켓몬 1등 개체 기준이에요. 누르면 위에서 나란히 비교합니다. 칩을 여러 개 고르면 전부 비슷한 포켓몬만 남아요 (방체 = 방어×HP)</p>`;
    near = sizeCompare(me) + near;
  }
  sizeBody.innerHTML = `<div class="size-panel">${head}${near}</div>`;
}

function sizeCompare(me) {
  const o = SIZE.cmp && sizeRow(SIZE.cmp);
  if (!o) return '<p class="mv-hint size-cmp-hint">아래 목록에서 포켓몬을 누르면 체급을 나란히 비교해요.</p>';
  const row = (label, a, b, f, higherBetter = true) => {
    const d = b - a, pct = a ? d / a * 100 : 0;
    const cls = Math.abs(pct) < 0.05 ? '' : (d > 0) === higherBetter ? 'up' : 'dn';
    return `<tr><th>${label}</th><td>${f(a)}</td><td>${f(b)}</td><td class="${cls}">${d === 0 ? '—' : (d > 0 ? '+' : '') + pct.toFixed(1) + '%'}</td></tr>`;
  };
  const n1 = x => x.toFixed(1), n0 = x => String(Math.round(x));
  return `<div class="size-cmp">
    <div class="size-cmp-head"><b>체급 비교</b>
      <span><button type="button" class="size-go" data-id="${esc(o.mon.id)}">${esc(o.mon.ko)}로 보기</button>
      <button type="button" class="size-off" aria-label="비교 닫기">✕</button></span></div>
    <div class="size-scroll"><table class="size-tbl">
      <thead><tr><th></th><th>${esc(mon.ko)}</th><th>${esc(o.mon.ko)}</th><th>차이</th></tr></thead>
      <tbody>
        ${row(mon.shadow || o.mon.shadow ? '공격(실전)' : '공격', eAtk(mon, me.atk), eAtk(o.mon, o.atk), n1)}${row(mon.shadow || o.mon.shadow ? '방어(실전)' : '방어', eDef(mon, me.def), eDef(o.mon, o.def), n1)}${row('HP', me.hp, o.hp, n0)}
        ${row('스탯곱', me.p, o.p, prodText)}${mon.shadow || o.mon.shadow ? row('공격(CMP)', me.atk, o.atk, n1) : ''}${row('CP', me.cp, o.cp, n0)}
        <tr><th>레벨</th><td>${me.level}</td><td>${o.level}</td><td></td></tr>
        <tr><th>1등 개체값</th><td>${me.ivs.join('/')}</td><td>${o.ivs.join('/')}</td><td></td></tr>
        <tr><th>종족값</th><td>${mon.base.join('/')}</td><td>${o.mon.base.join('/')}</td><td></td></tr>
        <tr><th>순위</th><td>${mon.rank ? mon.rank + '위' : '외'}</td><td>${o.mon.rank ? o.mon.rank + '위' : '외'}</td><td></td></tr>
      </tbody></table></div>
    <p class="mv-hint">방어·HP가 높으면 오래 버텨요. 스탯곱이 같아도 공격과 방어·HP 균형이 달라요.${mon.shadow || o.mon.shadow ? ' 그림자는 실전 공격 ×1.2 · 방어 ÷1.2라 스탯곱은 같고 공격은 높고 방어는 낮아요. 차징 우선권(CMP)은 보정 전 공격으로 비교해요.' : ''}</p></div>`;
}

function computeOne(m) {
  const lg = BattleCore.league();
  const b = BattleCore.isUncapped(lg) ? bestProduct(m.base, 1e9, BattleCore.maxLevel(), 15) : bestProduct(m.base, lg.cap, BattleCore.maxLevel(), m.ivFloor || 0);
  return Object.assign({ mon: m }, b);
}

sizeBox.addEventListener('click', e => {
  const r = e.target.closest('.size-range button');
  if (r) { SIZE.range = Number(r.dataset.r); renderSize(); return; }
  const chip = e.target.closest('.size-chips button');
  if (chip) { const k = chip.dataset.m; if (SIZE.f[k]) delete SIZE.f[k]; else SIZE.f[k] = true; SIZE.all = 0; renderSize(); return; }
  if (e.target.closest('.size-more')) { SIZE.all = !SIZE.all; renderSize(); return; }
  if (e.target.closest('.size-off')) { SIZE.cmp = null; renderSize(); return; }
  const go = e.target.closest('.size-go');
  if (go) { const m = ALL.find(x => x.id === go.dataset.id); if (m) { paintMon(m); syncUrl(); scrollTo({ top: 0, behavior: 'smooth' }); } return; }
  const li = e.target.closest('.size-item');
  if (li) { SIZE.cmp = SIZE.cmp === li.dataset.id ? null : li.dataset.id; renderSize(); }
});
setupSearch(sizeBox, m => { if (m && mon && m.id !== mon.id) { SIZE.cmp = m.id; renderSize(); } });
sizeBox.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.size-item')) { e.preventDefault(); e.target.closest('.size-item').click(); }
});


function sizeInit(m) {
  if (!m || SIZE.cmp === m.id) SIZE.cmp = null;
  renderSize();
  if (m && !SIZE.started) { SIZE.started = true; computeSizes(() => { SIZE.ready = true; renderSize(); }); }
}

/* ------------------------------------------------------------------ */

buildPick(defHost);
buildChart();
setupSearch(document.getElementById('src-mon'), m => { paintMon(m); syncUrl(); });
document.querySelector('#src-mon .clear').addEventListener('click', () => { paintMon(null); syncUrl(); });

if (VIEWS.some(([k]) => k === urlGet('tab'))) view = urlGet('tab');
// 지점이 개체값 탭 안에 있던 때의 주소(tab=iv&sub=atk)
if (view === 'iv' && ['atk', 'def', 'hp'].includes(urlGet('sub'))) { view = 'pt'; urlSet('tab', 'pt'); }
const urlTypes = (urlGet('t') || '').split(',').filter(t => T.order.includes(t)).slice(0, 2);
if (!monFromUrl('p') && urlTypes.length) { document.getElementById('def-fold').open = true; setPick(defHost, urlTypes); render(); }
else paintMon(monFromUrl('p') || byRank(1));
if (monFromUrl('vs') && mon) setRival(monFromUrl('vs')); else syncFoe();
