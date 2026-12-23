'use strict';

/* ------------------------------------------------------------------
   개체값 고르기 — 왜 슈퍼리그는 공격이 낮은 개체가 좋은가

   CP = floor(공격 x sqrt(방어) x sqrt(HP) / 10) 이고 CP 1500 상한이 있다. (CP의 HP는 내림 전 값)
   공격은 CP를 가장 많이 올리는 값이라, 공격 개체값이 낮으면 같은 1500 CP
   안에서 레벨을 더 올릴 수 있고 결과적으로 방어·HP가 커진다.

   스탯곱(공격 x 방어 x HP)이 클수록 오래 버틴다. 1등 개체는 이 값이 최대인 조합이다.
------------------------------------------------------------------ */

/* 개체값 하한 안의 조합 전수 탐색 → 스탯곱 내림차순. 하한 없으면 4,096조합 */
function ranked(mon) {
  return BattleCore.allBuilds(mon, undefined, floorSel);
}

/* 얻은 방법에 따른 개체값 하한. 고르기 전에는 종의 기본값(레이드 전용 종은 10) */
let floorSel = 0;
const FLOOR_OPTIONS = [
  [0, '제한 없음 (야생·교환 등)'],
  [4, '날씨 부스트 야생'],
  [10, '레이드·리서치·알'],
  [12, '럭키 교환'],
];
function setMon(m) {
  mon = m;
  floorSel = m ? (m.ivFloor || 0) : 0;
}
const countText = n => n.toLocaleString('ko-KR');

function findBuild(mon, ivs) {
  const key = ivs.join(',');
  return ranked(mon).find(b => b.ivs.join(',') === key);
}

/* ------------------------------------------------------------------
   화면
------------------------------------------------------------------ */

let mon = null;
// 기본값은 흔히 권장되는 조합. 15·15·15 카드와 겹치지 않아 비교가 바로 보인다.
let myIvs = [0, 15, 15];

function paint() {
  const box = document.getElementById('iv-result');
  const chosen = document.querySelector('.cmp-picker .chosen');

  paintVs();
  if (!mon) {
    chosen.hidden = true;
    document.querySelector('.ivs').hidden = true;
    box.innerHTML = '<p class="placeholder">포켓몬을 고르면 개체값별 결과가 나옵니다.</p>';
    return;
  }

  chosen.hidden = false;
  document.querySelector('.ivs').hidden = false;
  chosen.querySelector('.chosen-img').src = 'images/' + encodeURIComponent(mon.img);
  chosen.querySelector('.chosen-img').alt = `${mon.ko} 이미지`;
  chosen.querySelector('.chosen-name').innerHTML = nameHtml(mon);
  chosen.querySelector('.chosen-rank').textContent = `${rankText(mon)} · ${mon.types.join(' / ')}${mon.mega ? ' · 메가 전투용 CP 보정 미반영' : ''}`;

  // 메가 폼만: PvPoke 기본 개체값 빠른 선택
  const pvBtn = document.getElementById('iv-pv');
  if (mon.pvIv && mon.pvIv.every(v => v >= floorSel)) {
    pvBtn.hidden = false;
    pvBtn.dataset.ivs = mon.pvIv.join('/');
    pvBtn.textContent = 'PvPoke 기본 ' + mon.pvIv.join(' · ');
  } else {
    pvBtn.hidden = true;
  }
  const showPv = !pvBtn.hidden;

  myIvs = myIvs.map(v => Math.max(floorSel, v));   // 하한 아래 값은 나올 수 없다
  const all = ranked(mon);
  const best = all[0];
  const floorSelect = document.getElementById('iv-floor');
  floorSelect.value = String(floorSel);
  document.getElementById('iv-floor-note').textContent = floorSel
    ? `개체값이 전부 ${floorSel} 이상인 ${countText(all.length)}조합 안에서 순위를 매깁니다.`
    : '';
  document.querySelectorAll('.iv-input').forEach(inp => { inp.min = floorSel; });
  rankInputEl().max = all.length;
  rankInputEl().placeholder = `1~${countText(all.length)}`;
  const hundo = findBuild(mon, [15, 15, 15]);
  const mine = findBuild(mon, myIvs);

  // 치는 중인 칸은 덮어쓰지 않는다 (하한 10 이상인 종에서 '1' 을 치고 '2' 를 이어 칠 수 없게 된다)
  document.querySelectorAll('.iv-input').forEach((inp, i) => { if (inp !== document.activeElement) inp.value = myIvs[i]; });
  const rankInp = document.querySelector('.iv-rank-input');
  if (document.activeElement !== rankInp) rankInp.value = mine ? mine.rank : '';   // 적는 중에는 건드리지 않는다

  const pct = b => ((b.product / best.product) * 100).toFixed(1);

  // 다시 그려도 펼쳐 둔 칸(나머지 선·숫자 자세히)은 그대로 둔다
  const opened = [...box.querySelectorAll('details')].map(d => d.open);

  box.innerHTML = `
    ${gradeBlock(mine, best, all)}
    ${statBars(mine, best, hundo)}
    ${pointsBlock(mine, all)}

    <details class="more">
      <summary>숫자로 자세히 보기</summary>
      <p class="answer-sub" style="margin-top:8px"><b>${esc(mon.ko)}</b> 의 개체값 ${countText(all.length)}조합을 전부 계산했습니다.
      각 조합은 ${Format.capText}을 넘지 않는 가장 높은 레벨 기준입니다.</p>
    <p class="scroll-hint">표를 좌우로 밀어 전체 수치를 확인하세요.</p>
    <div class="table-scroll" tabindex="0" aria-label="개체값 상세 수치, 가로로 스크롤 가능">
      <table class="cmp-table">
        <thead><tr><th>구분</th><th>개체값</th><th>레벨</th><th>CP</th>
          <th>공격</th><th>방어</th><th>HP</th><th>버티는 정도</th></tr></thead>
        <tbody>
          ${row('내 개체값', mine, pct(mine))}
          ${row('1등 개체', best, pct(best))}
          ${row('15 · 15 · 15', hundo, pct(hundo))}
          ${showPv ? row('PvPoke 기본', findBuild(mon, mon.pvIv), pct(findBuild(mon, mon.pvIv))) : ''}
        </tbody>
      </table>
    </div>

    <p class="answer-sub">
      ‘버티는 정도’는 스탯곱(공격 × 방어 × HP)을 1등 개체 대비 비율로 본 값입니다.
      내 개체값은 ${countText(all.length)}조합 중 <b>${mine.rank}위</b>입니다.
    </p>

    ${verdictBlock(mine, best, hundo)}
    </details>`;
  box.querySelectorAll('details').forEach((d, i) => { if (opened[i]) d.open = true; });
}

/* 전체 조합 중 순위를 등급으로 바꾼다. 기준은 임의로 정한 것이라 화면에도 적어 둔다. */
function gradeOf(rank, total) {
  const top = rank / total * 100;
  if (top <= 1) return { g: 'S', cls: 's', text: '버티는 힘 최상급입니다' };
  if (top <= 10) return { g: 'A', cls: 'a', text: '충분히 좋은 개체입니다' };
  if (top <= 30) return { g: 'B', cls: 'b', text: '무난한 개체입니다' };
  return { g: 'C', cls: 'c', text: '더 좋은 개체가 많습니다' };
}

function gradeBlock(mine, best, all) {
  const total = all.length;
  const topPct = Math.max(0.1, mine.rank / total * 100);
  const g = gradeOf(mine.rank, total);
  const hold = mine.product / best.product * 100;
  const holdLabel = hold >= 99 ? ['매우 좋음', 'good'] : hold >= 97 ? ['좋음', 'good'] : hold >= 94 ? ['보통', 'acc'] : ['약함', 'bad'];

  // 공격 실수치가 전체 조합 중 얼마나 높은지 = 차징 우선권(CMP) 쪽 강도
  const beaten = all.filter(b => b.atk < mine.atk).length / total * 100;
  const cmpLabel = beaten >= 70 ? ['강함', 'good'] : beaten >= 30 ? ['보통', 'acc'] : ['약함', 'bad'];

  return `
    <div class="iv-grade">
      <span class="iv-g ${g.cls}">${g.g}</span>
      <div>
        <div class="iv-g-title">상위 ${topPct.toFixed(1)}% · ${g.text}</div>
        <div class="iv-g-sub">${esc(mon.ko)} ${mine.ivs.join('/')} · ${countText(total)}조합 중 ${mine.rank}위</div>
        <div class="iv-pct"><i style="width:${(100 - topPct).toFixed(1)}%"></i></div>
      </div>
    </div>
    <div class="iv-two">
      <div class="iv-verdict"><span class="k">오래 버티기</span>
        <b class="${holdLabel[1]}">${holdLabel[0]} · 1등의 ${hold.toFixed(1)}%</b>
        <span>스탯곱(공격×방어×HP) 기준</span></div>
      <div class="iv-verdict"><span class="k">차징 우선권 (CMP)</span>
        <b class="${cmpLabel[1]}">${cmpLabel[0]} · 공격이 ${beaten.toFixed(0)}%의 조합보다 높음</b>
        <span>같은 턴 차징에서 이기기 쉬운 정도</span></div>
    </div>
    <p class="iv-grade-note">등급 기준: S 상위 1% · A 10% · B 30% · 그 아래 C</p>`;
}

/* 공격·방어·HP·레벨을 내 개체, 1등, 15/15/15로 겹쳐 비교한다.
   차이가 보이도록 막대 축을 잘라서 그린다(0이 아니라 최댓값의 70%에서 시작). */
function statBars(mine, best, hundo) {
  const sets = [
    ['내 개체', 'me', mine], ['1등', 'best', best], ['15/15/15', 'hundo', hundo],
  ];
  const stats = [
    ['공격', b => b.atk, v => v.toFixed(1)],
    ['방어', b => b.def, v => v.toFixed(1)],
    ['HP', b => b.hp, v => String(v)],
    ['레벨', b => b.level, v => 'Lv' + v],
  ];
  const rows = stats.map(([name, get, fmt]) => {
    const vals = sets.map(([, , b]) => get(b));
    const hi = Math.max(...vals), lo = hi * 0.7;
    const bars = sets.map(([label, cls, b]) => {
      const v = get(b);
      const w = Math.max(4, (v - lo) / (hi - lo) * 100);
      return `<div class="iv-bar ${cls}"><i style="width:${w.toFixed(1)}%"></i><em>${fmt(v)}</em></div>`;
    }).join('');
    return `<div class="iv-bar-row"><span>${name}</span><div class="iv-bar-stack">${bars}</div></div>`;
  }).join('');
  return `
    <div class="iv-bars">
      <div class="iv-bars-title">같은 ${Format.capText}에서 이렇게 달라집니다</div>
      ${rows}
      <div class="iv-bars-leg">
        <span><i class="me"></i>내 개체 ${mine.ivs.join('/')}</span>
        <span><i class="best"></i>1등 ${best.ivs.join('/')}</span>
        <span><i class="hundo"></i>15/15/15</span>
      </div>
      <p class="iv-grade-note">막대는 차이가 잘 보이도록 최댓값의 70%부터 그렸습니다.</p>
    </div>`;
}

/* ------------------------------------------------------------------
   꼭 챙길 선 — 노말어택 데미지가 1 바뀌는 개체값 지점 (계산은 breakpoints.js)
   순위(스탯곱)와 별개로, 이 선을 넘느냐에 따라 자주 만나는 상대와의 노말어택 싸움이 달라진다.
------------------------------------------------------------------ */
const POINT_RIVALS = 30;   // 지금 포맷 상위 몇 종을 상대로 볼지
const POINT_SHOW = 4;      // 먼저 보여 줄 개수. 나머지는 접어 둔다
const pointCache = new Map();

function pointsOf(all) {
  const key = `${mon.id}:${floorSel}:${BattleCore.maxLevel()}`;
  if (!pointCache.has(key)) pointCache.set(key, Breakpoints.compute(mon, all, DATA.slice(0, POINT_RIVALS), {
    movesets: FORMAT_SETS,
    defaultIvs: (FORMAT_DATA[FORMAT.key] || {}).defaultIvs,
  }));
  return pointCache.get(key);
}

const statText = v => (Math.ceil(v * 100) / 100).toFixed(2);   // 선은 올림 — 적힌 값 이상이면 반드시 넘는다

const bestNoteOf = (p, top) => p.top
  ? '1등 개체도 넘습니다'
  : `1등 개체는 못 넘습니다 · 넘는 최고 개체 <button type="button" class="bp-pick" data-ivs="${p.best.ivs.join('/')}">${p.best.ivs.join(' / ')}</button> ${p.best.rank}위, 1등의 ${(p.best.product / top.product * 100).toFixed(1)}%`;

/* 버티는 선 — 방어와 HP 가 같이 정해서 스탯 값 대신 내 개체가 몇 방 버티는지를 적는다 */
function surviveRow(p, mine, top) {
  const ok = Breakpoints.passes(p, mine);
  const share = Math.round(p.pass / p.total * 100);
  return `<li class="bp-row ${ok ? 'ok' : 'no'}">
    <img src="images/${encodeURIComponent(p.rival.img)}" alt="" width="30" height="30" loading="lazy" decoding="async">
    <div class="bp-main">
      <b>${esc(p.rival.ko)} ${esc(p.move.name)} <span class="bp-dmg">${p.from}방 → ${p.to}방</span></b>
      <span>${p.move.fast ? '노말어택' : '스페셜어택'} · 조합의 ${share}%가 넘음</span>
      <span>${bestNoteOf(p, top)}</span>
    </div>
    <em class="bp-flag">${ok ? '넘음' : '못 넘음'}<small>내 개체 ${p.hitsOf(mine)}방</small></em>
  </li>`;
}

function pointRow(p, mine, top, uncapped) {
  if (p.kind === 'hp') return surviveRow(p, mine, top);
  const isDef = p.kind === 'def';
  const word = isDef ? '방어' : '공격';
  const ok = Breakpoints.passes(p, mine);
  const share = Math.round(p.pass / p.total * 100);
  const ivNote = uncapped ? ` (${word} 개체값 ${p.ivMin} 이상)` : '';
  const bestNote = bestNoteOf(p, top);
  return `<li class="bp-row ${ok ? 'ok' : 'no'}">
    <img src="images/${encodeURIComponent(p.rival.img)}" alt="" width="30" height="30" loading="lazy" decoding="async">
    <div class="bp-main">
      <b>${esc(p.rival.ko)} ${esc(p.move.name)} <span class="bp-dmg">${p.from} → ${p.to}</span></b>
      <span>${word} <strong>${statText(p.stat)}</strong> 이상${ivNote} · 조합의 ${share}%가 넘음</span>
      <span>${bestNote}</span>
    </div>
    <em class="bp-flag">${ok ? '넘음' : '못 넘음'}<small>내 ${word} ${(isDef ? mine.def : mine.atk).toFixed(2)}</small></em>
  </li>`;
}

function pointList(title, sub, list, mine, top, uncapped) {
  if (!list.length) return `<div class="bp-group"><h4>${title}</h4><p class="iv-grade-note">${sub} 이 조건에서는 개체값으로 바뀌는 선이 없습니다.</p></div>`;
  const rows = list.map(p => pointRow(p, mine, top, uncapped));
  const rest = rows.slice(POINT_SHOW);
  return `<div class="bp-group">
    <h4>${title}</h4>
    <p class="iv-grade-note">${sub}</p>
    <ul class="bp-list">${rows.slice(0, POINT_SHOW).join('')}</ul>
    ${rest.length ? `<details class="more bp-more"><summary>나머지 ${rest.length}개 더 보기</summary><ul class="bp-list">${rest.join('')}</ul></details>` : ''}
  </div>`;
}

function pointsBlock(mine, all) {
  if (!window.Breakpoints || !window.MOVES) return '';
  const pts = pointsOf(all);
  const top = all[0];
  const count = list => `${list.filter(p => Breakpoints.passes(p, mine)).length}/${list.length}`;
  const mySub = pts.myMove
    ? `내 노말어택(${esc(pts.myMove.name)})이 1 더 들어가는 선입니다. 내 개체는 ${count(pts.atk)}개를 넘습니다.`
    : '추천 노말어택 정보가 없습니다.';
  return `<div class="panel inner bp">
    <h3>꼭 챙길 선</h3>
    <p class="answer-sub">노말어택 데미지가 1 바뀌거나, 상대 기술을 한 방 더 버티는 선입니다. 순위가 조금 낮아도 이 선을 넘는 개체가 실전에서 나을 때가 있습니다.
      개체값을 누르면 그 개체로 바꿔 봅니다.</p>
    ${pointList('덜 맞는 선 · 방어', `상대 노말어택이 1 덜 들어오는 선입니다. 내 개체는 ${count(pts.def)}개를 넘습니다.`, pts.def, mine, top, pts.uncapped)}
    ${pointList('더 버티는 선 · 방어와 HP', `가득 찬 HP에서 상대 기술을 한 방 더 버티는 선입니다(2방 → 3방은 3방째에 쓰러진다는 뜻). 내 개체는 ${count(pts.hp)}개를 넘습니다.`, pts.hp, mine, top, pts.uncapped)}
    ${pointList('더 때리는 선 · 공격', mySub, pts.atk, mine, top, pts.uncapped)}
    <p class="iv-grade-note">상대는 ${esc(FORMAT.ko)} 상위 ${POINT_RIVALS}종의 대표 개체(PvPoke 기본 개체값, 없으면 1등 개체)와 추천 기술 기준입니다. 버티는 선은 방어막·능력치 변화 없이 가득 찬 HP에서 그 기술만 맞는 경우입니다.
      상대 개체값이 다르면 선이 조금 움직입니다. 데미지 변화가 크고 순위 높은 상대의 선부터 보여 줍니다.</p>
  </div>`;
}

/* 상대를 골라 선 보기 — 상위 30종 밖의 상대도 검색해서 그 포켓몬 기준 선을 본다.
   상대 노말어택은 배우는 것 전부, 스페셜어택은 추천(없으면 전부) */
let vsMon = null;
const vsBox = document.getElementById('bp-vs');
const vsResult = document.getElementById('bp-vs-result');

function vsMoves(rival) {
  const row = (window.MOVESETS || {})[rival.id];
  const rec = FORMAT_SETS[rival.id];
  const fast = row ? row[0] : rival.fast.map(f => f.id);
  const charged = rec ? rec.slice(1) : row ? (row[3] && row[3].length ? row[3] : row[1]) : [];
  return { fast, charged };
}

function paintVs() {
  if (!vsBox) return;
  vsBox.hidden = !mon || !window.Breakpoints || !window.MOVES;
  if (vsBox.hidden) return;
  if (!vsMon) { vsResult.innerHTML = '<p class="placeholder">상대를 고르면 그 포켓몬 기준 선이 나옵니다.</p>'; return; }
  const all = ranked(mon);
  const mine = findBuild(mon, myIvs);
  const pts = Breakpoints.compute(mon, all, [vsMon], {
    movesets: FORMAT_SETS,
    defaultIvs: (FORMAT_DATA[FORMAT.key] || {}).defaultIvs,
    movesOf: vsMoves,
  });
  const rb = pts.rivals[0];
  const total = pts.def.length + pts.hp.length + pts.atk.length;
  const opened = [...vsResult.querySelectorAll('details')].map(d => d.open);
  vsResult.innerHTML = `
    <div class="bp-vs-head">
      <img src="images/${encodeURIComponent(vsMon.img)}" alt="" width="40" height="40">
      <div><strong>${nameHtml(vsMon)}</strong>
        <span>${rankText(vsMon)} · 대표 개체 ${rb.ivs.join('/')} · 공격 ${rb.atk.toFixed(1)} 방어 ${rb.def.toFixed(1)} HP ${rb.hp}</span></div>
      <button type="button" class="clear" id="bp-vs-clear" aria-label="상대 선택 해제">✕</button>
    </div>
    ${total ? '' : `<p class="iv-grade-note">${esc(mon.ko)}의 개체값으로는 ${esc(vsMon.ko)} 상대로 바뀌는 선이 없습니다.</p>`}
    ${pts.def.length ? pointList('덜 맞는 선 · 방어', '상대 노말어택이 1 덜 들어오는 선입니다.', pts.def, mine, all[0], pts.uncapped) : ''}
    ${pts.hp.length ? pointList('더 버티는 선 · 방어와 HP', '가득 찬 HP에서 상대 기술을 한 방 더 버티는 선입니다.', pts.hp, mine, all[0], pts.uncapped) : ''}
    ${pts.atk.length ? pointList('더 때리는 선 · 공격', `내 노말어택(${esc(pts.myMove.name)})이 1 더 들어가는 선입니다.`, pts.atk, mine, all[0], pts.uncapped) : ''}`;
  vsResult.querySelectorAll('details').forEach((d, i) => { if (opened[i]) d.open = true; });
}

if (vsBox) {
  setupSearch(vsBox.querySelector('.bp-vs-picker'), m => { vsMon = m; urlSet('vs', m && m.id); paintVs(); });
  vsResult.addEventListener('click', e => {
    if (e.target.closest('#bp-vs-clear')) { vsMon = null; urlSet('vs', null); paintVs(); return; }
    const btn = e.target.closest('.bp-pick');
    if (!btn) return;
    myIvs = btn.dataset.ivs.split('/').map(Number);
    paint();
  });
}

function card(title, b, best, note, cls) {
  const p = ((b.product / best.product) * 100).toFixed(1);
  return `<div class="iv-card ${cls}">
    <div class="iv-card-title">${title}</div>
    <div class="iv-card-ivs">${b.ivs.join(' / ')}</div>
    <div class="iv-card-main">${p}<small>%</small></div>
    <div class="iv-card-meta">Lv${b.level} · CP ${b.cp} · ${b.rank}위</div>
    <div class="iv-card-note">${note}</div>
  </div>`;
}

function row(name, b, pct) {
  return `<tr>
    <td>${name}</td><td>${b.ivs.join(' / ')}</td><td>Lv${b.level}</td><td>${b.cp}</td>
    <td>${b.atk.toFixed(1)}</td><td>${b.def.toFixed(1)}</td><td>${b.hp}</td>
    <td>${pct}%</td></tr>`;
}

function verdictBlock(mine, best, hundo) {
  const gap = (best.product / hundo.product - 1) * 100;
  const lvGap = (best.level - hundo.level).toFixed(1);
  return `<div class="panel inner">
    <h3>이 포켓몬은 이렇습니다</h3>
    <ul class="tips">
      <li><strong>1등 개체가 ${gap.toFixed(1)}% 더 버팁니다</strong>
        같은 ${Format.capText}인데 공격 개체값이 ${best.ivs[0]}이라 레벨을 ${lvGap > 0 ? `Lv${lvGap} 더` : '비슷하게'}
        올릴 수 있어서입니다</li>
      <li><strong>공격은 15·15·15가 더 높습니다</strong>
        ${hundo.atk.toFixed(1)} 대 ${best.atk.toFixed(1)} — 차징 우선권(CMP)만 보면 이쪽이 유리합니다</li>
      <li><strong>그래서 무조건 0/15/15가 정답은 아닙니다</strong>
        오래 버티는 쪽이 보통 유리하지만, CMP를 노린다면 공격이 높은 개체도 쓸 데가 있습니다</li>
    </ul>
  </div>`;
}

/* ------------------------------------------------------------------ */

setupSearch(document.querySelector('.cmp-picker'), m => { setMon(m); paint(); urlSet('p', m && m.id); });
document.querySelector('.cmp-picker .clear').addEventListener('click', () => { setMon(null); paint(); urlSet('p', null); });

document.querySelectorAll('.iv-input').forEach((inp, i) => {
  // 치는 중에는 하한 미만·빈칸이면 기다린다. 하한으로 올리는 건 칸을 벗어날 때(change)
  inp.addEventListener('input', () => {
    const n = parseInt(inp.value, 10);
    if (Number.isNaN(n) || n < floorSel) return;
    myIvs[i] = Math.min(15, n);
    paint();
  });
  inp.addEventListener('change', () => {
    const n = parseInt(inp.value, 10);
    myIvs[i] = Math.max(floorSel, Math.min(15, Number.isNaN(n) ? floorSel : n));
    inp.value = myIvs[i];
    paint();
  });
});

const rankInput = document.querySelector('.iv-rank-input');
function rankInputEl() { return rankInput; }
rankInput.addEventListener('input', () => {
  const n = ivRankInput(rankInput);
  if (n == null || !mon) return;
  myIvs = ivsOfRank(mon, n, floorSel);
  paint();
});
rankInput.addEventListener('change', () => { rankInput.value = mon ? ivRankOf(mon, myIvs, floorSel) || '' : ''; });

document.querySelectorAll('.iv-quick').forEach(btn => {
  btn.addEventListener('click', () => {
    myIvs = btn.dataset.ivs.split('/').map(Number);
    paint();
  });
});

/* CP 상한이 없는 포맷(마스터리그 계열)은 '공격을 낮춰 레벨을 올린다' 는 이야기가 성립하지 않는다 */
if (Format.isMaster) {
  const note = document.createElement('section');
  note.className = 'panel sn-alert';
  note.innerHTML = `<h2>${esc(FORMAT.ko)}는 CP 상한이 없습니다</h2>
    <p class="note">모든 포켓몬이 최대 레벨까지 올라가므로 개체값이 높을수록 강합니다. 15 · 15 · 15가 1등이고,
    아래의 '공격이 낮은 개체가 좋은 이유' 는 슈퍼·하이퍼리그 같은 CP 상한 리그 이야기입니다.</p>`;
  document.querySelector('main.wrap').prepend(note);
  document.querySelector('.top .meta span').textContent = 'CP 제한 없음';
}

// 지점 줄의 개체값을 누르면 그 개체로 바꾼다 (결과 칸은 매번 새로 그려서 바깥에서 받는다)
document.getElementById('iv-result').addEventListener('click', e => {
  const btn = e.target.closest('.bp-pick');
  if (!btn) return;
  myIvs = btn.dataset.ivs.split('/').map(Number);
  paint();
});

const floorEl = document.getElementById('iv-floor');
floorEl.innerHTML = FLOOR_OPTIONS.map(([v, t]) => `<option value="${v}">${t} · ${v}~15</option>`).join('');
floorEl.addEventListener('change', () => { floorSel = parseInt(floorEl.value, 10) || 0; paint(); });

vsMon = monFromUrl('vs');
setMon(monFromUrl('p') || byRank(1));
paint();
