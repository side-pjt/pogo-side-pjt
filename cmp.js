'use strict';

/* ------------------------------------------------------------------
   CMP (Charge Move Priority)

   같은 턴에 양쪽이 차징기를 쓰면 공격 실수치가 높은 쪽이 먼저 나간다.
   PvPoke 시뮬레이터도 그냥 stats.atk 끼리 비교한다:
       if (poke.stats.atk > opponent.stats.atk) priority++

   두 가지를 기억할 것:
   - 그림자는 CMP에 영향이 없다. shadowAtkMult는 데미지 계산에서만 곱해진다
   - 공격 실수치가 정확히 같으면 어느 쪽도 우선권이 없다 (사실상 랜덤)

   공격 실수치 = (종족값공격 + 공격개체값) x CPM(레벨)
   CP         = floor(공격 x sqrt(방어) x sqrt(HP) / 10)   ※ HP는 내림하기 전 값. 화면의 HP·스탯곱은 내림한 값
   1,152종 전부 PvPoke 수치와 대조해 검증한 식이다.
------------------------------------------------------------------ */

function buildsFor(mon) {
  return BattleCore.allBuilds(mon);
}

/* 프리셋 세 가지 */
function presets(mon) {
  return BattleCore.presets(mon);
}

/* 상대 개체값을 모를 때: 전체 조합 대비 내가 이기는 비율과 공격 개체값별 판정 */
function spread(myAtk, foe) {
  const all = buildsFor(foe);
  let win = 0, tie = 0;
  const perAtkIV = Array.from({ length: 16 }, () => ({ win: 0, total: 0 }));

  for (const b of all) {
    const slot = perAtkIV[b.ivs[0]];
    slot.total++;
    if (myAtk > b.atk) { win++; slot.win++; }
    else if (Math.abs(myAtk - b.atk) < 1e-9) tie++;
  }
  return { total: all.length, win, tie, lose: all.length - win - tie, perAtkIV };
}

/* ------------------------------------------------------------------
   상태
------------------------------------------------------------------ */

const PRESET_LABEL = { rank1: '1등 개체', maxAtk: '공격 최대', hundo: '15·15·15', pvpoke: 'PvPoke 기본', custom: '직접 입력' };

const S = {
  mode: 'spread',                                  // spread | head
  me: { mon: null, preset: 'rank1', ivs: [0, 15, 15] },
  foe: { mon: null, preset: 'rank1', ivs: [0, 15, 15] },
};

function buildOf(side) {
  const st = S[side];
  if (!st.mon) return null;
  if (st.preset === 'custom') return BattleCore.bestBuild(st.mon.base, st.ivs, FORMAT.cp);
  return presets(st.mon)[st.preset];
}

/* ------------------------------------------------------------------
   선택 UI
------------------------------------------------------------------ */

function setupSide(root, side) {
  const chosen = root.querySelector('.chosen');
  const ivBox = root.querySelector('.ivs');

  setupSearch(root, mon => { S[side].mon = mon; paintSide(root, side); render(); urlSet(side, mon && mon.id); });

  root.querySelector('.clear').addEventListener('click', () => {
    S[side].mon = null;
    chosen.hidden = true;
    ivBox.hidden = true;
    render();
    urlSet(side, null);
  });

  // 프리셋 버튼
  root.querySelectorAll('.preset').forEach(btn => {
    btn.addEventListener('click', () => {
      S[side].preset = btn.dataset.preset;
      paintSide(root, side);
      render();
    });
  });

  // 개체 순위 — 몇 등 개체인지 적으면 그 개체값으로 바꾼다
  const rankInp = root.querySelector('.iv-rank-input');
  rankInp.addEventListener('input', () => {
    const n = ivRankInput(rankInp);
    if (n == null || !S[side].mon) return;
    S[side].ivs = ivsOfRank(S[side].mon, n);
    S[side].preset = 'custom';
    root.querySelectorAll('.iv-input').forEach((inp, i) => { inp.value = S[side].ivs[i]; });
    paintSide(root, side);
    render();
  });
  rankInp.addEventListener('change', () => { rankInp.value = S[side].mon ? ivRankOf(S[side].mon, S[side].ivs) || '' : ''; });

  // 직접 입력 슬라이더
  root.querySelectorAll('.iv-input').forEach((inp, i) => {
    inp.addEventListener('input', () => {
      S[side].ivs[i] = Math.max(0, Math.min(15, parseInt(inp.value, 10) || 0));
      S[side].preset = 'custom';
      paintSide(root, side);
      render();
    });
  });
}

function paintSide(root, side) {
  const st = S[side];
  const chosen = root.querySelector('.chosen');
  const ivBox = root.querySelector('.ivs');
  if (!st.mon) { chosen.hidden = true; ivBox.hidden = true; return; }

  chosen.hidden = false;
  chosen.querySelector('.chosen-img').src = 'images/' + encodeURIComponent(st.mon.img);
  chosen.querySelector('.chosen-img').alt = `${st.mon.ko} 이미지`;
  chosen.querySelector('.chosen-name').innerHTML = nameHtml(st.mon);
  chosen.querySelector('.chosen-rank').textContent = `${rankText(st.mon)} · ${st.mon.types.join(' / ')}${st.mon.mega ? ' · 메가 전투용 CP 보정 미반영' : ''}`;

  // 상대 쪽은 '전체 비교' 모드에서 개체값을 받지 않는다
  const needIV = side === 'me' || S.mode === 'head';
  const hint = root.querySelector('.side-hint');
  ivBox.hidden = !needIV;
  if (hint) hint.hidden = needIV;
  if (!needIV) return;

  // PvPoke 기본 프리셋은 메가 폼에서만 보인다
  const pvBtn = root.querySelector('.preset[data-preset="pvpoke"]');
  if (pvBtn) pvBtn.hidden = !st.mon.pvIv;
  if (st.preset === 'pvpoke' && !st.mon.pvIv) st.preset = 'rank1';

  root.querySelectorAll('.preset').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.preset === st.preset)));

  const b = buildOf(side);
  if (st.preset !== 'custom') {
    root.querySelectorAll('.iv-input').forEach((inp, i) => { inp.value = b.ivs[i]; });
    st.ivs = b.ivs.slice();
  }
  const rankInp = root.querySelector('.iv-rank-input');
  if (document.activeElement !== rankInp) rankInp.value = ivRankOf(st.mon, b.ivs) || '';   // 적는 중에는 건드리지 않는다
  root.querySelector('.iv-summary').textContent =
    `${b.ivs.join(' / ')} · Lv${b.level} · CP ${b.cp} · 공격 ${b.atk.toFixed(1)}`;
}

/* ------------------------------------------------------------------
   결과
------------------------------------------------------------------ */

function render() {
  const box = document.getElementById('cmp-result');
  const me = S.me.mon, foe = S.foe.mon;

  renderMulti();
  if (!me || !foe) {
    box.innerHTML = '<p class="placeholder">양쪽 포켓몬을 고르면 CMP 결과가 나옵니다.</p>';
    return;
  }

  const mb = buildOf('me');
  box.innerHTML = S.mode === 'head' ? renderHead(me, foe, mb) : renderSpread(me, foe, mb);
}

/* ------------------------------------------------------------------
   인기 포켓몬 한꺼번에 비교 — 내 빌드 하나를 상위 N마리와 전부 맞붙인다
------------------------------------------------------------------ */

/* 그림자는 공격 실수치가 같아 CMP가 똑같다 — 일반과 그림자를 한 줄로 합친다.
   목록 순서는 처음 나온 쪽을 따르고, 일반 폼이 있으면 그 폼을 대표로 쓴다 */
const baseIdOf = m => m.id.replace(/_shadow$/, '');
const MON_BY_ID = new Map(DATA.map(m => [m.id, m]));
/* 그림자만 목록에 있어도 대표는 일반 폼으로 — CMP가 같으니 일반 이름으로 보여 준다 */
function preferBase(pool) {
  for (const g of pool) {
    if (!g.mon.shadow) continue;
    const base = MON_BY_ID.get(baseIdOf(g.mon));
    if (base && !base.shadow) { g.alt = g.mon; g.mon = base; }
  }
  return pool.filter(g => g.mon !== S.me.mon && g.alt !== S.me.mon);
}
function collapseShadow(list) {
  const groups = new Map();
  for (const m of list) {
    const key = baseIdOf(m);
    const g = groups.get(key) || { mon: null, alt: null };
    if (m.shadow) g.alt = m; else g.mon = m;
    groups.set(key, g);
  }
  return [...groups.values()].map(g => (g.mon ? { mon: g.mon, alt: g.alt } : { mon: g.alt, alt: null }));
}

const M = { token: 0, n: 20, sort: 'rank', foe: 'rank1', band: 'top', range: 100 };
/* 경합 구간: 상대 개체 범위 안에서 내가 이기는 비율 */
const BAND = {
  any: s => s > 0 && s < 1,
  close: s => s >= 0.3 && s <= 0.7,
  win: s => s > 0.7 && s < 1,
  lose: s => s > 0 && s < 0.3,
};

/* 상대 개체를 스탯곱 상위 K등으로 줄여 비교 (K=0이면 전부). 실제로 쓰는 개체만 본다 */
function spreadTop(myAtk, foe, K) {
  const all = buildsFor(foe);
  const use = K ? all.slice(0, K) : all;
  let win = 0, tie = 0;
  const perAtkIV = Array.from({ length: 16 }, () => ({ win: 0, total: 0 }));
  for (const b of use) {
    const slot = perAtkIV[b.ivs[0]];
    slot.total++;
    if (myAtk > b.atk) { win++; slot.win++; }
    else if (Math.abs(myAtk - b.atk) < 1e-9) tie++;
  }
  return { total: use.length, win, tie, lose: use.length - win - tie, perAtkIV };
}

/* 정수 목록을 '0~6, 9' 꼴로 */
function spanText(ivs) {
  const parts = [];
  for (let i = 0; i < ivs.length; i++) {
    let j = i;
    while (j + 1 < ivs.length && ivs[j + 1] === ivs[j] + 1) j++;
    parts.push(j > i ? `${ivs[i]}~${ivs[j]}` : `${ivs[i]}`);
    i = j;
  }
  return parts.join(', ');
}

/* 이 종의 공격 실수치 범위 안에 내 공격이 들어오나 — 빠른 거름망 (정확한 판정은 뒤에서).
   같은 공격 개체값에서는 방어·HP가 낮을수록 레벨이 올라가 공격이 커진다 */
const atkRange = new Map();
function canContest(mon, myAtk) {
  const key = mon.id + ':' + FORMAT.cp;
  let r = atkRange.get(key);
  if (!r) {
    const lo = mon.ivFloor || 0;
    let min = Infinity, max = -Infinity;
    for (let a = lo; a < 16; a++) {
      min = Math.min(min, BattleCore.bestBuild(mon.base, [a, 15, 15], FORMAT.cp).atk);
      max = Math.max(max, BattleCore.bestBuild(mon.base, [a, lo, lo], FORMAT.cp).atk);
    }
    r = { min, max };
    atkRange.set(key, r);
  }
  return myAtk > r.min - 1e-9 && myAtk < r.max + 1e-9;
}

function renderMulti() {
  const body = document.getElementById('multi-body');
  const sec = document.getElementById('cmp-multi');
  sec.querySelectorAll('[data-for]').forEach(el => { el.hidden = el.dataset.for !== (S.mode === 'head' ? 'head' : 'spread'); });
  // 알아요 모드는 결과가 이김/짐뿐이라 비율 구간(팽팽·유리·불리)이 없다
  sec.querySelectorAll('[data-spread-only]').forEach(el => { el.hidden = S.mode === 'head'; el.disabled = S.mode === 'head'; });
  if (S.mode === 'head' && ['close', 'win', 'lose'].includes(M.band)) M.band = 'any';
  sec.querySelectorAll('select[data-key]').forEach(sel => { sel.value = String(M[sel.dataset.key]); });
  if (!S.me.mon) { body.innerHTML = '<p class="placeholder">내 포켓몬을 고르면 비교가 나옵니다.</p>'; return; }

  const mb = buildOf('me');
  const all = [];
  const q = (document.getElementById('multi-q').value || '').trim().toLowerCase();
  // 경합 구간을 고르면 상위 N에 묶지 않고 순위가 있는 전체에서 찾는다. 이름을 적으면 순위 밖까지 전체에서 찾는다
  const scanAll = M.band !== 'top';
  let pool;   // [{ mon, alt }] — alt 는 같이 묶인 그림자 폼
  const notMe = m => m !== S.me.mon;
  if (q) pool = collapseShadow(DATA.filter(m => notMe(m) && (m.ko.toLowerCase().includes(q) || (m.en || '').toLowerCase().includes(q)))).slice(0, 150);
  else if (scanAll) pool = collapseShadow(DATA.filter(m => m.rank && notMe(m) && canContest(m, mb.atk)));
  else {
    // 일반·그림자를 합치면 줄어드니, 목표 마릿수가 찰 때까지 순위를 내려가며 모은다
    pool = []; const seen = new Set();
    for (let r = 1; r <= DATA.length && pool.length < M.n; r++) {
      const m = byRank(r);
      if (!m || !notMe(m) || seen.has(m)) continue;
      seen.add(m);
      const key = baseIdOf(m);
      let g = pool.find(x => baseIdOf(x.mon) === key);
      if (!g) { g = { mon: m, alt: null }; pool.push(g); }
      else if (m.shadow) g.alt = m; else { g.alt = g.mon.shadow ? g.mon : g.alt; g.mon = m; }
    }
  }
  pool = preferBase(pool);
  const token = ++M.token;
  const rowOf = mon => {
    if (S.mode === 'head') {
      const b = presets(mon)[M.foe] || presets(mon).rank1;
      const mine = mb.atk, d = mine - b.atk;
      const share = Math.abs(d) < 1e-9 ? 0.5 : d > 0 ? 1 : 0;
      // 경합: 상대 개체 프리셋마다 결과가 갈리면 (1등 개체는 지는데 공격 최대는 이기는 식)
      const ps = presets(mon);
      const outs = ['rank1', 'maxAtk', 'hundo'].filter(k => ps[k]).map(k => Math.sign(mine - ps[k].atk));
      const contested = new Set(outs).size > 1;
      return { mon, share, b, tie: Math.abs(d) < 1e-9, contested, closeness: contested ? 0 : 1 };
    }
    const sp = spreadTop(mb.atk, mon, M.range);
    const share = sp.win / sp.total;
    return { mon, share, sp, contested: BAND.any(share), closeness: Math.abs(share - 0.5) };
  };
  // 수백 마리도 화면이 멈추지 않게 조금씩 계산한다
  let i = 0;
  const step = () => {
    if (token !== M.token) return;           // 그 사이 조건이 바뀌었으면 버린다
    const end = Math.min(i + 20, pool.length);
    for (; i < end; i++) { const r = rowOf(pool[i].mon); r.alt = pool[i].alt; all.push(r); }
    if (i < pool.length) {
      body.innerHTML = `<p class="multi-sum">계산 중… ${i} / ${pool.length}</p>`;
      setTimeout(step, 0);
    } else finish();
  };
  const finish = () => {
  let rows = scanAll ? all.filter(x => S.mode === 'head' ? x.contested : BAND[M.band](x.share)) : all;
  if (M.sort === 'win') rows.sort((a, b) => a.share - b.share || a.mon.rank - b.mon.rank);
  if (M.sort === 'close') rows.sort((a, b) => a.closeness - b.closeness || a.mon.rank - b.mon.rank);
  const total = rows.length;
  if (scanAll && !q) rows = rows.slice(0, M.n);
  if (q) rows = rows.slice(0, 120);

  const cell = x => {
    const pct = (x.share * 100).toFixed(x.share === 0 || x.share === 1 ? 0 : 1);
    const cls = x.share >= 1 ? 'all' : x.share <= 0 ? 'none' : 'some';
    const label = S.mode === 'head'
      ? (x.tie ? '동점' : x.share ? '내가 먼저' : '상대가 먼저')
      : `${pct}%`;
    const sub = S.mode === 'head'
      ? `${x.b.ivs.join('/')} · 공격 ${x.b.atk.toFixed(1)}`
      : (x.share >= 1 ? '전부 이김' : x.share <= 0 ? '전부 짐' : `${x.sp.win}/${x.sp.total}`);
    // 갈림길: 상대 공격 개체값이 어디까지면 내가 이기는지
    let edge = '';
    if (S.mode !== 'head' && x.contested) {
      const win = x.sp.perAtkIV.map((p, iv) => [p, iv]).filter(([p]) => p.total && p.win === p.total).map(([, iv]) => iv);
      const lose = x.sp.perAtkIV.map((p, iv) => [p, iv]).filter(([p]) => p.total && p.win === 0).map(([, iv]) => iv);
      edge = win.length ? `상대 공격 ${spanText(win)}이면 전부 이김` : `상대 공격 ${spanText(lose)}이면 전부 짐`;
    } else if (S.mode === 'head' && x.contested) edge = '상대 개체에 따라 갈림';
    return `<button type="button" class="multi-row ${cls}${S.foe.mon === x.mon ? ' picked' : ''}" data-id="${esc(String(x.mon.id))}">
      <img src="images/${encodeURIComponent(x.mon.img)}" alt="" loading="lazy">
      <span class="multi-name"><b>${esc(x.mon.ko)}</b><small>${x.mon.rank ? x.mon.rank + '위' : '순위 외'}${x.alt ? ` · 그림자 ${x.alt.rank ? x.alt.rank + '위' : '순위 외'}` : ''} · ${esc(x.mon.types.join('/'))}</small>${edge ? `<small class="edge">${edge}</small>` : ''}</span>
      <span class="multi-bar"><i style="width:${(x.share * 100).toFixed(1)}%"></i></span>
      <span class="multi-val"><b>${label}</b><small>${sub}</small></span>
    </button>`;
  };

  const wins = rows.filter(x => x.share >= 1).length, loses = rows.filter(x => x.share <= 0).length;
  body.innerHTML =
    `<p class="multi-sum">내 <b>${esc(S.me.mon.ko)}</b> 공격 <b>${mb.atk.toFixed(1)}</b> · ` +
    (q ? `‘${esc(q)}’ 검색 결과 <b>${rows.length}</b>마리${rows.length ? '' : ' — 조건(어떤 상대)에 맞는 상대가 없습니다'}</p>` : scanAll ? `전체 순위에서 조건에 맞는 <b>${total}</b>마리 중 <b>${rows.length}</b>마리를 보여 줍니다${S.mode === 'head' ? '' : ` · 상대 개체 ${M.range ? '스탯곱 상위 ' + M.range + '등' : '전체'} 기준`}</p>` : `${rows.length}마리 중 전부 이김 <b>${wins}</b> · 전부 짐 <b>${loses}</b> · 그 사이 <b>${rows.length - wins - loses}</b></p>`) +
    `<div class="multi-list">${rows.map(cell).join('')}</div>`;
  };
  step();
}

document.getElementById('multi-q').addEventListener('input', () => {
  clearTimeout(M.qt);
  M.qt = setTimeout(renderMulti, 200);
});

document.getElementById('cmp-multi').addEventListener('change', e => {
  const sel = e.target.closest('select[data-key]');
  if (!sel) return;
  const k = sel.dataset.key;
  M[k] = ['n', 'range'].includes(k) ? +sel.value : sel.value;
  renderMulti();
});

document.getElementById('cmp-multi').addEventListener('click', e => {
  const row = e.target.closest('.multi-row');
  if (row) {
    const mon = DATA.find(m => String(m.id) === row.dataset.id);
    if (!mon) return;
    S.foe.mon = mon;
    paintSide(document.querySelector('.cmp-picker[data-side="foe"]'), 'foe');
    urlSet('foe', mon.id);
    render();
    document.querySelector('.bench').scrollIntoView({ behavior: 'smooth', block: 'start' });   // 결과가 화면 위에 있어서 눌러도 안 바뀐 것처럼 보이지 않게
    return;
  }
});

function verdict(mine, theirs) {
  if (Math.abs(mine - theirs) < 1e-9)
    return { cls: 'tie', text: '동점 — 랜덤', note: '공격 실수치가 완전히 같아 어느 쪽도 우선권이 없습니다.' };
  return mine > theirs
    ? { cls: 'free', text: '내가 먼저', note: '같은 턴에 차징기를 쓰면 내 기술이 먼저 나갑니다.' }
    : { cls: 'blocked', text: '상대가 먼저', note: '같은 턴에 차징기를 쓰면 상대 기술이 먼저 나갑니다.' };
}

function renderHead(me, foe, mb) {
  const fb = buildOf('foe');
  const v = verdict(mb.atk, fb.atk);
  const diff = Math.abs(mb.atk - fb.atk).toFixed(2);

  return `
    <div class="cmp-head">
      ${sideCard(me, mb, S.me.preset, '내')}
      <div class="vs">VS</div>
      ${sideCard(foe, fb, S.foe.preset, '상대')}
    </div>
    <div class="verdict ${v.cls}">${v.text}</div>
    <p class="answer-sub">${v.note} 공격 실수치 차이 ${diff}</p>`;
}

function sideCard(mon, b, preset, label) {
  return `<div class="cmp-side">
    <div class="cmp-side-label">${label}</div>
    <img src="images/${encodeURIComponent(mon.img)}" alt="${esc(mon.ko)} 이미지">
    <strong>${esc(mon.ko)}</strong>
    <div class="cmp-atk">${b.atk.toFixed(1)}</div>
    <div class="cmp-meta">${esc(PRESET_LABEL[preset])} · ${b.ivs.join('/')} · Lv${b.level}</div>
  </div>`;
}

function renderSpread(me, foe, mb) {
  const sp = spread(mb.atk, foe);
  const pctOf = n => (n / sp.total * 100).toFixed(1);
  const pct = pctOf(sp.win);
  const fp = presets(foe);

  // 이김·동점·짐 비율을 막대 한 줄로
  const bar = `<div class="wl">` +
    (sp.win ? `<i class="w" style="flex:${sp.win}"></i>` : '') +
    (sp.tie ? `<i class="t" style="flex:${sp.tie}"></i>` : '') +
    (sp.lose ? `<i class="l" style="flex:${sp.lose}"></i>` : '') + `</div>` +
    `<div class="wl-legend">` +
    `<span><i class="w"></i>이김 <b>${pctOf(sp.win)}%</b></span>` +
    (sp.tie ? `<span><i class="t"></i>동점 <b>${pctOf(sp.tie)}%</b></span>` : '') +
    `<span><i class="l"></i>짐 <b>${pctOf(sp.lose)}%</b></span></div>`;

  // 상대 공격 개체값 구간별로 전부 승 / 일부 승 / 전부 패를 한 문장으로
  const span = ivs => {
    const parts = [];
    for (let i = 0; i < ivs.length; i++) {
      let j = i;
      while (j + 1 < ivs.length && ivs[j + 1] === ivs[j] + 1) j++;
      parts.push(j > i ? `${ivs[i]}~${ivs[j]}` : `${ivs[i]}`);
      i = j;
    }
    return `<b>${parts.join(', ')}</b>`;
  };
  const group = kind => sp.perAtkIV.map((s, iv) => [s, iv])
    .filter(([s]) => (kind === 'all' ? s.win === s.total : kind === 'none' ? s.win === 0 : s.win > 0 && s.win < s.total))
    .map(([, iv]) => iv);
  const ga = group('all'), gs = group('some'), gn = group('none');
  const bits = [];
  if (ga.length) bits.push(`${span(ga)}이면 전부 이기고`);
  if (gs.length) bits.push(`${span(gs)}이면 일부만 이기고`);
  if (gn.length) bits.push(`${span(gn)}이면 전부 집니다`);
  const bound = ga.length === 16 ? '상대 공격 개체값이 몇이어도 내가 먼저입니다.'
    : '상대 공격 개체값이 ' + bits.join(' ').replace(/고$/, '고').replace(/고 전부 집니다/, '고 전부 집니다') + '.';

  // 공격 개체값별 — 내가 전부 이기는지 / 일부만인지 / 전부 지는지
  const strip = sp.perAtkIV.map((s, iv) => {
    const cls = s.win === s.total ? 'all' : s.win === 0 ? 'none' : 'some';
    return `<span class="iv-cell ${cls}" aria-label="공격 개체값 ${iv}: ${s.total}개 중 ${s.win}개 승">${iv}</span>`;
  }).join('');

  const rows = [['rank1', '1등 개체'], ['maxAtk', '공격 최대'], ['hundo', '15·15·15'], ['pvpoke', 'PvPoke 기본']].filter(([k]) => fp[k]).map(([k, name]) => {
    const b = fp[k];
    const v = verdict(mb.atk, b.atk);
    return `<tr>
      <td>${name}</td>
      <td>${b.ivs.join('/')} · Lv${b.level}</td>
      <td>${b.atk.toFixed(1)}</td>
      <td class="${v.cls}">${v.text}</td>
    </tr>`;
  }).join('');

  return `
    <div class="matchup">
      <div>내 <b>${esc(me.ko)}</b> · ${esc(PRESET_LABEL[S.me.preset])}
        ${mb.ivs.join('/')} · Lv${mb.level} · 공격 <b>${mb.atk.toFixed(1)}</b></div>
      <div>상대 <b>${esc(foe.ko)}</b> · 개체값 전체 ${sp.total}조합과 비교</div>
    </div>

    <div class="answer-label">내가 CMP를 이길 확률</div>
    <div class="answer"><span class="k">${pct}%</span> 내가 먼저</div>
    ${bar}
    <p class="answer-sub">상대 개체값을 모를 때, 가능한 ${sp.total.toLocaleString()}조합 전체와 비교한 값입니다.</p>

    <div class="iv-strip-wrap">
      <div class="iv-strip-label">상대 공격 개체값별</div>
      <div class="iv-strip">${strip}</div>
      <p class="bound">${bound}</p>
      <div class="legend">
        <span><i class="sw all"></i>전부 승</span>
        <span><i class="sw some"></i>일부 승</span>
        <span><i class="sw none"></i>전부 패</span>
      </div>
    </div>

    <p class="scroll-hint">표를 좌우로 밀어 전체 내용을 확인하세요.</p>
    <div class="table-scroll" tabindex="0" aria-label="상대 빌드별 CMP 결과, 가로로 스크롤 가능">
      <table class="cmp-table">
        <thead><tr><th>상대 빌드</th><th>개체값</th><th>공격</th><th>결과</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

/* ------------------------------------------------------------------ */

document.querySelectorAll('.cmp-picker').forEach(el => setupSide(el, el.dataset.side));

document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    S.mode = btn.dataset.mode;
    document.querySelectorAll('.mode-btn').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.mode === S.mode)));
    document.querySelectorAll('.cmp-picker').forEach(el => paintSide(el, el.dataset.side));
    render();
  });
});

// 기본값: 1위 vs 2위
S.me.mon = monFromUrl('me') || byRank(1);
S.foe.mon = monFromUrl('foe') || byRank(2);
document.querySelectorAll('.cmp-picker').forEach(el => paintSide(el, el.dataset.side));
render();
