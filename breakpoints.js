'use strict';

/* 개체값 지점 — 노말어택 데미지가 1 바뀌는 선.

   데미지 = floor(0.5 × 위력 × 공격 ÷ 방어 × 보정) + 1 이라 스탯이 조금 달라도 데미지는 그대로이다가
   어느 선을 넘는 순간 1이 바뀐다. 노말어택은 한 방이 2~10 정도라 1 차이가 크다.
     방어 지점: 내 방어가 이 값 이상이면 상대 노말어택이 1 덜 들어온다 (벌크포인트)
     공격 지점: 내 공격이 이 값 이상이면 내 노말어택이 1 더 들어간다 (브레이크포인트)
   상대는 그 포맷 상위 종의 대표 개체(PvPoke 기본 개체값, 없으면 스탯곱 1등)와 추천 노말어택으로 본다.
   화면 없이 계산만 한다 — 그리기는 ivs.js. */
(function (root) {
  const C = () => root.BattleCore;
  const CPM = () => root.CPM || [];
  const topCache = new Map();

  /* 스탯곱 1등 개체. BattleCore.allBuilds 는 4,096조합을 레벨마다 훑어 상대 30종에 쓰기엔 느리다 —
     조합마다 레벨을 이분 탐색한다 (types.js 의 체급 계산과 같은 방법) */
  function topBuild(mon, cap, maxLv) {
    const lo = cap >= 10000 ? 15 : Math.max(0, Math.min(15, mon.ivFloor || 0));
    const key = `${mon.id}:${cap}:${maxLv}:${lo}`;
    if (topCache.has(key)) return topCache.get(key);
    const cpm = CPM(), top = Math.round((maxLv - 1) * 2), base = mon.base;
    const cpAt = (A, D, H, c) => Math.floor(A * c * Math.sqrt(D * c) * Math.sqrt(H * c) / 10);
    let best = null;
    for (let a = lo; a < 16; a++) for (let d = lo; d < 16; d++) for (let h = lo; h < 16; h++) {
      const A = base[0] + a, D = base[1] + d, H = base[2] + h;
      let l = 0, r = top;
      while (l < r) {
        const m = (l + r + 1) >> 1;
        if (cpAt(A, D, H, cpm[m]) <= cap) l = m; else r = m - 1;
      }
      const c = cpm[l], hp = Math.max(10, Math.floor(H * c)), product = A * c * D * c * hp;
      if (!best || product > best.product)
        best = { product, atk: A * c, def: D * c, hp, level: 1 + l / 2, ivs: [a, d, h] };
    }
    topCache.set(key, best);
    return best;
  }

  /* 상대 대표 개체 — 그 포맷의 PvPoke 기본 개체값이 있으면 그것, 없으면 스탯곱 1등 */
  function rivalBuild(mon, lg, defaultIvs) {
    const iv = defaultIvs && defaultIvs[mon.id];
    if (iv) return C().bestBuild(mon.base, iv, lg.cap);
    return topBuild(mon, lg.cap, C().maxLevel());
  }

  function fastMoveOf(mon, movesets) {
    const set = movesets && movesets[mon.id];
    const id = (set && set[0]) || (mon.fast && mon.fast[0] && mon.fast[0].id);
    const mv = id ? C().moveFromRow(id, (root.MOVES || {})[id]) : null;
    return mv && mv.fast && mv.power > 0 ? mv : null;
  }

  const fighter = (mon, stats) => ({ types: mon.types, shadow: !!mon.shadow, stats, boosts: { atk: 0, def: 0 } });

  /* ok(x) 가 거짓→참으로 바뀌는 가장 작은 x. lo 는 거짓, hi 는 참 */
  function edge(lo, hi, ok) {
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      if (ok(mid)) hi = mid; else lo = mid;
    }
    return hi;
  }

  /* 한 상대에 대한 지점들. dmgOf(build) = 그 개체일 때 데미지, better(d, t) = 선을 넘었는지 */
  function pointsFor(kind, builds, rival, move, dmgOf, dmgAt) {
    const dmg = builds.map(dmgOf);
    let min = Infinity, max = -Infinity;
    for (const d of dmg) { if (d < min) min = d; if (d > max) max = d; }
    if (min === max) return [];
    const stat = kind === 'def' ? 'def' : 'atk';
    const ivAt = kind === 'def' ? 1 : 0;
    const out = [];
    for (let to = kind === 'def' ? max - 1 : min + 1; kind === 'def' ? to >= min : to <= max; to += kind === 'def' ? -1 : 1) {
      const pass = d => (kind === 'def' ? d <= to : d >= to);
      let passN = 0, best = null, loFail = -Infinity, hiPass = Infinity, ivMin = 15;
      builds.forEach((b, i) => {
        if (pass(dmg[i])) {
          passN++;
          if (!best) best = b;                       // builds 는 스탯곱 순
          if (b[stat] < hiPass) hiPass = b[stat];
          if (b.ivs[ivAt] < ivMin) ivMin = b.ivs[ivAt];
        } else if (b[stat] > loFail) loFail = b[stat];
      });
      const from = kind === 'def' ? to + 1 : to - 1;
      out.push({
        kind, rival: rival.mon, rivalBuild: rival.build, move, from, to,
        stat: edge(loFail, hiPass, x => pass(dmgAt(x))),
        pass: passN, total: builds.length, best, ivMin,
        top: pass(dmg[0]),                           // 스탯곱 1등 개체가 넘는가
        change: 1 / from,
      });
    }
    return out;
  }

  /* 중요도 — 데미지가 많이 바뀔수록, 순위 높은 상대일수록, 개체를 실제로 가르는 선일수록(전부 넘거나 거의 못 넘는 선은 뒤로),
     넘는 데 스탯곱을 많이 버려야 하면 뒤로. 기준은 임의로 정한 것이다 */
  function score(p, index, count, topProduct) {
    const share = p.pass / p.total;
    const split = Math.max(0.15, 4 * share * (1 - share));
    const loss = 1 - p.best.product / topProduct;
    return p.change * (1 - index / (count * 1.5)) * split * (loss > 0.05 ? 0.3 : 1);
  }

  /* mon: 내 포켓몬, builds: 그 개체값 조합 전부(스탯곱 순), rivals: 순위 순 상대 목록 */
  function compute(mon, builds, rivals, options = {}) {
    const lg = C().league(options.league);
    const movesets = options.movesets || {};
    const myMove = fastMoveOf(mon, movesets);
    const def = [], atk = [];
    rivals.forEach((rmon, index) => {
      const build = rivalBuild(rmon, lg, options.defaultIvs);
      const rival = { mon: rmon, build };
      const foe = fighter(rmon, build);
      const add = (list, pts) => pts.forEach(p => { p.score = score(p, index, rivals.length, builds[0].product); list.push(p); });
      const foeMove = fastMoveOf(rmon, movesets);
      if (foeMove) add(def, pointsFor('def', builds, rival, foeMove,
        b => C().damage(foe, fighter(mon, b), foeMove),
        x => C().damage(foe, fighter(mon, { atk: 1, def: x }), foeMove)));
      if (myMove) add(atk, pointsFor('atk', builds, rival, myMove,
        b => C().damage(fighter(mon, b), foe, myMove),
        x => C().damage(fighter(mon, { atk: x, def: 1 }), foe, myMove)));
    });
    const byScore = (a, b) => b.score - a.score;
    return { def: def.sort(byScore), atk: atk.sort(byScore), myMove, uncapped: C().isUncapped(lg) };
  }

  const passes = (point, build) => build[point.kind === 'def' ? 'def' : 'atk'] >= point.stat;

  root.Breakpoints = { compute, passes, topBuild, fastMoveOf };
})(typeof window !== 'undefined' ? window : globalThis);
