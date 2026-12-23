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
  const box = document.getElementById('iv-out');
  const chosen = document.querySelector('.cmp-picker .chosen');

  if (!mon) {
    paintVs(null);
    document.getElementById('iv-pane').innerHTML = '';
    document.getElementById('iv-me').hidden = true;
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

  const numbers = `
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
  const pts = window.Breakpoints && window.MOVES ? pointsOf(all) : null;
  if (!pts && tab !== 'sum') tab = 'sum';
  // 지점 탭은 상대 범위를 따른다 — 기본은 상위 30종, 상대를 고르면 그 한 마리
  const scope = pts && vsMon ? vsPoints(all) : pts;
  const note = !pts ? '' : vsMon
    ? `<p class="iv-grade-note">${esc(vsMon.ko)}의 대표 개체 기준입니다. 노말어택은 배우는 것 전부, 스페셜어택은 추천 기술을 봅니다. 상대 개체값이 다르면 수치가 조금 움직입니다.</p>`
    : pointNote();
  const list = kind => pointList(TERMS[kind].title, TERMS[kind].sub(scope), scope[kind], mine, best, scope.uncapped) + GLOSSARY + note;
  const pane = {
    sum: () => verdictTwo(mine, best, all) + statBars(mine, best, hundo) + numbers,
    atk: () => list('atk'),
    def: () => list('def'),
    hp: () => list('hp'),
    cmp: () => compareBlock(pts, mine, all),
  }[tab]();

  box.innerHTML = `
    ${gradeBlock(mine, best, all)}
    ${pts ? summaryBlock(pts, mine) : ''}
    ${pts ? tabBar(scope, mine) : ''}`;
  // 내 개체 줄은 결과 칸 전체(탭 내용 포함)를 따라오도록 칸의 직계 자식으로 둔다
  const meEl = document.getElementById('iv-me');
  meEl.hidden = false;
  meEl.innerHTML = meBar(mine, all);
  paintVs(scope);
  const paneEl = document.getElementById('iv-pane');
  const opened = [...paneEl.querySelectorAll('details')].map(d => d.open);
  const sameTab = paneEl.dataset.tab === tab;
  paneEl.dataset.tab = tab;
  paneEl.innerHTML = pane;
  if (sameTab) paneEl.querySelectorAll('details').forEach((d, i) => { if (opened[i]) d.open = true; });
  // 고른 탭이 가로로 밀려 안 보이면 보이는 자리로 (페이지는 움직이지 않게 탭 줄만 민다)
  const bar = box.querySelector('.iv-tabs'), on = bar && bar.querySelector('[aria-selected="true"]');
  if (on) bar.scrollLeft = Math.max(0, on.offsetLeft - bar.offsetLeft - 40);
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


  return `
    <div class="iv-grade">
      <span class="iv-g ${g.cls}">${g.g}</span>
      <div>
        <div class="iv-g-title">상위 ${topPct.toFixed(1)}% · ${g.text}</div>
        <div class="iv-g-sub">${esc(mon.ko)} ${mine.ivs.join('/')} · ${countText(total)}조합 중 ${mine.rank}위</div>
        <div class="iv-pct"><i style="width:${(100 - topPct).toFixed(1)}%"></i></div>
      </div>
    </div>
`;
}

/* 오래 버티기·차징 우선권 판정 — 요약 탭 */
function verdictTwo(mine, best, all) {
  const total = all.length;
  const hold = mine.product / best.product * 100;
  const holdLabel = hold >= 99 ? ['매우 좋음', 'good'] : hold >= 97 ? ['좋음', 'good'] : hold >= 94 ? ['보통', 'acc'] : ['약함', 'bad'];
  const beaten = all.filter(b => b.atk < mine.atk).length / total * 100;
  const cmpLabel = beaten >= 70 ? ['강함', 'good'] : beaten >= 30 ? ['보통', 'acc'] : ['약함', 'bad'];
  return `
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
   지점(브레이크포인트·벌크포인트·확정타수) — 노말어택 데미지가 1 바뀌는 개체값 지점 (계산은 breakpoints.js)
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

/* 스크롤해도 따라오는 내 개체 줄 — 어떤 포켓몬·개체값을 보고 있는지 늘 보인다 */
function meBar(mine, all) {
  return `
    <img src="images/${encodeURIComponent(mon.img)}" alt="" width="34" height="34">
    <div class="iv-me-name"><b>${esc(mon.ko)}</b><span>${countText(all.length)}조합 중 ${mine.rank}위 · Lv${mine.level} · CP ${mine.cp}</span></div>
    <div class="iv-me-ivs" aria-label="내 개체값 공격 ${mine.ivs[0]} 방어 ${mine.ivs[1]} HP ${mine.ivs[2]}">
      <span><small>공</small>${mine.ivs[0]}</span><span><small>방</small>${mine.ivs[1]}</span><span><small>HP</small>${mine.ivs[2]}</span>
    </div>
    <button type="button" class="chip" data-edit="1">바꾸기</button>`;
}

const bestNoteOf = (p, top) => p.top
  ? '1등 개체도 달성'
  : `1등 개체는 미달 · 달성하는 최고 <button type="button" class="bp-pick" data-ivs="${p.best.ivs.join('/')}">${p.best.ivs.join(' / ')}</button> ${p.best.rank}위, 1등의 ${(p.best.product / top.product * 100).toFixed(1)}%`;

/* 버티는 선 — 방어와 HP 가 같이 정해서 스탯 값 대신 내 개체가 몇 방 버티는지를 적는다 */
function surviveRow(p, mine, top) {
  const ok = Breakpoints.passes(p, mine);
  const share = Math.round(p.pass / p.total * 100);
  return `<li class="bp-row ${ok ? 'ok' : 'no'}">
    <img src="images/${encodeURIComponent(p.rival.img)}" alt="" width="30" height="30" loading="lazy" decoding="async">
    <div class="bp-main">
      <b>${esc(p.rival.ko)} ${esc(p.move.name)} <span class="bp-dmg">확정 ${p.from}타 → ${p.to}타</span></b>
      <span>${p.move.fast ? '노말어택' : '스페셜어택'} · 내 개체는 <strong>확정 ${p.hitsOf(mine)}타</strong></span>
      <span>조합 ${share}%가 달성 · ${bestNoteOf(p, top)}</span>
    </div>
    <em class="bp-flag">${ok ? '달성' : '미달'}</em>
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
  const my = isDef ? mine.def : mine.atk;
  const gap = Math.abs(my - p.stat);
  const gapText = gap < 0.005 ? '딱 맞음' : `${gap.toFixed(2)} ${ok ? '여유' : '부족'}`;
  return `<li class="bp-row ${ok ? 'ok' : 'no'}">
    <img src="images/${encodeURIComponent(p.rival.img)}" alt="" width="30" height="30" loading="lazy" decoding="async">
    <div class="bp-main">
      <b>${esc(p.rival.ko)} ${esc(p.move.name)} <span class="bp-dmg"><small>${isDef ? '받는 딜' : '주는 딜'}</small> ${p.from} → ${p.to}</span></b>
      <span>${word} <strong>${statText(p.stat)}</strong> 이상${ivNote} · 내 ${word} ${my.toFixed(2)}</span>
      <span>조합 ${share}%가 달성 · ${bestNote}</span>
    </div>
    <em class="bp-flag">${ok ? '달성' : '미달'}<small>${gapText}</small></em>
  </li>`;
}

function pointList(title, sub, list, mine, top, uncapped) {
  if (!list.length) return `<div class="bp-group"><h4>${title}</h4><p class="iv-grade-note">${sub} 이 상대 범위에서는 개체값으로 갈리는 지점이 없습니다.</p></div>`;
  const rows = list.map(p => pointRow(p, mine, top, uncapped));
  const rest = rows.slice(POINT_SHOW);
  return `<div class="bp-group">
    <h4>${title}</h4>
    <p class="iv-grade-note">${sub}</p>
    <ul class="bp-list">${rows.slice(0, POINT_SHOW).join('')}</ul>
    ${rest.length ? `<details class="more bp-more"><summary>나머지 ${rest.length}개 더 보기</summary><ul class="bp-list">${rest.join('')}</ul></details>` : ''}
  </div>`;
}

/* 결과 칸은 탭으로 나눈다 — 한 번에 하나만 보여서 폰에서 길어지지 않는다 */
let tab = 'sum';
/* 용어는 대전 커뮤니티에서 쓰는 말 그대로 — 브레이크포인트(공격)·벌크포인트(방어)·확정타수(몇 방에 쓰러지나) */
const TERMS = {
  atk: { name: '브레이크포인트', plain: '내 평타 딜 +1', title: '브레이크포인트 · 내 평타',
    sub: pts => pts.myMove ? `내 노말어택(${esc(pts.myMove.name)}) 데미지가 1 오르는 공격 수치입니다.` : '추천 노말어택 정보가 없습니다.' },
  def: { name: '벌크포인트', plain: '받는 평타 딜 −1', title: '벌크포인트 · 상대 평타', sub: () => '상대 노말어택 데미지가 1 줄어드는 방어 수치입니다.' },
  hp: { name: '확정타수', plain: '한 방 더 버티기', title: '확정타수 · 상대 차징기와 평타', sub: () => '가득 찬 HP에서 상대 기술 몇 방에 쓰러지는지입니다. 확정 2타 → 3타면 한 방 더 버팁니다.' },
};
const KINDS = ['atk', 'def', 'hp'];
/* 용어 풀이 — 지점 탭마다 접어서 붙인다. 처음 보는 사람도 숫자를 읽을 수 있게 */
const GLOSSARY = `<details class="more bp-gloss">
  <summary>용어가 헷갈리면</summary>
  <dl>
    <dt>브레이크포인트</dt><dd>내 공격이 이 수치 이상이면 <b>내 평타가 1 더</b> 들어갑니다. 평타는 한 방이 3~8이라 1 차이가 큽니다.</dd>
    <dt>벌크포인트</dt><dd>내 방어가 이 수치 이상이면 <b>상대 평타를 1 덜</b> 맞습니다.</dd>
    <dt>확정타수</dt><dd>가득 찬 HP에서 그 기술 몇 방에 쓰러지는지입니다. 확정 2타 → 3타는 <b>한 방 더 버틴다</b>는 뜻이고, 방어와 HP가 함께 정합니다.</dd>
    <dt>달성 · 미달</dt><dd>지금 넣은 개체값이 그 지점에 닿았는지입니다. 오른쪽 숫자는 얼마나 남거나 모자라는지입니다.</dd>
    <dt>조합 N%가 달성</dt><dd>이 포켓몬의 개체값 조합 중 그 지점에 닿는 비율입니다. 낮을수록 고르기 까다로운 지점입니다.</dd>
  </dl>
</details>`;
const TABS = [['sum', '요약'], ['atk', TERMS.atk.name], ['def', TERMS.def.name], ['hp', TERMS.hp.name], ['cmp', '개체 비교']];
const passCount = (list, b) => list.filter(p => Breakpoints.passes(p, b)).length;

function tabBar(pts, mine) {
  const n = { def: pts.def, hp: pts.hp, atk: pts.atk };
  return `<div class="iv-tabs" role="tablist" aria-label="결과 나눠 보기">${TABS.map(([key, name]) =>
    `<button type="button" class="chip" role="tab" data-tab="${key}" aria-selected="${tab === key}" aria-pressed="${tab === key}">${name}${
      n[key] ? `<span class="turns">${passCount(n[key], mine)}/${n[key].length}</span>` : ''}</button>`).join('')}</div>`;
}

const pointTitle = p => `${esc(p.rival.ko)} ${esc(p.move.name)} ${p.kind === 'hp' ? `확정 ${p.from}타 → ${p.to}타` : `${p.from} → ${p.to}`}`;
const pointNeed = p => p.kind === 'hp' ? '방어·HP' : `${p.kind === 'def' ? '방어' : '공격'} ${statText(p.stat)} 이상`;

/* 맨 위 종합 — 선을 몇 개 넘는지와, 못 넘는 것 중 가장 중요한 선 */
function summaryBlock(pts, mine) {
  const groups = KINDS.map(k => [k, TERMS[k].name, pts[k]]);
  const missed = pts.def.concat(pts.hp, pts.atk).filter(p => !Breakpoints.passes(p, mine)).sort((a, b) => b.score - a.score);
  const cells = groups.map(([key, name, list]) => {
    const n = passCount(list, mine);
    const cls = !list.length ? '' : n === list.length ? 'good' : n >= list.length / 2 ? 'acc' : 'bad';
    return `<button type="button" class="iv-verdict bp-sum" data-tab="${key}"><span class="k">${name}</span>
      <b class="${cls}">${list.length ? `${n} / ${list.length}` : '없음'}</b><span>${TERMS[key].plain}</span></button>`;
  }).join('');
  const miss = missed.length
    ? `<ul class="bp-miss">${missed.slice(0, 2).map(p => `<li><button type="button" data-tab="${p.kind}">미달 · <b>${pointTitle(p)}</b> <span>${pointNeed(p)}</span></button></li>`).join('')}</ul>
       ${missed.length > 2 ? `<p class="iv-grade-note">미달 지점이 ${missed.length - 2}개 더 있습니다. 상위 ${POINT_RIVALS}종 기준입니다.</p>` : ''}`
    : '<p class="iv-grade-note">상위 30종 기준 지점을 모두 달성했습니다.</p>';
  return `<div class="bp-three">${cells}</div>${miss}`;
}

const pointNote = () => `<p class="iv-grade-note">상대는 ${esc(FORMAT.ko)} 상위 ${POINT_RIVALS}종의 대표 개체(PvPoke 기본 개체값, 없으면 1등 개체)와 추천 기술 기준입니다.
  확정타수는 방어막·능력치 변화 없이 가득 찬 HP에서 그 기술만 맞는 경우입니다. 상대 개체값이 다르면 수치가 조금 움직입니다.
  데미지 변화가 크고 순위 높은 상대부터 보여 주고, 개체값을 누르면 그 개체로 바꿔 봅니다.</p>`;

/* 개체 비교 — 내 개체와 후보 개체를 나란히 두고, 한쪽만 넘는 선을 보여 준다 */
let candIvs = null;
function compareBlock(pts, mine, all) {
  const top = all[0];
  let cand = candIvs && candIvs.every(v => v >= floorSel) ? findBuild(mon, candIvs) : null;
  if (!cand) cand = mine === top ? findBuild(mon, [15, 15, 15]) || top : top;
  const lines = pts.def.concat(pts.hp, pts.atk).sort((a, b) => b.score - a.score);
  const onlyMe = lines.filter(p => Breakpoints.passes(p, mine) && !Breakpoints.passes(p, cand));
  const onlyCand = lines.filter(p => !Breakpoints.passes(p, mine) && Breakpoints.passes(p, cand));
  const both = lines.filter(p => Breakpoints.passes(p, mine) && Breakpoints.passes(p, cand)).length;
  const pct = b => (b.product / top.product * 100).toFixed(1) + '%';
  const better = (a, b) => a > b ? ' class="win"' : '';
  const statRow = (name, get, fmt) => `<tr><th>${name}</th><td${better(get(mine), get(cand))}>${fmt(get(mine))}</td><td${better(get(cand), get(mine))}>${fmt(get(cand))}</td></tr>`;
  const kindName = { def: TERMS.def.name, hp: TERMS.hp.name, atk: TERMS.atk.name };
  const list = (title, items) => `<div class="bp-group"><h4>${title} <small>${items.length}개</small></h4>${items.length
    ? `<ul class="cmp-lines">${items.map(p => `<li><span class="tag">${kindName[p.kind]}</span><b>${pointTitle(p)}</b> <span>${pointNeed(p)}</span></li>`).join('')}</ul>`
    : '<p class="iv-grade-note">없습니다.</p>'}</div>`;
  return `
    <div class="cmp-cand">
      <span class="k">후보 개체</span>
      <label>공격 <input type="number" class="cand-input" min="${floorSel}" max="15" value="${cand.ivs[0]}" aria-label="후보 공격 개체값"></label>
      <label>방어 <input type="number" class="cand-input" min="${floorSel}" max="15" value="${cand.ivs[1]}" aria-label="후보 방어 개체값"></label>
      <label>HP <input type="number" class="cand-input" min="${floorSel}" max="15" value="${cand.ivs[2]}" aria-label="후보 HP 개체값"></label>
      <button type="button" class="chip" data-cand="${top.ivs.join('/')}">1등</button>
      <button type="button" class="chip" data-cand="15/15/15">15 · 15 · 15</button>
      <button type="button" class="chip" data-swap="1">내 개체와 바꾸기</button>
    </div>
    <table class="cmp-table cmp-two">
      <thead><tr><th></th><th>내 개체 ${mine.ivs.join('/')}</th><th>후보 ${cand.ivs.join('/')}</th></tr></thead>
      <tbody>
        <tr><th>순위</th><td${better(-mine.rank, -cand.rank)}>${mine.rank}위</td><td${better(-cand.rank, -mine.rank)}>${cand.rank}위</td></tr>
        ${statRow('버티는 정도', b => b.product, v => (v / top.product * 100).toFixed(1) + '%')}
        ${statRow('공격', b => b.atk, v => v.toFixed(2))}
        ${statRow('방어', b => b.def, v => v.toFixed(2))}
        ${statRow('HP', b => b.hp, v => String(v))}
        <tr><th>레벨 · CP</th><td>Lv${mine.level} · ${mine.cp}</td><td>Lv${cand.level} · ${cand.cp}</td></tr>
        ${statRow('달성 지점', b => passCount(lines, b), v => `${v} / ${lines.length}`)}
      </tbody>
    </table>
    ${list('내 개체만 달성', onlyMe)}
    ${list('후보만 달성', onlyCand)}
    <p class="iv-grade-note">둘 다 달성 ${both}개, 둘 다 미달 ${lines.length - both - onlyMe.length - onlyCand.length}개는 뺐습니다. 상위 ${POINT_RIVALS}종 기준입니다.</p>`;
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

function vsPoints(all) {
  return Breakpoints.compute(mon, all, [vsMon], {
    movesets: FORMAT_SETS,
    defaultIvs: (FORMAT_DATA[FORMAT.key] || {}).defaultIvs,
    movesOf: vsMoves,
  });
}

/* 상대 범위 칸 — 지점 탭(브레이크포인트·벌크포인트·확정타수) 위에 붙는다. 비우면 상위 30종 */
function paintVs(scope) {
  if (!vsBox) return;
  vsBox.hidden = !mon || !scope || !KINDS.includes(tab);
  if (vsBox.hidden) return;
  if (!vsMon) { vsResult.innerHTML = ''; return; }
  const rb = scope.rivals[0];
  vsResult.innerHTML = `
    <div class="bp-vs-head">
      <img src="images/${encodeURIComponent(vsMon.img)}" alt="" width="40" height="40">
      <div><strong>${nameHtml(vsMon)}</strong>
        <span>${rankText(vsMon)} · 대표 개체 ${rb.ivs.join('/')} · 공격 ${rb.atk.toFixed(1)} 방어 ${rb.def.toFixed(1)} HP ${rb.hp}</span></div>
      <button type="button" class="chip" id="bp-vs-clear">상위 ${POINT_RIVALS}종으로</button>
    </div>`;
}

if (vsBox) {
  setupSearch(vsBox.querySelector('.bp-vs-picker'), m => { vsMon = m; urlSet('vs', m && m.id); paint(); });
  vsResult.addEventListener('click', e => {
    if (e.target.closest('#bp-vs-clear')) { vsMon = null; urlSet('vs', null); paint(); }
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
const resultEl = document.getElementById('iv-result');
resultEl.addEventListener('click', e => {
  if (e.target.closest('[data-edit]')) {   // 개체값 칸으로 올라가 바로 고친다
    const first = document.querySelector('.iv-input');
    document.querySelector('.cmp-picker').scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (first) first.focus({ preventScroll: true });
    return;
  }
  const go = e.target.closest('[data-tab]');
  if (go) { tab = go.dataset.tab; urlSet('tab', tab === 'sum' ? null : tab); paint(); return; }
  const cand = e.target.closest('[data-cand]');
  if (cand) { candIvs = cand.dataset.cand.split('/').map(Number); paint(); return; }
  if (e.target.closest('[data-swap]')) {
    const mineNow = myIvs.slice();
    myIvs = [...resultEl.querySelectorAll('.cand-input')].map(inp => parseInt(inp.value, 10) || 0);
    candIvs = mineNow;
    paint();
    return;
  }
  const btn = e.target.closest('.bp-pick');
  if (!btn) return;
  myIvs = btn.dataset.ivs.split('/').map(Number);
  paint();
});
// 후보 개체값은 칸을 벗어날 때 반영한다 (치는 중에 다시 그리면 칸이 새로 만들어져 입력이 끊긴다)
resultEl.addEventListener('change', e => {
  if (!e.target.classList.contains('cand-input')) return;
  candIvs = [...resultEl.querySelectorAll('.cand-input')].map(inp => Math.max(floorSel, Math.min(15, parseInt(inp.value, 10) || 0)));
  paint();
});

const floorEl = document.getElementById('iv-floor');
floorEl.innerHTML = FLOOR_OPTIONS.map(([v, t]) => `<option value="${v}">${t} · ${v}~15</option>`).join('');
floorEl.addEventListener('change', () => { floorSel = parseInt(floorEl.value, 10) || 0; paint(); });

vsMon = monFromUrl('vs');
tab = TABS.some(t => t[0] === urlGet('tab')) ? urlGet('tab') : vsMon ? 'def' : 'sum';
/* 폰은 위에 붙는 상단 바가 있어서, 내 개체 줄이 그 아래에 붙도록 높이를 잰다 */
function syncMeTop() {
  const bar = document.querySelector('.sidebar');
  const phone = matchMedia('(max-width: 860px)').matches;
  document.documentElement.style.setProperty('--me-top', (phone && bar ? bar.offsetHeight : 0) + 'px');
}
syncMeTop();
addEventListener('resize', syncMeTop);
// 상단 바는 리그 선택·열린 리그 표시가 나중에 채워져 높이가 바뀐다
if (window.ResizeObserver && document.querySelector('.sidebar')) new ResizeObserver(syncMeTop).observe(document.querySelector('.sidebar'));

setMon(monFromUrl('p') || byRank(1));
paint();
