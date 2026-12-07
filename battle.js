'use strict';

(function () {
  const C = BattleCore;
  const E = BattleEngine;
  const MOVE = window.MOVES || {};
  const SETS = window.MOVESETS || {};
  const T = window.TYPES || { ko: {} };
  const state = {
    mode: 'single',
    league: FORMAT.key,   // 포맷은 format.js 가 정한다 (?f=)
    left: makeSide(),
    right: makeSide(),
    result: null,
    matrixResults: null,
    matrixGroups: { left: [], right: [] },
    multiMon: null,
    multiJob: 0,
    sandbox: false,
    timer: null,
  };

  function makeSide() {
    return {
      mon: null, megaLevel: 1, preset: 'rank1', ivs: [0, 15, 15], fast: null, charged: [],
      shields: 1, strategy: 'optimal', bait: true, boosts: { atk: 0, def: 0 }, actions: [],
    };
  }

  const option = (value, label, selected) =>
    `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
  const move = id => C.moveFromRow(id, MOVE[id]);
  // '+' 기술은 이름이 기본 기술과 같아서(폭발펀치 / 폭발펀치+) 뒤에 +를 붙여 구분한다
  const moveName = id => MOVE[id] ? MOVE[id][0] + (C.isPlusMove(id) && !/\+$/.test(MOVE[id][0]) ? '+' : '') : id;
  const typeName = id => T.ko[id] || id;

  function availablePokemon() {
    return DATA.filter(mon => SETS[mon.id] && SETS[mon.id][0].length && SETS[mon.id][1].length);
  }

  function rankedPokemon() {
    const available = new Map(availablePokemon().map(mon => [mon.id, mon]));
    const ranking = (FORMAT_DATA[state.league] || {}).ranking || [];
    const ranked = ranking.map(id => available.get(id)).filter(Boolean);
    const included = new Set(ranked.map(mon => mon.id));
    return ranked.concat(availablePokemon().filter(mon => !included.has(mon.id)));
  }

  function defaultMon(rank) {
    return rankedPokemon()[Math.max(0, rank - 1)] || availablePokemon()[0];
  }

  function defaultsFor(mon) {
    const set = SETS[mon.id];
    return {
      fast: set[2] || set[0][0],
      charged: (set[3] || []).concat(set[1]).filter((id, index, all) => id && all.indexOf(id) === index).slice(0, 2),
    };
  }

  function setMon(side, mon) {
    const current = state[side];
    current.mon = mon;
    if (mon) {
      const defaults = defaultsFor(mon);
      current.fast = defaults.fast;
      current.charged = defaults.charged;
      current.preset = C.isUncapped(C.league(state.league)) ? 'hundo' : 'rank1';
    }
    paintSide(side);
    syncUrl();
    runBattle();
  }

  function getBuild(side) {
    const data = state[side];
    if (!data.mon) return null;
    if (data.preset === 'custom') return C.buildFor(data.mon, { league: state.league, ivs: data.ivs });
    return C.presets(data.mon, state.league)[data.preset] || C.presets(data.mon, state.league).rank1;
  }

  function sideInput(side) {
    const data = state[side];
    return {
      mon: data.mon,
      build: getBuild(side),
      fast: move(data.fast),
      charged: data.charged.map(id => C.megaMove(move(id), data.megaLevel)),
      shields: data.shields,
      strategy: data.strategy,
      bait: data.bait,
      boosts: data.boosts,
      actions: state.sandbox ? data.actions : [],
    };
  }

  function buildConfig() {
    return { left: sideInput('left'), right: sideInput('right'), seed: 1 };
  }

  /* 메가 레벨 — '+' 기술을 쓸 수 있는 메가 포켓몬만. 기술 위력과 상대에게 주는 피해를 레벨별로 보여 준다 */
  function megaBox(data, set) {
    if (!data.mon.mega || !set[1].some(C.isPlusMove)) return '';
    return `<div class="battle-mega">
        <label>메가 레벨<select data-field="megaLevel">${C.MEGA_LEVELS.map(m =>
          option(String(m.level), `${m.level} · ${m.name}`, String(data.megaLevel))).join('')}</select></label>
        <div class="mega-dmg" aria-live="polite"></div>
        <p class="mega-note">배율 ×1.0~1.3은 비공식(커뮤니티 관찰값)</p>
      </div>`;
  }

  function fighterOf(side) {
    const data = state[side];
    return { stats: getBuild(side), types: data.mon.types, boosts: data.boosts, shadow: !!data.mon.shadow };
  }

  function renderMegaDamage() {
    for (const side of ['left', 'right']) {
      const box = document.querySelector(`.battle-picker[data-side="${side}"] .mega-dmg`);
      if (!box) continue;
      const data = state[side], foe = state[side === 'left' ? 'right' : 'left'];
      const plus = data.charged.filter(C.isPlusMove);
      if (!plus.length) { box.innerHTML = '<small>스페셜에서 \'+\' 기술을 고르면 메가 레벨별 위력이 나옵니다.</small>'; continue; }
      const me = fighterOf(side);
      const rows = plus.map(id => {
        const cells = C.MEGA_LEVELS.map(m => {
          const mv = C.megaMove(move(id), m.level);
          const dmg = foe.mon ? C.damage(me, fighterOf(side === 'left' ? 'right' : 'left'), mv) : null;
          const on = m.level === data.megaLevel ? ' class="on"' : '';
          return `<td${on}>${Number(mv.power.toFixed(1))}${dmg == null ? '' : `<b>${dmg}</b>`}</td>`;
        }).join('');
        return `<tr><th>${esc(moveName(id))}<small>위력 / 피해</small></th>${cells}</tr>`;
      }).join('');
      const head = `<tr><th></th>${C.MEGA_LEVELS.map(m => `<td class="lv${m.level === data.megaLevel ? ' on' : ''}">${m.name}</td>`).join('')}</tr>`;
      box.innerHTML = `<table class="mega-table"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
    }
  }

  function paintSide(side) {
    const data = state[side];
    const root = document.querySelector(`.battle-picker[data-side="${side}"]`);
    const chosen = root.querySelector('.chosen');
    const controls = root.querySelector('.battle-options');
    chosen.hidden = !data.mon;
    controls.hidden = !data.mon;
    if (!data.mon) return;

    const mon = data.mon;
    const set = SETS[mon.id];
    const build = getBuild(side);
    const moreOpen = controls.querySelector('.battle-more')?.open;
    if (data.preset !== 'custom') data.ivs = build.ivs.slice();
    chosen.querySelector('.chosen-img').src = `images/${encodeURIComponent(mon.img)}`;
    chosen.querySelector('.chosen-img').alt = `${mon.ko} 이미지`;
    chosen.querySelector('.chosen-name').innerHTML = nameHtml(mon);
    chosen.querySelector('.chosen-rank').textContent =
      `${rankText(mon)} · CP ${build.cp} · ${build.ivs.join('/')}`;

    const fastOptions = set[0].map(id => option(id, moveName(id), data.fast)).join('');
    const chargedOptions = set[1].map(id => option(id, moveName(id), null)).join('');
    controls.innerHTML = `
      <div class="battle-moves">
        <label>일반<select data-field="fast">${fastOptions}</select></label>
        <label>스페셜<select data-field="charged0">${chargedOptions.replace(`value="${data.charged[0]}"`, `value="${data.charged[0]}" selected`)}</select></label>
        <label>스페셜<select data-field="charged1">${chargedOptions.replace(`value="${data.charged[1]}"`, `value="${data.charged[1]}" selected`)}</select></label>
        <label>실드<select data-field="shields">${[0, 1, 2].map(n => option(String(n), `${n}개`, String(data.shields))).join('')}</select></label>
      </div>
      ${megaBox(data, set)}
      <details class="battle-more"${moreOpen ? ' open' : ''}>
        <summary>개체값 · 전략</summary>
        <div class="preset-row">
          ${['rank1', 'maxAtk', 'hundo'].map(key => `<button type="button" class="chip battle-preset" data-value="${key}" aria-pressed="${data.preset === key}">${{ rank1: '1등', maxAtk: '공격↑', hundo: '15·15·15' }[key]}</button>`).join('')}
          <button type="button" class="chip battle-preset" data-value="custom" aria-pressed="${data.preset === 'custom'}">직접</button>
        </div>
        <div class="iv-row battle-ivs">
          ${['공격', '방어', 'HP'].map((label, i) => `<label>${label}<input type="number" class="battle-iv" data-index="${i}" min="0" max="15" value="${data.ivs[i]}"></label>`).join('')}
        </div>
        <label class="iv-rank">개체 순위 <input type="number" class="iv-rank-input battle-rank" min="1" max="4096" step="1" inputmode="numeric" placeholder="1~4096" aria-label="개체 순위" value="${ivRankOf(mon, build.ivs) || ''}"><small>등 · 1등이 가장 좋은 개체</small></label>
        <p class="battle-build">Lv${build.level} · 공격 ${build.atk.toFixed(1)} · 방어 ${build.def.toFixed(1)} · HP ${build.hp}</p>
        <div class="battle-inline">
          <label>전략<select data-field="strategy">${option('optimal', '효율 우선', data.strategy)}${option('nuke', '강한 기술', data.strategy)}${option('farm', '에너지 모으기', data.strategy)}</select></label>
          <label><input type="checkbox" data-field="bait"${data.bait ? ' checked' : ''}> 베이팅</label>
          ${side === 'left' ? `<label><input type="checkbox" data-field="sandbox"${state.sandbox ? ' checked' : ''}> 샌드박스</label>` : ''}
        </div>
        <div class="battle-inline">
          <label>공격 단계<input type="number" data-field="atkBoost" min="-4" max="4" value="${data.boosts.atk}"></label>
          <label>방어 단계<input type="number" data-field="defBoost" min="-4" max="4" value="${data.boosts.def}"></label>
        </div>
        <label class="sandbox-actions">행동 순서<textarea data-field="actions" rows="2" placeholder="fast, 기술ID, fast">${data.actions.join(', ')}</textarea></label>
      </details>`;
  }

  function setupSides() {
    document.querySelectorAll('.battle-picker').forEach(root => {
      const side = root.dataset.side;
      setupSearch(root, mon => setMon(side, mon));
      root.querySelector('.clear').addEventListener('click', () => setMon(side, null));
      root.addEventListener('click', event => {
        const button = event.target.closest('.battle-preset');
        if (!button) return;
        state[side].preset = button.dataset.value;
        if (button.dataset.value !== 'custom') state[side].ivs = C.presets(state[side].mon, state.league)[button.dataset.value].ivs.slice();
        paintSide(side);
        syncUrl();
        runBattle();
      });
      root.addEventListener('input', event => updateControl(side, event.target, event.type));
      root.addEventListener('change', event => updateControl(side, event.target, event.type));
    });
  }

  function updateControl(side, target, type) {
    const data = state[side];
    const field = target.dataset.field;
    if (target.classList.contains('battle-iv')) {
      data.ivs[Number(target.dataset.index)] = Math.max(0, Math.min(15, Number(target.value) || 0));
      data.preset = 'custom';
      paintSide(side);
    } else if (target.classList.contains('battle-rank')) {
      // 몇 등 개체인지 적으면 그 개체값으로. 다시 그리면 입력칸이 새로 만들어지니 적던 칸으로 포커스를 돌려 준다
      if (!data.mon) return;
      if (type === 'change') { target.value = ivRankOf(data.mon, data.ivs) || ''; return; }   // 다 적고 나가면 실제 순위로 정리
      const n = ivRankInput(target);
      if (n == null) return;
      data.ivs = ivsOfRank(data.mon, n);
      data.preset = 'custom';
      paintSide(side);
      const again = document.querySelector(`.battle-picker[data-side="${side}"] .battle-rank`);
      if (again) { again.value = Math.min(n, 4096); again.focus(); }
    } else if (field === 'fast') data.fast = target.value;
    else if (field === 'charged0') data.charged[0] = target.value;
    else if (field === 'charged1') data.charged[1] = target.value;
    else if (field === 'shields') data.shields = Number(target.value);
    else if (field === 'megaLevel') data.megaLevel = Number(target.value);
    else if (field === 'strategy') data.strategy = target.value;
    else if (field === 'bait') data.bait = target.checked;
    else if (field === 'atkBoost') data.boosts.atk = Number(target.value);
    else if (field === 'defBoost') data.boosts.def = Number(target.value);
    else if (field === 'actions') data.actions = target.value.split(',').map(x => x.trim()).filter(Boolean);
    else if (field === 'sandbox') {
      state.sandbox = target.checked;
      document.querySelectorAll('.battle-more').forEach(details => { details.open = state.sandbox; });
    }
    syncUrl();
    runBattle();
  }

  function syncUrl() {
    for (const side of ['left', 'right']) {
      const data = state[side];
      urlSet(side, data.mon && data.mon.id);
      urlSet(`${side}m`, data.mon ? [data.fast].concat(data.charged).join('.') : null);
      urlSet(`${side}s`, data.mon ? data.shields : null);
      urlSet(`${side}ml`, data.mon && data.megaLevel > 1 ? data.megaLevel : null);
      urlSet(`${side}iv`, data.mon && data.preset === 'custom' ? data.ivs.join('.') : null);
    }
  }

  function restoreSide(side, fallback) {
    const id = urlGet(side);
    const mon = ALL.find(item => item.id === id) || fallback;
    state[side].mon = mon;
    const ml = Number(urlGet(`${side}ml`));
    state[side].megaLevel = ml >= 1 && ml <= C.MEGA_LEVELS.length ? ml : 1;
    const defaults = defaultsFor(mon);
    const ids = (urlGet(`${side}m`) || '').split('.');
    state[side].fast = SETS[mon.id][0].includes(ids[0]) ? ids[0] : defaults.fast;
    state[side].charged = [ids[1], ids[2]].map((id, i) => SETS[mon.id][1].includes(id) ? id : defaults.charged[i]).filter(Boolean);
    state[side].shields = Math.max(0, Math.min(2, Number(urlGet(`${side}s`) ?? 1)));
    const ivs = (urlGet(`${side}iv`) || '').split('.').map(Number);
    if (ivs.length === 3 && ivs.every(n => n >= 0 && n <= 15)) {
      state[side].ivs = ivs;
      state[side].preset = 'custom';
    } else state[side].preset = C.isUncapped(C.league(state.league)) ? 'hundo' : 'rank1';
  }

  function runBattle(config = buildConfig()) {
    renderMegaDamage();
    if (!config.left.mon || !config.right.mon) {
      document.getElementById('battle-verdict').innerHTML = '<p class="placeholder">양쪽 포켓몬을 고르면 결과가 나옵니다.</p>';
      document.getElementById('battle-stage').hidden = true;
      document.getElementById('battle-timeline-panel').hidden = true;
      document.getElementById('hp-graph-panel').hidden = true;
      document.getElementById('shield-panel').hidden = true;
      document.getElementById('battle-analysis').hidden = true;
      return;
    }
    state.result = E.simulate(config);
    state.config = config;
    renderBattle(state.result);
    renderTimeline(state.result);
    renderArena(config, state.result);
    renderHpGraph(state.result);
    renderShieldMatrix(config);
    renderAnalysis(config, state.result);
  }

  /* 결과 한 줄 — 누가 이겼고 얼마나 남겼는지. 자세한 건 바로 아래 배틀 화면이 보여 준다 */
  function renderBattle(result) {
    const w = result.winner;
    const title = w === 'draw' ? '무승부' : `${esc(state[w].mon.ko)} 승리`;
    const left = w === 'draw' ? '' : ` · 남은 HP ${result[w].hp}/${result[w].maxHp}`;
    document.getElementById('battle-verdict').innerHTML = `
      <div class="bv ${w === 'left' ? 'win' : w === 'right' ? 'lose' : ''}">
        <b>${title}</b>
        <span>${result.turns}턴 · ${result.seconds.toFixed(1)}초${left} · 레이팅 ${result.rating}${result.timedOut ? ' · 제한시간 종료' : ''}</span>
      </div>`;
    document.getElementById('battle-stage').hidden = false;
  }

  /* 턴 타임라인 — 턴마다 한 줄, 왼쪽은 내 행동·오른쪽은 상대 행동 */
  function renderTimeline(result) {
    document.getElementById('battle-timeline-panel').hidden = false;
    const rows = new Map();
    result.log.forEach((ev, index) => {
      if (!rows.has(ev.turn)) rows.set(ev.turn, { left: [], right: [] });
      rows.get(ev.turn)[ev.side].push({ ev, index });
    });
    const chip = ({ ev, index }) => {
      if (ev.kind === 'buff') return `<span class="tl-buff">능력 변화</span>`;
      const mv = MOVE[ev.move];
      const body = ev.shielded ? `<i>실드</i>` : `<b>-${ev.damage}</b>`;
      return `<button type="button" class="tl-ev kind-${ev.kind} ty ty-${mv ? mv[1] : 'normal'}" data-index="${index}">
        <span class="tl-dot" aria-hidden="true"></span><span class="tl-name">${esc(ev.moveName)}</span>${body}</button>`;
    };
    document.getElementById('battle-timeline').innerHTML =
      `<div class="tl-head"><span>${esc(state.left.mon.ko)}</span><span>턴</span><span>${esc(state.right.mon.ko)}</span></div>` +
      [...rows.entries()].map(([turn, r]) => `<div class="tl-row${r.left.concat(r.right).some(x => x.ev.kind === 'charged') ? ' has-charged' : ''}">
        <div class="tl-cell left">${r.left.map(chip).join('')}</div>
        <div class="tl-turn">${turn}</div>
        <div class="tl-cell right">${r.right.map(chip).join('')}</div>
      </div>`).join('');
  }

  function renderShieldMatrix(config) {
    const panel = document.getElementById('shield-panel');
    panel.hidden = false;
    const matrix = E.shieldMatrix(config);
    const rows = matrix.map((row, mine) => `<tr><th>${mine}</th>${row.map((result, foe) => {
      const cls = result.winner === 'left' ? 'win' : result.winner === 'right' ? 'loss' : 'draw';
      return `<td><button type="button" class="${cls}" data-mine="${mine}" data-foe="${foe}"><b>${result.rating}</b><small>${result.winner === 'left' ? '승' : result.winner === 'right' ? '패' : '무'}</small></button></td>`;
    }).join('')}</tr>`).join('');
    document.getElementById('shield-matrix').innerHTML =
      `<thead><tr><th>내＼상대</th><th>0</th><th>1</th><th>2</th></tr></thead><tbody>${rows}</tbody>`;
  }

  function breakpoint(config) {
    const left = config.left;
    const right = config.right;
    const baseDamage = C.damage({
      types: left.mon.types, shadow: left.mon.shadow, stats: left.build, boosts: left.boosts,
    }, {
      types: right.mon.types, shadow: right.mon.shadow, stats: right.build, boosts: right.boosts,
    }, left.fast);
    const candidates = C.allBuilds(left.mon, state.league).slice().sort((a, b) => a.atk - b.atk);
    const next = candidates.find(build => C.damage({
      types: left.mon.types, shadow: left.mon.shadow, stats: build, boosts: left.boosts,
    }, {
      types: right.mon.types, shadow: right.mon.shadow, stats: right.build, boosts: right.boosts,
    }, left.fast) > baseDamage);
    return { baseDamage, next };
  }

  function bulkpoint(config) {
    const attacker = config.right;
    const defender = config.left;
    const baseDamage = C.damage({
      types: attacker.mon.types, shadow: attacker.mon.shadow, stats: attacker.build, boosts: attacker.boosts,
    }, {
      types: defender.mon.types, shadow: defender.mon.shadow, stats: defender.build, boosts: defender.boosts,
    }, attacker.fast);
    const candidates = C.allBuilds(defender.mon, state.league).slice().sort((a, b) => a.def - b.def);
    const next = candidates.find(build => C.damage({
      types: attacker.mon.types, shadow: attacker.mon.shadow, stats: attacker.build, boosts: attacker.boosts,
    }, {
      types: defender.mon.types, shadow: defender.mon.shadow, stats: build, boosts: defender.boosts,
    }, attacker.fast) < baseDamage);
    return { baseDamage, next };
  }

  function cctCounts(myTurns, foeTurns) {
    if (foeTurns === 1) return '상대가 1턴 기술이라 언제든 동일';
    const target = foeTurns - 1;
    const hits = [];
    for (let count = 1; count <= 20 && hits.length < 4; count++)
      if ((count * myTurns) % foeTurns === target) hits.push(count);
    if (hits.length) return `일반기 ${hits.join('·')}회 뒤 차징`;
    let best = 0;
    for (let count = 1; count <= 20; count++) best = Math.max(best, (count * myTurns) % foeTurns);
    return `완전 정렬 불가 · 최소 ${target - best}턴 손해`;
  }

  function renderAnalysis(config, result) {
    const box = document.getElementById('battle-analysis');
    box.hidden = false;
    const bp = breakpoint(config);
    const bulk = bulkpoint(config);
    const leftCharged = result.log.filter(event => event.side === 'left' && event.kind === 'charged');
    const timings = leftCharged.length ? leftCharged.map(event => `${event.moveName} ${event.turn}턴`).join(' · ') : '스페셜어택 사용 없음';
    const cmp = Math.abs(config.left.build.atk - config.right.build.atk) < 1e-9 ? '동점' :
      config.left.build.atk > config.right.build.atk ? '내 포켓몬 우선' : '상대 포켓몬 우선';
    box.innerHTML = `<h2>고급 분석</h2>
      <div class="battle-analysis-grid">
        <div><span>일반기 피해</span><b>${bp.baseDamage}</b><small>${bp.next ? `다음 브레이크포인트 공격 ${bp.next.atk.toFixed(2)} · ${bp.next.ivs.join('/')}` : '현재 리그에서 다음 구간 없음'}</small></div>
        <div><span>받는 일반기 피해</span><b>${bulk.baseDamage}</b><small>${bulk.next ? `다음 벌크포인트 방어 ${bulk.next.def.toFixed(2)} · ${bulk.next.ivs.join('/')}` : '현재 리그에서 다음 구간 없음'}</small></div>
        <div><span>CMP</span><b>${cmp}</b><small>${config.left.build.atk.toFixed(2)} vs ${config.right.build.atk.toFixed(2)}</small></div>
        <div><span>최적 CCT</span><b>${cctCounts(config.left.fast.turns, config.right.fast.turns)}</b><small>${esc(timings)}</small></div>
      </div>
      <p class="note">브레이크포인트와 벌크포인트는 현재 기술·상대 빌드·능력치 단계에서 일반기 피해가 1 변하는 최소 후보입니다.</p>`;
  }

  /* ------------------------------------------------------------------
     배틀 화면 — 포고 배틀 구도: 위에 양쪽 이름·HP 바·실드와 가운데 시계,
     가운데에 두 포켓몬, 아래에 스페셜어택 구슬(에너지가 차오른다)과 노말어택.
  ------------------------------------------------------------------ */
  const other = side => side === 'left' ? 'right' : 'left';

  /* 이벤트 upto개를 적용한 뒤의 HP·실드·에너지 */
  function arenaStateAt(result, config, upto) {
    const init = side => ({ hp: result[side].maxHp, shields: Number(config[side].shields) || 0, energy: Number(config[side].energy) || 0 });
    const st = { left: init('left'), right: init('right') };
    for (let i = 0; i < upto && i < result.log.length; i++) applyEvent(st, result.log[i]);
    return st;
  }
  function applyEvent(st, ev) {
    st[ev.side].energy = ev.energy;
    if (ev.kind === 'buff') return;
    const def = other(ev.side);
    st[def].hp = ev.defenderHp;
    if (ev.shielded) st[def].shields = Math.max(0, st[def].shields - 1);
  }

  function moveStats(config, side) {
    const me = fighterOf(side), foe = fighterOf(other(side));
    const foeHp = state.result[other(side)].maxHp;
    const one = mv => {
      if (!mv) return null;
      const dmg = C.damage(me, foe, mv);
      return { mv, dmg, pct: dmg / foeHp * 100, hits: dmg > 0 ? Math.ceil(foeHp / dmg) : 0 };
    };
    return { fast: one(config[side].fast), charged: config[side].charged.filter(Boolean).map(one) };
  }

  function sideHtml(config, side) {
    const data = state[side], st = moveStats(config, side);
    const f = st.fast;
    const need = c => f && f.mv.energyGain > 0 ? Math.ceil(c.mv.energyCost / f.mv.energyGain) : 0;
    const orbs = st.charged.map(c => `<button type="button" class="orb-btn mv ty ty-${c.mv.type}" data-side="${side}" data-dmg="${c.dmg}" data-cost="${c.mv.energyCost}" data-name="${esc(c.mv.name)}" data-pct="${c.pct.toFixed(1)}" data-hits="${c.hits}" data-gain="${f ? f.mv.energyGain : 0}" data-fast="${f ? esc(f.mv.name) : ''}">
        <span class="orb"><em>${c.mv.energyCost}</em></span>
        <span class="mv-t"><b>${esc(c.mv.name)}</b>
          <small><strong>${c.dmg}</strong> · ${c.pct >= 100 ? '한 방' : `${c.pct.toFixed(0)}%<span class="mv-x"> · ${c.hits}방</span>`}</small></span></button>`).join('');
    const fast = f ? `<button type="button" class="fast-btn mv ty ty-${f.mv.type}" data-side="${side}" data-dmg="${f.dmg}" data-name="${esc(f.mv.name)}" data-pct="${f.pct.toFixed(1)}" data-hits="${f.hits}" data-gain="${f.mv.energyGain}" data-turns="${f.mv.turns}">
        <span class="orb"><em>+${f.mv.energyGain}</em></span>
        <span class="mv-t"><b>${esc(f.mv.name)}</b>
          <small><strong>${f.dmg}</strong> · ${f.pct.toFixed(1)}%<span class="mv-x"> · ${f.mv.turns}턴</span></small></span></button>` : '';
    return `<div class="ar-side side-${side}" data-side="${side}">
      <div class="ar-plate">
        <strong>${esc(data.mon.ko)}</strong>
        <div class="ar-bar"><i class="ar-chip"></i><i class="ar-fill"></i><i class="ar-preview"></i></div>
        <div class="ar-meta"><span class="ar-hp"></span><span class="ar-shields"></span></div>
      </div>
      <div class="ar-mon"><img src="images/${encodeURIComponent(data.mon.img)}" alt=""><div class="ar-float" aria-hidden="true"></div></div>
      <div class="ar-moves">${orbs}${fast}</div>
    </div>`;
  }

  function renderArena(config, result) {
    clearInterval(state.timer);
    document.getElementById('timeline-play').textContent = '▶ 재생';
    document.getElementById('battle-arena').innerHTML =
      `${sideHtml(config, 'left')}
       <div class="ar-mid"><div class="ar-clock" id="timeline-clock"></div><div class="ar-vs">VS</div></div>
       ${sideHtml(config, 'right')}
       <div class="ar-banner" aria-live="polite"></div>`;
    paintArena(arenaStateAt(result, config, 0), true, false);
    setClock(null);
    explainMove(null);
  }

  function setClock(ev) {
    const el = document.getElementById('timeline-clock');
    if (el) el.innerHTML = ev ? `<b>${ev.turn}</b><small>턴</small>` : `<b>${state.result.turns}</b><small>턴</small>`;
  }

  /* live=false(재생 전)에는 구슬을 꽉 찬 색으로, 재생 중에는 에너지만큼 차오르게 */
  function paintArena(st, instant, live) {
    state.arena = st;
    for (const side of ['left', 'right']) {
      const el = document.querySelector(`.ar-side[data-side="${side}"]`);
      if (!el) continue;
      const max = state.result[side].maxHp;
      const pct = Math.max(0, st[side].hp / max * 100);
      const fill = el.querySelector('.ar-fill'), chip = el.querySelector('.ar-chip');
      fill.style.width = pct + '%';
      fill.classList.toggle('low', pct <= 20);
      fill.classList.toggle('mid', pct > 20 && pct <= 50);
      if (instant) { chip.style.transition = 'none'; chip.style.width = pct + '%'; void chip.offsetWidth; chip.style.transition = ''; }
      else chip.style.width = pct + '%';   // 잔상은 CSS 지연으로 늦게 따라온다
      el.querySelector('.ar-hp').textContent = `${st[side].hp} / ${max}`;
      el.querySelector('.ar-shields').innerHTML = [0, 1].map(i => `<i class="ar-shield${i < st[side].shields ? '' : ' used'}"></i>`).join('');
      el.classList.toggle('fainted', st[side].hp <= 0);
      el.querySelectorAll('.orb-btn').forEach(b => {
        const ratio = live ? Math.min(1, st[side].energy / Number(b.dataset.cost)) : 1;
        b.style.setProperty('--fill', ratio);
        b.classList.toggle('ready', live && ratio >= 1);
      });
    }
  }

  function floatText(side, text, cls) {
    const host = document.querySelector(`.ar-side[data-side="${side}"] .ar-float`);
    if (!host) return;
    const s = document.createElement('span');
    s.className = cls || '';
    s.textContent = text;
    host.appendChild(s);
    setTimeout(() => s.remove(), 900);
    const mon = host.parentNode;
    mon.classList.remove('hit'); void mon.offsetWidth; mon.classList.add('hit');
  }

  function bannerText(side, text) {
    const b = document.querySelector('.ar-banner');
    if (!b) return;
    b.className = 'ar-banner show side-' + side;
    b.textContent = text;
    clearTimeout(state.bannerTimer);
    state.bannerTimer = setTimeout(() => { b.className = 'ar-banner'; }, 800);
  }

  function playEvent(ev) {
    const st = { left: Object.assign({}, state.arena.left), right: Object.assign({}, state.arena.right) };
    applyEvent(st, ev);
    paintArena(st, false, true);
    setClock(ev);
    if (ev.kind === 'buff') return;
    const def = other(ev.side);
    if (ev.kind === 'charged') bannerText(ev.side, `${ev.moveName}!`);
    if (ev.shielded) floatText(def, '실드', 'sh');
    else floatText(def, '-' + ev.damage, ev.kind === 'charged' ? 'big' : '');
  }

  /* 기술을 누르면 지금 HP에서 그 기술 한 방이 깎을 만큼을 상대 바에 표시 */
  function previewMove(button) {
    document.querySelectorAll('.ar-preview').forEach(p => { p.style.width = '0'; });
    document.querySelectorAll('.arena button.on').forEach(b => b.classList.remove('on'));
    explainMove(button);
    if (!button || !state.arena) return;
    button.classList.add('on');
    const target = other(button.dataset.side);
    const max = state.result[target].maxHp;
    const hp = state.arena[target].hp;
    const dmg = Math.min(hp, Number(button.dataset.dmg));
    const p = document.querySelector(`.ar-side[data-side="${target}"] .ar-preview`);
    p.style.left = ((hp - dmg) / max * 100) + '%';
    p.style.width = (dmg / max * 100) + '%';
  }

  /* 누른 기술이 무슨 뜻인지 문장으로 — 안 눌렀을 때는 읽는 법 */
  function explainMove(button) {
    const box = document.getElementById('arena-detail');
    if (!box) return;
    if (!button) {
      box.innerHTML = `<b>읽는 법</b>
        <ul><li><em>굵은 숫자</em> 피해 — 그 기술 한 방이 상대 HP를 깎는 양 (스페셜어택은 실드 없이 맞았을 때)</li>
        <li><em>61%</em> 그 피해가 상대 최대 HP에서 차지하는 비율</li>
        <li><em>구슬 안 숫자</em> 스페셜어택은 필요한 에너지, 노말어택은 한 번에 모이는 에너지(+)</li></ul>
        <p>기술을 누르면 상대 HP 바에 깎이는 만큼이 줄무늬로 표시되고, 여기에 풀이가 나옵니다. 재생하면 에너지가 모이는 만큼 구슬 고리가 차오릅니다.</p>`;
      return;
    }
    const d = button.dataset, me = state[d.side].mon.ko, foe = state[other(d.side)].mon.ko;
    const max = state.result[other(d.side)].maxHp;
    const caveat = '지금 고른 개체값·레벨·능력치 단계 기준이고, 타입 상성과 그림자 보정이 들어간 값입니다.';
    if (button.classList.contains('orb-btn')) {
      const need = Number(d.gain) > 0 ? Math.ceil(Number(d.cost) / Number(d.gain)) : 0;
      box.innerHTML = `<b>${esc(me)}의 ${esc(d.name)}</b>
        <ul><li>실드 없이 맞으면 ${esc(foe)}의 HP가 <em>${d.dmg}</em> 깎입니다 — 최대 HP ${max}의 <em>${d.pct}%</em></li>
        <li>실드로 막으면 <em>1</em>만 깎입니다</li>
        <li>이 기술만으로 쓰러뜨리려면 <em>${Number(d.hits) || '-'}방</em></li>
        <li>에너지 <em>${d.cost}</em> 필요${need ? ` — ${esc(d.fast)} <em>${need}번</em>이면 모입니다 (한 번에 +${d.gain})` : ''}</li></ul>
        <p>${caveat}</p>`;
    } else {
      box.innerHTML = `<b>${esc(me)}의 ${esc(d.name)} (노말어택)</b>
        <ul><li>한 번에 ${esc(foe)}의 HP가 <em>${d.dmg}</em> 깎입니다 — 최대 HP ${max}의 <em>${d.pct}%</em></li>
        <li>노말어택만으로 쓰러뜨리려면 <em>${Number(d.hits) || '-'}번</em></li>
        <li>한 번에 <em>${d.turns}턴</em>(${(Number(d.turns) * 0.5).toFixed(1)}초) 걸리고 에너지가 <em>+${d.gain}</em> 모입니다</li>
        <li>실드로는 막을 수 없습니다</li></ul>
        <p>${caveat}</p>`;
    }
  }

  function markTimeline(index) {
    const box = document.getElementById('battle-timeline');
    let cur = null;
    box.querySelectorAll('.tl-ev').forEach(el => {
      const i = Number(el.dataset.index);
      el.classList.toggle('future', i > index);
      el.classList.toggle('now', i === index);
      if (i === index) cur = el;
    });
    if (cur) {   // 상자 안에서만 따라 내려간다 (페이지는 움직이지 않게)
      const row = cur.closest('.tl-row');
      const top = row.offsetTop - box.offsetTop;
      if (top < box.scrollTop + 30 || top > box.scrollTop + box.clientHeight - 60) box.scrollTop = Math.max(0, top - box.clientHeight / 2);
    }
  }

  function timelinePlayback() {
    const btn = document.getElementById('timeline-play');
    if (state.playing) {   // 다시 누르면 멈춘다
      clearInterval(state.timer); state.playing = false; btn.textContent = '▶ 재생';
      return;
    }
    previewMove(null);
    markTimeline(-1);
    paintArena(arenaStateAt(state.result, state.config, 0), true, true);
    let index = 0;
    const log = state.result.log;
    const delay = Number(document.getElementById('timeline-speed').value);
    state.playing = true;
    btn.textContent = '■ 멈춤';
    state.timer = setInterval(() => {
      if (index >= log.length) {
        clearInterval(state.timer); state.playing = false; btn.textContent = '▶ 다시 재생';
        return;
      }
      markTimeline(index);
      playEvent(log[index]);
      index++;
    }, delay);
  }

  /* 타임라인을 누르면 그 기술이 맞은 직후로 배틀 화면을 맞춘다 */
  function jumpTo(index) {
    clearInterval(state.timer); state.playing = false;
    document.getElementById('timeline-play').textContent = '▶ 재생';
    previewMove(null);
    markTimeline(index);
    paintArena(arenaStateAt(state.result, state.config, index), true, true);
    playEvent(state.result.log[index]);
    document.getElementById('battle-arena').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ------------------------------------------------------------------
     HP 흐름 그래프 — 양쪽 HP(최대 대비 %)를 계단선으로
  ------------------------------------------------------------------ */
  function renderHpGraph(result) {
    const panel = document.getElementById('hp-graph-panel');
    panel.hidden = false;
    const W = 640, H = 220, P = { l: 34, r: 10, t: 10, b: 24 };
    const turns = Math.max(1, result.turns);
    const x = t => P.l + t / turns * (W - P.l - P.r);
    const y = pct => P.t + (1 - pct / 100) * (H - P.t - P.b);
    const series = { left: [[0, 100]], right: [[0, 100]] };
    const marks = [];
    for (const ev of result.log) {
      if (ev.kind === 'buff') continue;
      const def = other(ev.side);
      const pct = ev.defenderHp / result[def].maxHp * 100;
      series[def].push([ev.turn, pct]);
      if (ev.kind === 'charged') marks.push({ side: def, t: ev.turn, pct, shielded: ev.shielded, name: ev.moveName, by: ev.side });
    }
    const path = pts => {
      let d = `M${x(pts[0][0])},${y(pts[0][1])}`;
      for (let i = 1; i < pts.length; i++) d += ` H${x(pts[i][0])} V${y(pts[i][1])}`;
      return d + ` H${x(turns)}`;
    };
    const grid = [0, 25, 50, 75, 100].map(p => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(p)}" y2="${y(p)}" class="g"/><text x="${P.l - 6}" y="${y(p) + 4}" class="ax" text-anchor="end">${p}</text>`).join('');
    const step = turns > 40 ? 10 : 5;
    const xt = [];
    for (let t = 0; t <= turns; t += step) xt.push(`<text x="${x(t)}" y="${H - 6}" class="ax" text-anchor="middle">${t}</text>`);
    const dots = marks.map(m => `<g class="mk side-${m.side}"><title>${esc(state[m.by].mon.ko)} ${esc(m.name)}${m.shielded ? ' (실드)' : ''} · ${m.t}턴</title>${m.shielded
      ? `<circle cx="${x(m.t)}" cy="${y(m.pct)}" r="5" class="sh"/>`
      : `<rect x="${x(m.t) - 4.5}" y="${y(m.pct) - 4.5}" width="9" height="9" transform="rotate(45 ${x(m.t)} ${y(m.pct)})"/>`}</g>`).join('');
    document.getElementById('hp-graph').innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="턴별 HP 흐름">
        ${grid}${xt.join('')}
        <text x="${W - P.r}" y="${H - 6}" class="ax" text-anchor="end">턴</text>
        <path d="${path(series.left)}" class="ln side-left"/>
        <path d="${path(series.right)}" class="ln side-right"/>
        ${dots}
      </svg>
      <div class="hp-legend"><span class="side-left"><i></i>${esc(state.left.mon.ko)} (나)</span><span class="side-right"><i></i>${esc(state.right.mon.ko)} (상대)</span></div>`;
  }

  function defaultInput(mon, shields = 1) {
    const defaults = defaultsFor(mon);
    const preset = C.isUncapped(C.league(state.league)) ? 'hundo' : 'rank1';
    return {
      mon,
      build: C.presets(mon, state.league)[preset],
      fast: move(defaults.fast),
      charged: defaults.charged.map(move),
      shields,
      boosts: { atk: 0, def: 0 },
      strategy: 'optimal',
      bait: true,
    };
  }

  function paintMultiMon() {
    const root = document.querySelector('.multi-picker');
    const chosen = root.querySelector('.chosen');
    const mon = state.multiMon;
    chosen.hidden = !mon;
    if (!mon) return;
    chosen.querySelector('.chosen-img').src = `images/${encodeURIComponent(mon.img)}`;
    chosen.querySelector('.chosen-img').alt = `${mon.ko} 이미지`;
    chosen.querySelector('.chosen-name').innerHTML = nameHtml(mon);
    chosen.querySelector('.chosen-rank').textContent = rankText(mon);
  }

  function setupMulti() {
    const root = document.querySelector('.multi-picker');
    setupSearch(root, mon => { state.multiMon = mon; paintMultiMon(); runMulti(); });
    root.querySelector('.clear').addEventListener('click', () => {
      state.multiMon = null;
      paintMultiMon();
      runMulti();
    });
    document.getElementById('multi-size').addEventListener('change', runMulti);
    state.multiMon = rankedPokemon()[0] || null;
    paintMultiMon();
  }

  function runMulti() {
    const job = ++state.multiJob;
    const mine = state.multiMon;
    const box = document.getElementById('multi-result');
    const progress = document.getElementById('multi-progress');
    if (!mine) {
      progress.hidden = true;
      box.innerHTML = '<p class="placeholder">포켓몬을 고르면 상위 메타와 비교합니다.</p>';
      return;
    }
    const opponents = rankedPokemon().filter(mon => mon.id !== mine.id).slice(0, Number(document.getElementById('multi-size').value));
    const results = [];
    progress.hidden = false;
    progress.max = opponents.length;
    progress.value = 0;
    let index = 0;
    function chunk() {
      if (job !== state.multiJob) return;
      const stop = Math.min(index + 8, opponents.length);
      for (; index < stop; index++) {
        const foe = opponents[index];
        results.push({ foe, result: E.simulate({ left: defaultInput(mine), right: defaultInput(foe), seed: 1 }) });
      }
      progress.value = index;
      if (index >= opponents.length) {
        progress.hidden = true;
        renderMulti(mine, results);
      } else setTimeout(chunk, 0);
    }
    chunk();
  }

  function renderMulti(mine, rows) {
    const wins = rows.filter(row => row.result.winner === 'left').length;
    const losses = rows.filter(row => row.result.winner === 'right').length;
    const draws = rows.length - wins - losses;
    document.getElementById('multi-result').innerHTML = `
      <div class="multi-summary"><h3>${esc(mine.ko)} · ${rows.length}전</h3><div class="multi-bars"><i class="win" style="flex:${wins}"></i><i class="draw" style="flex:${draws}"></i><i class="loss" style="flex:${losses}"></i></div><p>승 ${wins} · 무 ${draws} · 패 ${losses}</p></div>
      <ol class="multi-list">
      ${rows.sort((a, b) => b.result.rating - a.result.rating).map(row => {
        const cls = row.result.winner === 'left' ? 'win' : row.result.winner === 'right' ? 'loss' : 'draw';
        const label = cls === 'win' ? '승' : cls === 'loss' ? '패' : '무';
        return `<li class="${cls}">
          <img src="images/${encodeURIComponent(row.foe.img)}" alt="" loading="lazy">
          <span class="multi-name">${esc(row.foe.ko)}</span>
          <span class="multi-rate" style="--p:${Math.max(0, Math.min(100, row.result.rating / 10))}%"><i></i><b>${row.result.rating}</b></span>
          <span class="multi-res">${label}</span>
        </li>`;
      }).join('')}
      </ol>`;
  }

  function paintMatrixGroup(group) {
    const root = document.querySelector(`.matrix-builder[data-group="${group}"]`);
    const mons = state.matrixGroups[group];
    root.querySelector('.matrix-count').textContent = `${mons.length} / 12`;
    root.querySelector('.matrix-selected').innerHTML = mons.length
      ? mons.map(mon => `<div class="matrix-mon">
          <img src="images/${encodeURIComponent(mon.img)}" alt="">
          <span><b>${esc(mon.ko)}</b><small>${esc(mon.en)}</small></span>
          <button type="button" data-id="${esc(mon.id)}" aria-label="${esc(mon.ko)} 그룹에서 제거">✕</button>
        </div>`).join('')
      : '<p class="matrix-empty">검색해서 포켓몬을 추가하세요.</p>';
  }

  function addMatrixMon(group, mon) {
    const mons = state.matrixGroups[group];
    if (mons.length >= 12 || mons.some(item => item.id === mon.id) || !SETS[mon.id]) return;
    mons.push(mon);
    paintMatrixGroup(group);
  }

  function setupMatrix() {
    document.querySelectorAll('.matrix-builder').forEach(root => {
      const group = root.dataset.group;
      setupSearch(root, mon => addMatrixMon(group, mon));
      root.querySelector('.matrix-selected').addEventListener('click', event => {
        const button = event.target.closest('button[data-id]');
        if (!button) return;
        state.matrixGroups[group] = state.matrixGroups[group].filter(mon => mon.id !== button.dataset.id);
        paintMatrixGroup(group);
      });
      paintMatrixGroup(group);
    });
    document.getElementById('matrix-fill').addEventListener('click', () => {
      const mons = rankedPokemon().slice(0, 12);
      state.matrixGroups.left = mons.slice(0, 6);
      state.matrixGroups.right = mons.slice(6, 12);
      paintMatrixGroup('left');
      paintMatrixGroup('right');
    });
    document.getElementById('matrix-run').addEventListener('click', runMatrix);
    document.getElementById('matrix-export').addEventListener('click', exportMatrix);
  }

  function runMatrix() {
    const left = state.matrixGroups.left;
    const right = state.matrixGroups.right;
    if (!left.length || !right.length) {
      document.getElementById('matrix-result').innerHTML = '<p class="placeholder">양쪽 그룹에 인식할 수 있는 포켓몬을 입력하세요.</p>';
      return;
    }
    const results = left.map(mine => right.map(foe => E.simulate({ left: defaultInput(mine), right: defaultInput(foe), seed: 1 })));
    state.matrixResults = { left, right, results };
    document.getElementById('matrix-result').innerHTML = `<div class="table-scroll"><table class="matrix-table"><thead><tr><th>내＼상대</th>${right.map(mon => `<th>${esc(mon.ko)}</th>`).join('')}<th>평균</th></tr></thead><tbody>
      ${left.map((mon, i) => {
        const average = Math.round(results[i].reduce((sum, result) => sum + result.rating, 0) / results[i].length);
        return `<tr><th>${esc(mon.ko)}</th>${results[i].map(result => `<td class="${result.rating >= 500 ? 'win' : 'loss'}">${result.rating}</td>`).join('')}<td><b>${average}</b></td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function exportMatrix() {
    if (!state.matrixResults) return;
    const data = state.matrixResults;
    const lines = [['내 포켓몬', ...data.right.map(mon => mon.ko)].join(',')];
    data.left.forEach((mon, i) => lines.push([mon.ko, ...data.results[i].map(result => result.rating)].join(',')));
    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `battle-matrix-${state.league}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.battle-tab').forEach(tab => tab.setAttribute('aria-selected', String(tab.dataset.mode === mode)));
    document.querySelectorAll('.battle-pane').forEach(pane => { pane.hidden = pane.id !== `mode-${mode}`; });
    document.getElementById('battle-mode-help').textContent = {
      single: '두 포켓몬의 기술·실드·개체값을 직접 정해 1대1 결과를 봅니다.',
      multi: '내 포켓몬 한 마리를 현재 리그 상위 포켓몬들과 자동으로 대결시킵니다.',
      matrix: '내 그룹과 상대 그룹을 만들고 가능한 모든 1대1 조합을 표로 비교합니다.',
    }[mode];
    try { history.replaceState(null, '', location.pathname + location.search + (mode === 'single' ? '' : `#${mode}`)); } catch (error) { /* file:// */ }
    if (mode === 'multi') runMulti();
  }

  setupSides();
  restoreSide('left', defaultMon(1));
  restoreSide('right', defaultMon(2));
  document.getElementById('battle-league').innerHTML = Format.list.map(f =>
    option(f.key, `${f.ko} · ${Format.capTextOf(f)}`, state.league)).join('');
  paintSide('left');
  paintSide('right');
  setupMulti();
  setupMatrix();

  document.getElementById('timeline-play').addEventListener('click', timelinePlayback);
  document.getElementById('battle-timeline').addEventListener('click', event => {
    const b = event.target.closest('.tl-ev');
    if (b) jumpTo(Number(b.dataset.index));
  });
  document.getElementById('battle-arena').addEventListener('click', event => {
    const b = event.target.closest('.orb-btn, .fast-btn');
    previewMove(b && !b.classList.contains('on') ? b : null);
  });
  document.getElementById('shield-matrix').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const config = buildConfig();
    config.left.shields = Number(button.dataset.mine);
    config.right.shields = Number(button.dataset.foe);
    runBattle(config);
  });
  document.getElementById('battle-league').addEventListener('change', event => {
    Format.go(event.target.value);   // 순위·추천 기술이 전부 바뀌어서 다시 연다
  });
  document.querySelectorAll('.battle-tab').forEach(tab => tab.addEventListener('click', () => setMode(tab.dataset.mode)));
  setMode(['multi', 'matrix'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'single');
  runBattle();
})();
