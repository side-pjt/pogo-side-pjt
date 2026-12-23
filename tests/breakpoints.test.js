'use strict';

/* 개체값 지점(breakpoints.js) — 적힌 선과 실제 데미지가 모든 개체값 조합에서 맞아야 한다 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const context = { console };
context.window = context;
context.globalThis = context;
vm.createContext(context);
const run = file => vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
for (const file of ['data/data.js', 'data/moves.js', 'data/formats/index.js', 'data/formats/great.js',
  'data/formats/master.js', 'battle-core.js', 'breakpoints.js']) run(file);

const C = context.BattleCore;
const B = context.Breakpoints;
const species = new Map(context.POKEMON.map(p => [p.id, p]));
const side = (mon, stats) => ({ types: mon.types, shadow: !!mon.shadow, stats, boosts: { atk: 0, def: 0 } });

function check(id, league) {
  const data = context.FORMAT_DATA[league];
  const mon = species.get(id);
  const rivals = data.ranking.map(x => species.get(x)).filter(Boolean).slice(0, 30);
  const builds = C.allBuilds(mon, league);
  const out = B.compute(mon, builds, rivals, { league, movesets: data.movesets, defaultIvs: data.defaultIvs });
  assert.ok(out.def.length && out.atk.length, `${id} ${league}: 지점이 없다`);

  for (const p of out.def.concat(out.atk)) {
    const label = `${id} ${league} ${p.kind} ${p.rival.id} ${p.move.id} ${p.from}→${p.to}`;
    const foe = side(p.rival, p.rivalBuild);
    assert.equal(Math.abs(p.from - p.to), 1, label);
    assert.ok(p.pass > 0 && p.pass < p.total, `${label}: 가르지 못하는 선`);
    let passed = 0, best = null;
    for (const b of builds) {
      const dmg = p.kind === 'def' ? C.damage(foe, side(mon, b), p.move) : C.damage(side(mon, b), foe, p.move);
      const over = p.kind === 'def' ? dmg <= p.to : dmg >= p.to;
      assert.equal(B.passes(p, b), over, `${label}: ${b.ivs.join('/')} 데미지 ${dmg}`);
      if (over) { passed++; if (!best) best = b; }
    }
    assert.equal(passed, p.pass, label);
    assert.equal(p.best, best, `${label}: 넘는 최고 개체`);
    assert.equal(p.top, B.passes(p, builds[0]), label);
  }
  /* 버티는 선: ceil(HP ÷ 데미지) 가 한 방 늘어나는 개체만 넘는다 */
  for (const p of out.hp) {
    const label = `${id} ${league} hp ${p.rival.id} ${p.move.id} ${p.from}→${p.to}`;
    const foe = side(p.rival, p.rivalBuild);
    assert.equal(p.to - p.from, 1, label);
    assert.ok(p.pass > 0 && p.pass < p.total, `${label}: 가르지 못하는 선`);
    let passed = 0, best = null;
    for (const b of builds) {
      const hits = Math.ceil(b.hp / C.damage(foe, side(mon, b), p.move));
      assert.equal(B.passes(p, b), hits >= p.to, `${label}: ${b.ivs.join('/')} ${hits}방`);
      if (hits >= p.to) { passed++; if (!best) best = b; }
    }
    assert.equal(passed, p.pass, label);
    assert.equal(p.best, best, label);
  }
  return out;
}

/* 빠른 1등 찾기가 전수 계산(allBuilds)과 같은 개체를 고른다 */
for (const id of ['altaria', 'cramorant', 'hydreigon_shadow', 'azumarill']) {
  const mon = species.get(id);
  const fast = B.topBuild(mon, 1500, C.maxLevel());
  const full = C.allBuilds(mon, 'great')[0];
  assert.equal(fast.product, full.product, `${id}: 1등 개체 스탯곱`);
}

/* 윽우지: 파비코리 용의숨결을 덜 맞는 방어 선이 있다 */
const cram = check('cramorant', 'great');
assert.ok(cram.def.some(p => p.rival.id === 'altaria' && p.move.id === 'DRAGON_BREATH'), '윽우지 ← 파비코리 용의숨결 선');

assert.ok(cram.hp.some(p => !p.move.fast), '윽우지: 스페셜어택을 버티는 선');

/* 그림자 삼삼드래: 용의숨결이 더 들어가는 공격 선이 있다. 마스터리그는 레벨이 같아 개체값으로 바로 읽힌다 */
check('hydreigon_shadow', 'great');
const hyd = check('hydreigon_shadow', 'master');
assert.equal(hyd.myMove.id, 'DRAGON_BREATH');
assert.ok(hyd.uncapped);
for (const p of hyd.atk) {
  const lowest = C.bestBuild(species.get('hydreigon_shadow').base, [p.ivMin, 15, 15], 10000);
  assert.ok(B.passes(p, lowest), `공격 개체값 ${p.ivMin} 이 선을 넘어야 한다`);
  if (p.ivMin > 0) assert.ok(!B.passes(p, C.bestBuild(species.get('hydreigon_shadow').base, [p.ivMin - 1, 15, 15], 10000)));
}

/* 상대를 골라 볼 때: 준 기술 전부를 본다 (파비코리의 쪼기 포함) */
{
  const data = context.FORMAT_DATA.great;
  const mon = species.get('cramorant'), alt = species.get('altaria');
  const builds = C.allBuilds(mon, 'great');
  const out = B.compute(mon, builds, [alt], { league: 'great', movesets: data.movesets, defaultIvs: data.defaultIvs,
    movesOf: () => ({ fast: ['DRAGON_BREATH', 'PECK'], charged: ['MOONBLAST'] }) });
  assert.equal(out.rivals.length, 1);
  const used = new Set(out.def.concat(out.hp).map(p => p.move.id));
  assert.ok(used.has('DRAGON_BREATH'), '용의숨결 선');
  assert.ok([...used].every(id => ['DRAGON_BREATH', 'PECK', 'MOONBLAST'].includes(id)), [...used].join());
  assert.ok(out.def.concat(out.atk, out.hp).every(p => p.rival.id === 'altaria'));
}

console.log('breakpoints.test.js 통과');
