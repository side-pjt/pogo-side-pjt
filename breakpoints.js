'use strict';

/* 개체값 지점 — 노말어택 데미지가 1 바뀌는 선.

   데미지 = floor(0.5 × 위력 × 공격 ÷ 방어 × 보정) + 1 이라 스탯이 조금 달라도 데미지는 그대로이다가
   어느 선을 넘는 순간 1이 바뀐다. 노말어택은 한 방이 2~10 정도라 1 차이가 크다.
     방어 지점: 내 방어가 이 값 이상이면 상대 노말어택이 1 덜 들어온다 (벌크포인트)
     공격 지점: 내 공격이 이 값 이상이면 내 노말어택이 1 더 들어간다 (브레이크포인트)
     버티는 선: 방어와 HP 를 같이 봐서, 상대 기술(차징기·노말어택)을 가득 찬 HP 에서 한 방 더 버틴다
   상대는 그 포맷 상위 종의 대표 개체(PvPoke 기본 개체값, 없으면 스탯곱 1등)와 추천 노말어택으로 본다.
   화면 없이 계산만 한다 — 그리기는 ivs.js. */
(function (root) {
  const C = () => root.BattleCore;
  const CPM = () => root.CPM || [];
  const topCache = new Map();
  /* 버티는 선은 노말어택까지 세면 수백 개가 나온다(20방 → 21방 같은 것) — 중요한 것만 남긴다 */
  const HP_KEEP = 12;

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

  /* 추천 스페셜어택들 (위력이 있는 것만). 기술에 붙은 능력치 변화는 보지 않는다 */
  function chargedMovesOf(mon, movesets) {
    const set = (movesets && movesets[mon.id]) || [];
    return set.slice(1).map(id => C().moveFromRow(id, (root.MOVES || {})[id])).filter(mv => mv && !mv.fast && mv.power > 0);
  }

  const fighter = (mon, stats) => ({ types: mon.types, shadow: !!mon.shadow, stats, boosts: { atk: 0, def: 0 } });

  /* 데미지는 내 방어(또는 공격) 값 하나로 정해진다. 4,096조합이어도 서로 다른 값은 수백 개라 값마다 한 번만 계산한다 */
  function memo(stat, fn) {
    const seen = new Map();
    return b => {
      let v = seen.get(b[stat]);
      if (v === undefined) { v = fn(b); seen.set(b[stat], v); }
      return v;
    };
  }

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

  /* 버티는 선 — 가득 찬 HP 에서 그 기술을 몇 방 맞아야 쓰러지는가(= ceil(HP ÷ 데미지)).
     방어와 HP 가 함께 정해서 스탯 하나의 값으로는 못 적는다. 넘는지는 개체마다 직접 센다 */
  function survivePoints(builds, rival, move, dmgOf) {
    const hitsOf = b => Math.ceil(b.hp / dmgOf(b));
    const hits = builds.map(hitsOf);
    let min = Infinity, max = -Infinity;
    for (const h of hits) { if (h < min) min = h; if (h > max) max = h; }
    const out = [];
    for (let to = min + 1; to <= max; to++) {
      let passN = 0, best = null;
      builds.forEach((b, i) => { if (hits[i] >= to) { passN++; if (!best) best = b; } });
      out.push({
        kind: 'hp', rival: rival.mon, rivalBuild: rival.build, move, from: to - 1, to,
        hitsOf, pass: passN, total: builds.length, best,
        top: hits[0] >= to,
        change: 1 / (to - 1),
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
    const def = [], atk = [], hp = [], rivalBuilds = [];
    rivals.forEach((rmon, index) => {
      const build = rivalBuild(rmon, lg, options.defaultIvs);
      const rival = { mon: rmon, build };
      rivalBuilds.push(build);
      const foe = fighter(rmon, build);
      const add = (list, pts) => pts.forEach(p => { p.score = score(p, index, rivals.length, builds[0].product); list.push(p); });
      /* 상대 기술 — 보통은 추천 기술만. options.movesOf 가 있으면 그것이 준 기술 전부(상대를 골라 볼 때) */
      const picked = options.movesOf ? options.movesOf(rmon) : null;
      const toMove = id => C().moveFromRow(id, (root.MOVES || {})[id]);
      const usable = mv => mv && mv.power > 0;
      const foeFast = picked ? picked.fast.map(toMove).filter(mv => usable(mv) && mv.fast)
        : [fastMoveOf(rmon, movesets)].filter(Boolean);
      const foeCharged = picked ? picked.charged.map(toMove).filter(mv => usable(mv) && !mv.fast)
        : chargedMovesOf(rmon, movesets);
      for (const foeMove of foeFast) add(def, pointsFor('def', builds, rival, foeMove,
        memo('def', b => C().damage(foe, fighter(mon, b), foeMove)),
        x => C().damage(foe, fighter(mon, { atk: 1, def: x }), foeMove)));
      for (const mv of foeFast.concat(foeCharged))
        add(hp, survivePoints(builds, rival, mv, memo('def', b => C().damage(foe, fighter(mon, b), mv))));
      if (myMove) add(atk, pointsFor('atk', builds, rival, myMove,
        memo('atk', b => C().damage(fighter(mon, b), foe, myMove)),
        x => C().damage(fighter(mon, { atk: x, def: 1 }), foe, myMove)));
    });
    const byScore = (a, b) => b.score - a.score;
    return { def: def.sort(byScore), atk: atk.sort(byScore), hp: hp.sort(byScore).slice(0, HP_KEEP), rivals: rivalBuilds, myMove, uncapped: C().isUncapped(lg) };
  }

  const passes = (point, build) => point.kind === 'hp'
    ? point.hitsOf(build) >= point.to
    : build[point.kind === 'def' ? 'def' : 'atk'] >= point.stat;

  root.Breakpoints = { compute, passes, topBuild, fastMoveOf, chargedMovesOf };
})(typeof window !== 'undefined' ? window : globalThis);
