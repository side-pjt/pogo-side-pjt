'use strict';

/* Shared Pokemon GO PvP math. Kept behind one global to avoid collisions
   between classic scripts loaded by file:// pages. */
(function (root) {
  /* 기본 3리그. 컵(메가 버전·리틀컵 등)은 data/formats/index.js 의 FORMATS 에서 찾는다 */
  const LEAGUES = {
    great: { key: 'great', name: '슈퍼리그', cap: 1500 },
    ultra: { key: 'ultra', name: '하이퍼리그', cap: 2500 },
    master: { key: 'master', name: '마스터리그', cap: 10000 },
  };
  /* CP 10000 = 상한 없음. 개체값은 높을수록 좋아서 15/15/15 가 기본이다 */
  const isUncapped = lg => lg.cap >= 10000;
  const MAX_LEVEL = 50;
  /* 베스트 파트너(Best Buddy) 는 레벨이 1 더 올라가 51까지 쓴다. 켜짐 여부는 format.js 가 정한다 */
  const BUDDY_BONUS = 1;
  const buddyOn = () => !!(root.Format && root.Format.buddy);
  const maxLevel = () => MAX_LEVEL + (buddyOn() ? BUDDY_BONUS : 0);
  const STAB = 1.2;
  const PVP_BONUS = 1.2999999523162841796875; // PvPoke DamageMultiplier.BONUS
  const SHADOW_ATTACK = 1.2;
  const SHADOW_DEFENSE = 1 / 1.2;
  const ENERGY_CAP = 100;
  const BOOST_MIN = -4;
  const BOOST_MAX = 4;
  /* 메가 레벨 — 메가 진화 상태에서만 쓰는 '+' 기술(나이트헤드+ 등)의 위력은 메가 레벨이 오를수록 커진다.
     배율은 공식 발표가 없어 커뮤니티(Dittobase) 관찰값이다 — 공식 수치가 나오면 여기만 고친다 */
  const MEGA_LEVELS = [
    { level: 1, name: '기본', mult: 1 },
    { level: 2, name: '하이', mult: 1.1 },
    { level: 3, name: '맥스', mult: 1.2 },
    { level: 4, name: '슈퍼맥스', mult: 1.3 },
  ];
  const isPlusMove = id => /_PLUS$/.test(id || '');
  function megaMove(mv, level) {
    if (!mv || !isPlusMove(mv.id)) return mv;
    const row = MEGA_LEVELS.find(x => x.level === level) || MEGA_LEVELS[0];
    return Object.assign({}, mv, { power: mv.power * row.mult });
  }
  const CPM_TABLE = () => root.CPM || [];
  const TYPE_DATA = () => root.TYPES || { chart: {} };
  const buildCache = new Map();

  /* 키를 안 주면 지금 보고 있는 포맷(format.js) */
  function league(value) {
    if (value == null && root.Format) value = root.Format.key;
    if (LEAGUES[value]) return LEAGUES[value];
    const f = (root.FORMATS || []).find(x => x.key === value);
    return f ? { key: f.key, name: f.ko, cap: f.cp } : LEAGUES.great;
  }

  function statsAt(base, ivs, level) {
    const cpm = CPM_TABLE()[Math.round((level - 1) * 2)];
    if (!cpm) throw new Error(`지원하지 않는 레벨입니다: ${level}`);
    const atk = (base[0] + ivs[0]) * cpm;
    const def = (base[1] + ivs[1]) * cpm;
    const hpRaw = (base[2] + ivs[2]) * cpm;
    return {
      atk,
      def,
      hp: Math.max(10, Math.floor(hpRaw)),
      cp: Math.max(10, Math.floor(atk * Math.sqrt(def) * Math.sqrt(hpRaw) / 10)),
    };
  }

  function bestBuild(base, ivs, cap = 1500, levelLimit = maxLevel()) {
    let out = null;
    for (let level = 1; level <= levelLimit; level += 0.5) {
      const stats = statsAt(base, ivs, level);
      if (stats.cp > cap) break;
      out = Object.assign({ level, ivs: ivs.slice() }, stats);
    }
    if (!out) out = Object.assign({ level: 1, ivs: ivs.slice() }, statsAt(base, ivs, 1));
    out.product = out.atk * out.def * out.hp;
    return out;
  }

  /* floor: 개체값 하한 (레이드·리서치 10 등). 안 주면 종의 기본값(mon.ivFloor)을 쓴다.
     순위는 하한 안의 조합끼리 매긴다 — 레이드로만 얻는 종은 0/15/15 같은 개체가 나올 수 없다. */
  function allBuilds(mon, leagueKey, floor) {
    const lg = league(leagueKey);
    const lo = Math.max(0, Math.min(15, floor == null ? (mon.ivFloor || 0) : floor));
    const cacheKey = `${mon.id}:${lg.cap}:${maxLevel()}:${lo}`;   // CP 상한이 같은 컵끼리는 결과가 같다
    if (buildCache.has(cacheKey)) return buildCache.get(cacheKey);
    const out = [];
    for (let atk = lo; atk < 16; atk++)
      for (let def = lo; def < 16; def++)
        for (let hp = lo; hp < 16; hp++)
          out.push(bestBuild(mon.base, [atk, def, hp], lg.cap));
    // 스탯곱·공격이 같으면(HP 내림으로 생기는 동률) 개체값 합이 큰 쪽을 앞에 — 마스터리그 1등이 15/15/15 로 나온다
    const sum = b => b.ivs[0] + b.ivs[1] + b.ivs[2];
    out.sort((a, b) => b.product - a.product || b.atk - a.atk || sum(b) - sum(a));
    out.forEach((build, index) => { build.rank = index + 1; });
    buildCache.set(cacheKey, out);
    return out;
  }

  function presets(mon, leagueKey) {
    const lg = league(leagueKey);
    if (isUncapped(lg)) {
      const hundo = bestBuild(mon.base, [15, 15, 15], lg.cap);
      return { rank1: hundo, maxAtk: hundo, hundo,
        pvpoke: mon.pvIv ? bestBuild(mon.base, mon.pvIv, lg.cap) : hundo };
    }
    const all = allBuilds(mon, lg.key);
    let maxAtk = all[0];
    for (const build of all) if (build.atk > maxAtk.atk) maxAtk = build;
    return {
      rank1: all[0],
      maxAtk,
      hundo: bestBuild(mon.base, [15, 15, 15], lg.cap),
      pvpoke: mon.pvIv ? bestBuild(mon.base, mon.pvIv, lg.cap) : undefined,
    };
  }

  function buildFor(mon, options = {}) {
    const lg = league(options.league);
    const ivs = (options.ivs || (isUncapped(lg) ? [15, 15, 15] : presets(mon, lg.key).rank1.ivs)).slice();
    if (options.level) return Object.assign(
      { level: options.level, ivs },
      statsAt(mon.base, ivs, options.level),
    );
    return bestBuild(mon.base, ivs, lg.cap);
  }

  function typeMultiplier(moveType, defenderTypes) {
    const chart = TYPE_DATA().chart || {};
    return (defenderTypes || []).reduce(
      (value, type) => value * ((chart[moveType] && chart[moveType][type] != null) ? chart[moveType][type] : 1),
      1,
    );
  }

  function boostMultiplier(stage) {
    const n = Math.max(BOOST_MIN, Math.min(BOOST_MAX, Number(stage) || 0));
    return n >= 0 ? (4 + n) / 4 : 4 / (4 - n);
  }

  function damage(attacker, defender, move) {
    const stab = attacker.types.includes(move.type) ? STAB : 1;
    const effectiveness = typeMultiplier(move.type, defender.types);
    const attack = attacker.stats.atk * boostMultiplier(attacker.boosts.atk) *
      (attacker.shadow ? SHADOW_ATTACK : 1);
    const defense = defender.stats.def * boostMultiplier(defender.boosts.def) *
      (defender.shadow ? SHADOW_DEFENSE : 1);
    return Math.max(1, Math.floor(0.5 * move.power * attack / defense * stab * effectiveness * PVP_BONUS) + 1);
  }

  function moveFromRow(id, row) {
    if (!row) return null;
    const fast = Number(row[4]) > 0;
    return {
      id,
      name: row[0],
      type: row[1],
      power: Number(row[2]) || 0,
      fast,
      turns: fast ? Number(row[3]) || 1 : 1,
      energyGain: fast ? Number(row[4]) || 0 : 0,
      energyCost: fast ? 0 : Number(row[3]) || 0,
      buff: row[5] || null,
    };
  }

  root.BattleCore = {
    LEAGUES,
    league,
    isUncapped,
    MAX_LEVEL,
    maxLevel,
    MEGA_LEVELS,
    isPlusMove,
    megaMove,
    ENERGY_CAP,
    BOOST_MIN,
    BOOST_MAX,
    statsAt,
    bestBuild,
    allBuilds,
    presets,
    buildFor,
    typeMultiplier,
    boostMultiplier,
    damage,
    moveFromRow,
  };
})(typeof window !== 'undefined' ? window : globalThis);
