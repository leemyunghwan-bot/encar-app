window.__encarPage = true;
(() => {
  if (window.__encarFilter) return;
  window.__encarFilter = true;

  const PAGE = !!window.__encarPage; // 휴대폰용 웹페이지로 열렸을 때
  const MOBILE = /iPhone|iPad|Android/i.test(navigator.userAgent);
  const narrow = matchMedia('(max-width: 800px)');
  const API = 'https://api.encar.com';
  const KEY = 'encarFilterConditions';
  const CACHE_KEY = 'encarFilterCache4';
  const DAY = 86400000;
  const KEEP = 7 * DAY;
  const GAP = 330; // 요청 간격(ms). 더 줄이면 엔카가 일시적으로 차단한다.
  const REST = 300; // 차단 시 쉬는 시간(초)
  const DEFAULTS = {
    sonata: true, edge: true, k5: true, edgeMax: 2500, gas: true, hev: true, lpg: false,
    priceMin: 500, priceMax: 2000, kmMax: 80000, yearMin: '', yearMax: '',
    fCat: true, fSen: true, lNew: true, lOld: true, sort: 'myC:1',
    d0: true, d1: true, d2: true, dn: true,
    noRent: true, noSimple: false, myMax: '', myCostMax: '', exMax: '', panMax: '',
    ventD: false, ventP: false, ownMax: 3, othMax: 2, gapMax: '', limit: ''
  };
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = v => (v === '' || v == null ? null : Number(v));

  let cache = load(CACHE_KEY, {});
  for (const id in cache) if (Date.now() - cache[id].at > KEEP) delete cache[id];
  // 변동 기록과 관심 차량. 확장 프로그램 저장소를 쓰고, 없으면 페이지 저장소를 쓴다.
  const WATCH_KEY = 'encarFilterWatch';
  const RECENT = 7 * DAY;
  const ext = globalThis.chrome?.storage?.local;
  let watch = { cars: {}, sigs: {}, full: {}, last: null, cond: null };
  const getItem = async k => (ext ? (await ext.get(k))[k] : load(k, null)) || null;
  const setItem = (k, v) => (ext ? ext.set({ [k]: v }) : Promise.resolve(save(k, v)));
  const loadWatch = async () => {
    const w = await getItem(WATCH_KEY);
    if (w) watch = { ...watch, ...w };
  };
  const saveWatch = () => {
    if (!ext) return save(WATCH_KEY, watch);
    ext.set({ [WATCH_KEY]: watch }).catch(() => status('변동 기록을 저장하지 못했습니다. 페이지를 새로고침하세요.'));
  };

  let running = false, stop = false, results = [], tab = 'sonata', lastRender = 0, sortKey = 'myC', sortDir = 1;

  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  const chk = (id, label) => `<label><input type="checkbox" id="${id}">${label}</label>`;
  const inp = (id, label) => `<label>${label}<input type="number" id="${id}" min="0"></label>`;
  root.innerHTML = `
<style>
*{box-sizing:border-box;font-family:'Malgun Gothic',sans-serif;font-size:13px;color:#18181b}
#open{position:fixed;right:20px;bottom:20px;z-index:2147483647;background:#d71e2b;color:#fff;border:0;border-radius:24px;padding:12px 20px;font-weight:700;cursor:pointer}
#panel{display:none;position:fixed;inset:0;z-index:2147483647;background:#f4f4f5;overflow:auto;padding:16px}
fieldset{background:#fff;border:1px solid #ddd;border-radius:8px;margin:0 8px 8px 0;display:inline-block;vertical-align:top}
legend{font-weight:700}
fieldset label{display:block;margin:4px 0}
input[type=number]{width:90px;margin-left:6px}
input[type=checkbox]{margin-right:4px}
button{padding:7px 14px;margin-right:6px;cursor:pointer}
#status{margin:8px 0;font-weight:700}
table{border-collapse:collapse;background:#fff;width:100%}
th,td{border:1px solid #ddd;padding:4px 8px;text-align:right;white-space:nowrap}
th{cursor:pointer;background:#eee;position:sticky;top:-16px}
td.l{text-align:left}
td.parts{white-space:normal;min-width:180px}
#sortbar{background:#fff;border:1px solid #ddd;padding:8px}
select{font-size:13px;padding:4px}
#tabs{margin:10px 0 0}
#tabs button{border:1px solid #ddd;border-bottom:0;border-radius:8px 8px 0 0;background:#e4e4e7;font-size:15px;margin-right:4px;padding:9px 20px}
#tabs button.on{background:#d71e2b;color:#fff;font-weight:700}
img{width:120px;height:90px;object-fit:cover;display:block}
.star{background:none;border:0;font-size:22px;padding:0 4px;margin:0;color:#a1a1aa}
.star.on{color:#d97706}
.ev{display:inline-block;border-radius:6px;padding:2px 6px;font-weight:700;margin:1px 0}
.ev.new{background:#dbeafe}.ev.in{background:#ede9fe}.ev.down{background:#dcfce7}.ev.up{background:#fee2e2}.ev.gone{background:#d4d4d8}.ev.re{background:#fef3c7}
tr.gone td{background:#f4f4f5;opacity:.65}
.memo{width:150px;padding:4px}
#last{color:#52525b;margin-bottom:4px}
#cond>summary{font-weight:700;padding:8px 0;cursor:pointer}
#sync{color:#52525b;margin:4px 0}
#setup{background:#fff;border:1px solid #ddd;border-radius:8px;padding:12px;margin:8px 0}
#setup summary{font-weight:700;cursor:pointer}
#setup label{display:block;margin:6px 0}
#setup input{display:block;width:100%;max-width:420px;padding:8px;margin-top:4px}
.card{background:#fff;border:1px solid #ddd;border-radius:12px;padding:12px;margin:10px 0}
.card.gone{opacity:.6}
.top{display:flex;gap:12px}
.top img{width:136px;height:102px;border-radius:8px;flex:none}
.top>div{min-width:0;flex:1}
.nm{font-weight:700;font-size:15px;color:inherit;text-decoration:none;overflow-wrap:anywhere}
.pr{font-size:20px;font-weight:700;margin:2px 0}
.mt{font-size:13px;color:#3f3f46;line-height:1.6}
.top+div{margin:8px 0 4px}
.card .star{float:right;font-size:28px;min-width:44px;min-height:44px}
.card .memo{width:100%;padding:10px;margin-top:8px;border:1px solid #ddd;border-radius:8px}
.web{display:inline-block;padding:6px 0;font-size:13px}
@media(max-width:800px){
#panel{padding:12px}
fieldset{display:block;margin:0 0 8px}
fieldset label{display:flex;align-items:center;min-height:40px;font-size:15px}
input[type=number]{margin-left:auto;width:110px;padding:8px}
input,select{font-size:16px}
input[type=checkbox]{width:22px;height:22px;margin-right:10px}
#btns{display:flex;flex-wrap:wrap;gap:6px}
#csv{display:none}
#btns button{margin:0;min-height:44px;font-size:15px}
#run{background:#d71e2b;color:#fff;border:0;border-radius:8px;flex:1;font-weight:700}
#tabs{display:flex;overflow-x:auto}
#tabs button{flex:none;padding:10px 12px;font-size:14px}
}
#empty{background:#fff;border:1px solid #ddd;border-top:0;padding:24px;text-align:center}
</style>
<button id="open">조건 검색</button>
<div id="panel">
  <details id="cond" open><summary>검색 조건</summary>
  <fieldset><legend>차종</legend>${chk('sonata', '쏘나타 DN8')}${chk('edge', '쏘나타 디 엣지')}${chk('k5', 'K5 3세대')}</fieldset>
  <fieldset><legend>연료</legend>${chk('gas', '가솔린')}${chk('hev', '하이브리드')}${chk('lpg', 'LPG')}</fieldset>
  <fieldset><legend>가격·주행·연식</legend>${inp('priceMin', '최소 가격(만원)')}${inp('priceMax', '최대 가격(만원)')}${inp('edgeMax', '디 엣지 최대 가격')}${inp('kmMax', '최대 주행(km)')}${inp('yearMin', '최초등록 연도(부터)')}${inp('yearMax', '최초등록 연도(까지)')}</fieldset>
  <fieldset><legend>DN8 얼굴</legend>${chk('fCat', '메기 (초기형)')}${chk('fSen', '센슈어스')}</fieldset>
  <fieldset><legend>K5 로고</legend>${chk('lNew', '신형 (2022년형부터)')}${chk('lOld', '구형 동그라미')}</fieldset>
  <fieldset><legend>엔카진단</legend>${chk('d0', '진단')}${chk('d1', '진단+')}${chk('d2', '진단++')}${chk('dn', '진단 없음')}</fieldset>
  <fieldset><legend>통풍시트</legend>${chk('ventD', '운전석 있음')}${chk('ventP', '동승석 있음')}<div>선택 안 하면 상관없음</div></fieldset>
  <fieldset><legend>이력 (골격 무사고는 항상 적용)</legend>${chk('noRent', '렌트·영업·관용 제외')}${chk('noSimple', '단순수리도 제외')}${inp('exMax', '교환 최대(개)')}${inp('panMax', '판금 최대(개)')}${inp('ownMax', '소유주 변경 최대')}${inp('othMax', '타차 가해 최대')}${inp('myMax', '내차 사고 최대')}${inp('myCostMax', '내차 보험금 최대(만원)')}${inp('gapMax', '보험 미가입 최대(개월)')}</fieldset>
  <fieldset><legend>시험</legend>${inp('limit', '차종별 최대 확인 대수')}<div>비우면 전부 확인</div></fieldset>
  </details>
  <div id="btns"><button id="run">검색</button><button id="stop">중지</button><button id="reset">기본값</button><button id="csv">CSV 저장</button><button id="syncnow">동기화</button><button id="close">닫기</button></div>
  <div id="sync"></div>
  <details id="setup" open hidden><summary>동기화 설정</summary>
    <label>기록용 저장소<input id="repo" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <label>접근 키<input id="token" type="password" autocomplete="off"></label>
    <button id="connect">연결</button><button id="disconnect">연결 해제</button>
    <div>접근 키는 이 기기에만 저장됩니다.</div></details>
  <div id="last"></div>
  <div id="status">빈 칸은 제한 없음입니다.</div>
  <div id="tabs"><button data-t="sonata"></button><button data-t="edge"></button><button data-t="k5"></button><button data-t="chg"></button><button data-t="star"></button></div>
  <div id="sortbar">정렬 <select id="sort">
    <option value="fys:-1">연식 최신순</option><option value="fys:1">연식 오래된순</option>
    <option value="ym:-1">최초등록 최신순</option><option value="ym:1">최초등록 오래된순</option>
    <option value="price:1">가격 낮은순</option><option value="price:-1">가격 높은순</option><option value="pct:1">출고가 대비 낮은순</option>
    <option value="km:1">주행거리 짧은순</option><option value="myC:1">내차 보험금 적은순</option>
  </select></div>
  <div id="list"><table><thead><tr></tr></thead><tbody></tbody></table><div id="cards"></div></div>
  <div id="empty"></div>
</div>`;
  const $ = s => root.querySelector(s);
  const status = t => { $('#status').textContent = t; };

  const fill = c => { for (const k in DEFAULTS) { const el = $('#' + k); if (el.type === 'checkbox') el.checked = c[k]; else el.value = c[k]; } };
  // 열 제목으로 정렬하면 선택창에 없는 값이라 비어 있을 수 있다.
  const read = () => Object.fromEntries(Object.keys(DEFAULTS).map(k => { const el = $('#' + k); return [k, el.type === 'checkbox' ? el.checked : el.value]; }));
  fill({ ...DEFAULTS, ...load(KEY, {}) });

  const COLS = [['star', '관심'], ['photo', '사진'], ['chg', '변동'], ['name', '차종·트림'], ['memo', '메모'], ['price', '가격(만원)'], ['np', '출고가(만원)'], ['pct', '출고가 대비'], ['days', '판매(일)'], ['fys', '연식'], ['ym', '최초등록'], ['face', '얼굴·로고'], ['km', '주행(km)'], ['diag', '진단'], ['vent', '통풍시트'], ['myC', '내차 보험금(만원)'], ['my', '내차 사고'], ['oth', '타차 가해'], ['own', '소유주'], ['simple', '단순수리'], ['ex', '교환(개)'], ['pan', '판금(개)'], ['parts', '수리 부위'], ['gap', '미가입(월)']];
  const VENT = ['없음', '동승석', '운전석', '운전석+동승석'];
  const DIAG = ['진단', '진단+', '진단++'];

  const GROUPS = ['sonata', 'edge', 'k5'];
  const TABS = { sonata: '쏘나타 DN8', edge: '디 엣지', k5: 'K5 3세대', chg: '변동 (최근 7일)', star: '관심 차량' };
  const EV = { new: '신규', in: '새로 통과', down: '인하', up: '인상', gone: '사라짐', re: '재등록' };
  const lastEv = rec => rec.ev[rec.ev.length - 1];
  const recent = rec => rec.ev.length > 0 && Date.now() - lastEv(rec).at < RECENT;
  const day = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const evText = e => `${EV[e.t]}${e.from != null && e.from !== e.to ? ` ${e.from.toLocaleString()}→${e.to.toLocaleString()}` : ''} (${day(e.at)})`;

  // 2.2.0까지는 처음 통과한 차를 모두 '신규'로 적었다. 예전부터 올라와 있던 차는 '새로 통과'로 고쳐 보여 준다.
  const fixEv = (e, row) => (e.t === 'new' && !e.v && (row.reReg || (row.reg && e.at - row.reg > 7 * DAY)) ? { ...e, t: 'in' } : e);

  // 출고가 = 트림 기본 가격 + 이 차에 들어간 선택 옵션 가격. 가격을 모르면 Infinity로 두어 정렬에서 맨 뒤로 보낸다.
  const priceNew = row => (row.op ? row.op + (row.opt || 0) : Infinity);
  const pctText = r => (r.np === Infinity ? '-' : `${r.pct}%${r.opt == null ? '*' : ''}`);
  const npNote = r => (r.np === Infinity ? '출고가 정보 없음' : `기본 ${r.op.toLocaleString()}만원${r.opt == null ? ' (옵션 가격 확인 못 함)' : r.opt ? ` + 옵션 ${r.opt.toLocaleString()}만원` : ' (등록된 선택 옵션 없음)'}`);

  // 표 한 줄에 필요한 값. 기록(rec)의 최신 상태를 덧붙인다.
  function view(raw) {
    const rec = { ...raw, ev: raw.ev.map(e => fixEv(e, raw.row)) };
    const np = priceNew(rec.row);
    const from = rec.row.reg || rec.first;
    const fy = rec.row.fy || '';
    return { ...rec.row, np, pct: np === Infinity ? Infinity : Math.round(rec.row.price / np * 100), fys: `${fy} ${rec.row.ym}`, model: fy ? `${fy}년형` : '-', key: rec.key, starred: rec.star, memo: rec.memo || '', gone: rec.gone, rec,
      star: rec.star ? 1 : 0, chg: recent(rec) ? lastEv(rec).at : 0, days: Math.max(0, Math.floor(((rec.gone || Date.now()) - from) / DAY)) };
  }
  const all = () => Object.values(watch.cars);
  const pick = t => t === 'chg' ? all().filter(recent) : t === 'star' ? all().filter(x => x.star)
    : results.filter(k => watch.cars[k]?.row.group === t).map(k => watch.cars[k]);
  const shown = () => pick(tab).map(view).sort((a, b) => tab === 'chg' ? b.chg - a.chg
    : (a[sortKey] > b[sortKey] ? 1 : a[sortKey] < b[sortKey] ? -1 : 0) * sortDir);

  function renderTabs() {
    root.querySelectorAll('#tabs button').forEach(b => {
      b.textContent = `${TABS[b.dataset.t]} (${pick(b.dataset.t).length})`;
      b.className = b.dataset.t === tab ? 'on' : '';
    });
  }

  // 휴대폰에서는 엔카 앱으로 연다. 엔카 사이트가 쓰는 앱 주소와 같은 형식이다.
  const webUrl = id => `https://fem.encar.com/cars/detail/${encodeURIComponent(id)}`;
  const openUrl = id => (PAGE && MOBILE ? `encarapp://cars/detail/${encodeURIComponent(id)}?appdomain=fem` : webUrl(id));

  function card(r) {
    const events = r.rec.ev.filter(e => Date.now() - e.at < RECENT).slice(-3).reverse();
    const repair = r.parts || (r.simple ? '단순수리 있음' : '교환·판금 없음');
    return `<div class="card ${r.gone ? 'gone' : ''}" data-key="${esc(r.key)}"><button class="star ${r.starred ? 'on' : ''}" aria-label="관심 차량">${r.starred ? '★' : '☆'}</button>
<div class="top">${r.photo ? `<a href="${openUrl(r.id)}"><img loading="lazy" referrerpolicy="no-referrer" src="https://ci.encar.com${esc(r.photo)}" alt=""></a>` : ''}<div>
<a class="nm" href="${openUrl(r.id)}">${esc(r.name)}</a><div class="pr">${r.price.toLocaleString()}만원</div>
<div class="mt">${r.np === Infinity ? '' : `출고가 ${r.np.toLocaleString()}만원의 <b>${pctText(r)}</b><br>`}${r.fy ? `<b>${esc(r.model)}</b> · ` : ''}${r.km.toLocaleString()}km<br>등록 ${r.ym}<br>올린 지 ${r.days}일${r.reReg ? ' (재등록)' : ''}</div></div></div>
<div>${events.map(e => `<span class="ev ${e.t}">${evText(e)}</span>`).join(' ')}</div>
<div class="mt">내차 보험금 ${r.myC.toLocaleString()}만원 (${r.my}건) · 타차 가해 ${r.oth}건 · 소유주 변경 ${r.own}회<br>${esc(repair)}<br>${r.face === '-' ? '' : `<b>${r.face}</b> · `}${r.diag < 0 ? '진단 없음' : DIAG[r.diag]} · 통풍시트 ${VENT[r.vent]}${r.gap ? ` · 보험 공백 ${r.gap}개월` : ''}</div>
<input class="memo" maxlength="200" placeholder="메모" value="${esc(r.memo)}">${PAGE && MOBILE ? `<a class="web" href="${webUrl(r.id)}" target="_blank" rel="noreferrer">웹으로 보기</a>` : ''}</div>`;
  }

  function render() {
    if (root.activeElement?.classList.contains('memo')) return renderTabs(); // 메모 입력 중에는 표를 다시 그리지 않는다.
    lastRender = Date.now();
    renderTabs();
    $('#sortbar').style.display = tab === 'chg' ? 'none' : '';
    $('#last').textContent = watch.last ? `마지막 검색: ${new Date(watch.last.at).toLocaleString('ko-KR')}` : '';
    $('thead tr').innerHTML = COLS.map(([k, t]) => `<th data-k="${k}">${t}${tab !== 'chg' && k === sortKey ? (sortDir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('');
    const rows = shown();
    $('#empty').style.display = rows.length ? 'none' : '';
    $('#empty').textContent = tab === 'chg' ? '최근 7일 동안 변동이 없습니다. 두 번째 검색부터 신규·새로 통과·가격 변동·사라진 차가 여기에 나옵니다.'
      : tab === 'star' ? '별(☆)을 누른 차가 여기에 모입니다.' : '검색 결과가 없습니다.';
    $('#cards').innerHTML = narrow.matches ? rows.map(card).join('') : '';
    $('table').style.display = narrow.matches ? 'none' : '';
    $('tbody').innerHTML = narrow.matches ? '' : rows.map(r => {
      const url = webUrl(r.id);
      const events = tab === 'chg' || tab === 'star' ? r.rec.ev.filter(e => Date.now() - e.at < RECENT).slice(-3).reverse() : recent(r.rec) ? [lastEv(r.rec)] : [];
      const prices = r.rec.prices.map(([t, p]) => `${day(t)} ${p.toLocaleString()}만원`).join(' → ');
      return `<tr data-key="${esc(r.key)}" class="${r.gone ? 'gone' : ''}"><td><button class="star ${r.starred ? 'on' : ''}" title="관심 차량">${r.starred ? '★' : '☆'}</button></td>
<td><a href="${url}" target="_blank">${r.photo ? `<img loading="lazy" referrerpolicy="no-referrer" src="https://ci.encar.com${esc(r.photo)}">` : '보기'}</a></td>
<td class="l">${events.map(e => `<span class="ev ${e.t}">${evText(e)}</span>`).join('<br>')}</td>
<td class="l"><a href="${url}" target="_blank">${esc(r.name)}</a></td><td><input class="memo" maxlength="200" value="${esc(r.memo)}"></td><td title="${esc(prices)}">${r.price.toLocaleString()}</td><td title="${esc(npNote(r))}">${r.np === Infinity ? '-' : r.np.toLocaleString()}</td><td title="${esc(npNote(r))}">${pctText(r)}</td><td title="${r.reReg ? '엔카에 다시 올린 매물' : ''}">${r.days}${r.reReg ? '*' : ''}</td><td>${esc(r.model)}</td><td>${r.ym}</td><td>${r.face}</td><td>${r.km.toLocaleString()}</td>
<td>${r.diag < 0 ? '-' : DIAG[r.diag]}</td><td>${VENT[r.vent]}</td><td>${r.myC.toLocaleString()}</td><td>${r.my}</td><td>${r.oth}</td><td>${r.own}</td><td>${r.simple ? '있음' : '없음'}</td><td>${r.ex}</td><td>${r.pan}</td><td class="l parts">${esc(r.parts)}</td><td>${r.gap}</td></tr>`;
    }).join('');
  }

  const addEv = (rec, t, at, from, to) => { rec.ev.push({ t, at, from, to }); rec.ev = rec.ev.slice(-20); };

  function setPrice(rec, price, at) {
    const old = rec.row.price;
    if (price === old) return;
    rec.row.price = price;
    rec.prices.push([at, price]); rec.prices = rec.prices.slice(-20);
    addEv(rec, price < old ? 'down' : 'up', at, old, price);
  }

  // 통과한 차를 기록한다. 같은 차가 광고 여러 개로 올라오므로 차량번호와 차량 ID로 같은 차를 찾는다.
  // ctx: { at, ids(이번 후보 광고), touched(이번에 이미 본 차), kind(이력) → 'new' | 'in' | '' }
  function record(row, h, sig, ctx) {
    let rec = all().find(x => x.vid === h.vid || (h.no && x.no === h.no));
    if (!rec) {
      rec = { key: String(h.vid), vid: h.vid, no: h.no, first: ctx.at, seen: ctx.at, gone: null, star: false, memo: '', sigs: [], ev: [], prices: [[ctx.at, row.price]], row };
      watch.cars[rec.key] = rec;
      const kind = ctx.kind(h);
      if (kind) { addEv(rec, kind, ctx.at); if (kind === 'new') rec.ev[0].v = 2; }
    } else {
      if (ctx.touched.has(rec.key)) return null;
      // 지난번에 본 광고가 아직 있으면 그 광고를 기준으로 삼아 가격이 오락가락하지 않게 한다.
      if (row.id !== rec.row.id && ctx.ids.has(rec.row.id)) return null;
      if (rec.gone) {
        const old = rec.row.price;
        rec.gone = null;
        addEv(rec, 're', ctx.at, old, row.price);
        if (old !== row.price) rec.prices.push([ctx.at, row.price]);
      } else setPrice(rec, row.price, ctx.at);
      Object.assign(rec, { vid: h.vid, no: h.no || rec.no, row });
    }
    rec.seen = rec.chk = ctx.at;
    if (!rec.sigs.includes(sig)) rec.sigs = [...rec.sigs, sig].slice(-30);
    ctx.touched.add(rec.key);
    return rec.key;
  }

  // 이번 목록에 없는 차를 한 대씩 열어 정말 내려갔는지 확인한다. 가격이 조건을 벗어난 것일 수도 있다.
  async function findGone(groups, sigOf, raw, ctx) {
    const missing = all().filter(x => !x.gone && !ctx.touched.has(x.key) && (x.star || (groups.includes(x.row.group) && x.sigs.includes(sigOf(x.row.group)))));
    let n = 0;
    for (const rec of missing) {
      if (stop) return false;
      status(`지난번 차가 아직 있는지 확인 중 ${++n} / ${missing.length}`);
      const inList = raw.get(rec.row.id);
      if (inList) { setPrice(rec, inList.Price, ctx.at); rec.seen = rec.chk = ctx.at; continue; }
      let alive = null, missingAds = 0;
      const ids = [...new Set([String(rec.row.id), String(rec.vid)])];
      for (const id of ids) {
        const v = await getJson(`/v1/readside/vehicle/${encodeURIComponent(id)}?include=ADVERTISEMENT,MANAGE`);
        if (v?.advertisement?.status === 'ADVERTISE') { alive = v; break; }
        if (v || lastStatus === 404) missingAds++;
      }
      if (alive) { if (alive.advertisement.price > 0) setPrice(rec, alive.advertisement.price, ctx.at); rec.seen = rec.chk = ctx.at; }
      else if (missingAds === ids.length) { rec.gone = rec.chk = ctx.at; addEv(rec, 'gone', ctx.at); } // 서버 오류면 판단하지 않는다.
    }
    return true;
  }

  const prune = () => { for (const x of all()) if (!x.star && Date.now() - x.seen > 90 * DAY) delete watch.cars[x.key]; };

  let lastReq = 0, lastStatus = 0;
  async function request(path) {
    const wait = lastReq + GAP - Date.now();
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    let res;
    // 차단 응답은 브라우저에서 'Failed to fetch'로만 보인다.
    try { res = await fetch(API + path); } catch (e) { throw new Error('BLOCKED'); }
    lastStatus = res.status;
    if (res.status === 429 || res.status === 403) throw new Error('BLOCKED');
    return res.ok ? res.json() : null;
  }

  // 휴대폰은 화면이 꺼지거나 다른 앱으로 가면 요청이 끊긴다. 차단이 아니므로 돌아오면 바로 다시 요청한다.
  let hiddenAt = 0, wake = null;
  const visible = () => new Promise(done => {
    if (!document.hidden) return done();
    const on = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', on); done(); } };
    document.addEventListener('visibilitychange', on);
  });
  const keepAwake = async () => { try { if (PAGE && running && !document.hidden) wake = await navigator.wakeLock.request('screen'); } catch (e) {} };

  async function getJson(path) {
    const started = Date.now();
    try { return await request(path); } catch (e) {
      if (e.message !== 'BLOCKED') throw e;
      if (document.hidden || hiddenAt >= started) {
        await visible(); await sleep(1500);
        try { return await request(path); } catch (again) { if (again.message !== 'BLOCKED') throw again; }
      }
      save(CACHE_KEY, cache);
      for (let s = REST; s > 0; s--) {
        if (stop) throw e;
        status(`엔카 연결이 막혀 잠시 쉬는 중… ${s}초 뒤 이어서 확인합니다. (통과 ${results.length})`);
        await sleep(1000);
      }
      return request(path);
    }
  }

  // 가격·주행거리는 서버에서 먼저 거른다. 경계값 누락을 막으려고 1씩 넓게 받고 cheapFilter에서 정확히 자른다.
  function rangeQuery(c) {
    const lo = num(c.priceMin), hi = num(c.priceMax), km = num(c.kmMax);
    let q = '';
    if (lo != null || hi != null) q += `_.Price.range(${lo != null ? Math.max(0, lo - 1) : ''}..${hi != null ? hi + 1 : ''}).`;
    if (km != null) q += `_.Mileage.range(..${km + 1}).`;
    if (c.ventD) q += '_.Options.통풍시트(운전석_).';
    if (c.ventP) q += '_.Options.통풍시트(동승석_).';
    return q;
  }

  async function list(maker, group, c) {
    const q = `(And.Hidden.N._.(C.CarType.Y._.(C.Manufacturer.${maker}._.ModelGroup.${group}.))${rangeQuery(c)})`;
    const out = [];
    for (let off = 0; !stop; off += 200) {
      const j = await getJson(`/search/car/list/general?count=true&q=${encodeURIComponent(q)}&sr=${encodeURIComponent(`|ModifiedDate|${off}|200`)}`);
      if (!j) throw new Error('목록 조회 실패');
      out.push(...j.SearchResults);
      status(`${group} 목록 불러오는 중… ${out.length} / ${j.Count}`);
      if (!j.SearchResults.length || off + 200 >= j.Count) break;
    }
    return out;
  }

  const diagOf = x => { const m = (x.ServiceMark || []).map(s => /^EncarDiagnosisP(\d)$/.exec(s)).find(Boolean); return m ? Number(m[1]) : -1; };

  // DN8 앞모습. 2.0 가솔린만 2021-04-21 연식변경 때 센슈어스 얼굴로 바뀌었고 트림명도 함께 바뀌었다.
  // 하이브리드·LPG는 디 엣지 전까지 메기 얼굴을 유지했다.
  function faceOf(x) {
    const model = x.Model || '', fuel = x.FuelType || '', trim = x.BadgeDetail || '';
    // K5는 2022년형(2021-06-24 출시)부터 새 로고다. 2021년 7~9월에는 두 연식이 섞여 등록돼 등록월로는 나눌 수 없다.
    if (/K5/.test(model)) return /더 뉴/.test(model) || Number(x.FormYear) >= 2022 ? '신형 로고' : '구형 로고';
    if (!/DN8/.test(model) || /엣지/.test(model)) return '-'; // 디 엣지는 앞모습이 한 가지다.
    if (/전기|LPG/.test(fuel)) return '메기';
    if (!/^2\.0/.test(x.Badge || '')) return '센슈어스';
    if (/모던|플러스|N ?라인|N ?Line/i.test(trim)) return '센슈어스';
    if (/스마트|프리미엄/.test(trim)) return '메기';
    return x.Year < 202104 ? '메기' : x.Year > 202104 ? '센슈어스' : '사진 확인';
  }

  function cheapFilter(x, c, group) {
    const model = x.Model || '';
    const kind = /K5 (하이브리드 )?3세대/.test(model) ? 'k5' : /엣지/.test(model) ? 'edge' : /DN8/.test(model) ? 'sonata' : '';
    if (kind !== group || x.SellType !== '일반') return false;
    const priceMax = num(group === 'edge' ? c.edgeMax : c.priceMax);
    const fuel = x.FuelType || '';
    if (!((c.gas && fuel === '가솔린') || (c.hev && fuel === '가솔린+전기') || (c.lpg && /^LPG/.test(fuel)))) return false;
    if (num(c.priceMin) != null && x.Price < num(c.priceMin)) return false;
    if (priceMax != null && x.Price > priceMax) return false;
    if (num(c.kmMax) != null && x.Mileage > num(c.kmMax)) return false;
    if (num(c.yearMin) != null && Math.floor(x.Year / 100) < num(c.yearMin)) return false;
    if (num(c.yearMax) != null && Math.floor(x.Year / 100) > num(c.yearMax)) return false;
    const face = faceOf(x);
    if (face === '메기' && !c.fCat || face === '센슈어스' && !c.fSen) return false;
    if (face === '신형 로고' && !c.lNew || face === '구형 로고' && !c.lOld) return false;
    if (face === '사진 확인' && !c.fCat && !c.fSen) return false;
    const d = diagOf(x);
    return d < 0 ? c.dn : c['d' + d];
  }

  const months = s => Number(s.slice(0, 4)) * 12 + Number(s.slice(4, 6));

  const over = (value, max) => num(max) != null && value > num(max);

  // 보험이력만으로 탈락하는 차는 성능점검을 조회하지 않는다.
  const recordOk = (h, c) => h.sale && !h.recBad && !(c.noRent && h.recRent) &&
    !over(h.my, c.myMax) && !over(h.myC, c.myCostMax) && !over(h.own, c.ownMax) && !over(h.oth, c.othMax) && !over(h.gap, c.gapMax);
  const inspectOk = (h, c) => !h.frame && !h.insBad && !(c.noRent && h.insRent) && !(c.noSimple && h.simple) &&
    !over(h.ex, c.exMax) && !over(h.pan, c.panMax);

  const adInfo = v => ({ no: v.vehicleNo, reg: Date.parse(`${v.manage?.registDateTime}+09:00`) || null, reReg: !!v.manage?.reRegistered,
    adAt: Date.parse(`${v.manage?.firstAdvertisedDateTime}+09:00`) || null });
  const newInfo = v => ({ op: v.category?.originPrice || null, choice: v.options?.choice || [] });

  async function readRecord(id) {
    const v = await getJson(`/v1/readside/vehicle/${encodeURIComponent(id)}?include=ADVERTISEMENT,MANAGE,OPTIONS,CATEGORY`);
    if (!v) return null;
    const rec = await getJson(`/v1/readside/record/vehicle/${v.vehicleId}/open?vehicleNo=${encodeURIComponent(v.vehicleNo)}`);
    if (!rec || !rec.openData) return null;
    const gap = [1, 2, 3, 4, 5].map(n => rec['notJoinDate' + n]).filter(Boolean)
      .reduce((sum, s) => { const [a, b] = s.split('~'); return sum + months(b) - months(a) + 1; }, 0);
    return {
      at: Date.now(), vid: v.vehicleId, ...adInfo(v), ...newInfo(v), sale: v.advertisement?.status === 'ADVERTISE',
      recRent: /[하허호]/.test(v.vehicleNo) || rec.loan > 0 || rec.business > 0 || rec.government > 0,
      recBad: rec.totalLossCnt > 0 || rec.floodTotalLossCnt > 0 || rec.floodPartLossCnt > 0 || rec.robberCnt > 0,
      my: rec.myAccidentCnt, myC: Math.round((rec.myAccidentCost || 0) / 10000), oth: rec.otherAccidentCnt,
      own: rec.ownerChangeCnt, gap,
      vent: (v.options?.standard?.includes('034') ? 2 : 0) + (v.options?.standard?.includes('077') ? 1 : 0)
    };
  }

  // 선택 옵션 가격의 합(만원). 하나라도 가격을 알 수 없으면 null
  async function optionPrice(h) {
    const t = await getJson(`/v1/readside/vehicles/car/${h.vid}/options/choice`);
    if (!Array.isArray(t)) return null;
    const prices = h.choice.map(code => t.find(o => o.optionCd === code)?.price);
    return prices.every(p => p >= 0) ? prices.reduce((a, b) => a + b, 0) : null;
  }

  // 통과하면 이력, 탈락하면 false, 확인할 수 없으면 null
  async function check(id, c) {
    const h = cache[id] || await readRecord(id);
    if (!h) return null;
    cache[id] = h;
    if (!recordOk(h, c)) return false;
    if (!h.inspected || h.ex == null) {
      const ins = await getJson(`/v1/readside/inspection/vehicle/${h.vid}`);
      if (!ins || !ins.master) return null;
      const d = ins.master.detail || {};
      // X = 교환, W = 판금/용접. 한 부위에 둘 다 있으면 각각 센다.
      const outers = ins.outers || [];
      const withCode = code => outers.filter(o => (o.statusTypes || []).some(t => t.code === code)).map(o => o.type?.title || '');
      const ex = withCode('X'), pan = withCode('W');
      Object.assign(h, {
        ex: ex.length, pan: pan.length,
        parts: [ex.length ? `교환: ${ex.join(', ')}` : '', pan.length ? `판금: ${pan.join(', ')}` : ''].filter(Boolean).join(' / ') || (ins.master.simpleRepair ? '수리 있음, 부위 기록 없음' : ''),
        inspected: true, frame: ins.master.accdient !== false, simple: !!ins.master.simpleRepair,
        insRent: (d.usageChangeTypes || []).length > 0, insBad: !!d.waterlog || (d.seriousTypes || []).length > 0
      });
    }
    if (!inspectOk(h, c)) return false;
    if (h.reg === undefined || h.op === undefined) { // 이전 버전에서 저장한 이력에는 등록일이나 출고가가 없다.
      const v = await getJson(`/v1/readside/vehicle/${encodeURIComponent(id)}?include=ADVERTISEMENT,MANAGE,OPTIONS,CATEGORY`);
      if (!v) return null;
      Object.assign(h, adInfo(v), newInfo(v));
    }
    if (h.opt === undefined) h.opt = h.op && h.choice?.length ? await optionPrice(h) : 0;
    return h;
  }

  // ===== GitHub 비공개 저장소를 통한 동기화 =====
  // 접근 키는 기기에만 저장한다. 확장 프로그램에서는 엔카 페이지가 볼 수 없도록 별도 창(sync.html)에서 입력받는다.
  const LOGIN_KEY = 'encarFilterSyncLogin', STATE_KEY = 'encarFilterSyncState';
  const FILES = { watch: 'watch.json', cache: 'cache.json' };
  const syncText = t => { $('#sync').textContent = `동기화: ${t}`; };
  const stable = v => Array.isArray(v) ? `[${v.map(x => stable(x === undefined ? null : x)).join(',')}]`
    : v && typeof v === 'object' ? `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}` : JSON.stringify(v);
  const hash = t => { let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) | 0; return `${t.length}:${h}`; };
  const toB64 = t => { const b = new TextEncoder().encode(t); let out = ''; for (let i = 0; i < b.length; i += 8192) out += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(out); };
  const fromB64 = t => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g, '')), c => c.charCodeAt(0)));

  // 차량 상태는 더 최근에 확인한 쪽, 별표와 메모는 각각 더 최근에 바꾼 쪽을 따른다.
  function mergeCar(x, y) {
    const chk = v => v.chk || v.seen || 0;
    const [old, cur] = chk(y) > chk(x) || (chk(y) === chk(x) && stable(y) > stable(x)) ? [x, y] : [y, x];
    const starAt = v => v.starAt || (v.star ? v.first : 0), memoAt = v => v.memoAt || (v.memo ? v.first : 0);
    const st = starAt(old) > starAt(cur) ? old : cur, me = memoAt(old) > memoAt(cur) ? old : cur;
    const same = (a, b) => a.t === b.t && a.from === b.from && a.to === b.to && Math.abs(a.at - b.at) < 3 * DAY;
    const ev = [...cur.ev, ...old.ev.filter(e => !cur.ev.some(c => same(c, e)))].sort((a, b) => a.at - b.at || (a.t < b.t ? -1 : 1)).slice(-20);
    const lead = x.first !== y.first ? (x.first < y.first ? x : y) : (x.key < y.key ? x : y);
    return { ...old, ...cur, key: lead.key, first: lead.first, seen: Math.max(x.seen, y.seen), star: st.star, starAt: starAt(st), memo: me.memo || '', memoAt: memoAt(me),
      ev, sigs: [...new Set([...x.sigs, ...y.sigs])].sort().slice(-30) };
  }

  function mergeWatch(a, b) {
    const cars = {}, alias = {};
    const find = v => cars[alias[v.key] || v.key] || Object.values(cars).find(c => c.vid === v.vid || (v.no && c.no === v.no));
    for (const v of [...Object.values(a.cars || {}), ...Object.values(b.cars || {})]) {
      const hit = find(v);
      const m = hit ? mergeCar(hit, v) : v;
      if (hit) { delete cars[hit.key]; alias[hit.key] = m.key; }
      alias[v.key] = m.key; cars[m.key] = m;
    }
    const real = k => { let n = 0; while (alias[k] && alias[k] !== k && n++ < 9) k = alias[k]; return k; };
    const newest = (p, q) => (!p ? q : !q ? p : (q.at > p.at ? q : p)) || null;
    const max = (p = {}, q = {}) => { const o = { ...p }; for (const k in q) o[k] = Math.max(o[k] || 0, q[k]); return o; };
    const last = newest(a.last, b.last);
    return { cars, sigs: max(a.sigs, b.sigs), full: max(a.full, b.full), cond: newest(a.cond, b.cond),
      last: last && { at: last.at, keys: [...new Set(last.keys.map(real))].filter(k => cars[k]) } };
  }

  function mergeCache(a, b) {
    const out = {}, score = h => (h.ex != null && h.opt !== undefined ? 3 : h.ex != null && h.reg !== undefined ? 2 : h.inspected ? 1 : 0);
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const p = a[id], q = b[id];
      const h = !p ? q : !q ? p : score(p) !== score(q) ? (score(p) > score(q) ? p : q) : q.at > p.at ? q : p;
      if (Date.now() - h.at <= KEEP) out[id] = h;
    }
    return out;
  }

  const LOCAL = {
    watch: { get: () => watch, merge: v => {
      const before = watch.cond?.at || 0;
      watch = mergeWatch(watch, v); prune(); saveWatch();
      if (watch.cond && watch.cond.at > before) { save(KEY, watch.cond.c); fill({ ...DEFAULTS, ...watch.cond.c }); applySort(); }
      if (!running) showLast();
    } },
    cache: { get: () => cache, merge: v => { cache = mergeCache(cache, v); save(CACHE_KEY, cache); } }
  };

  async function gh(login, path, options = {}) {
    let res;
    try {
      res = await fetch(`https://api.github.com/repos/${login.repo}${path}`, { cache: 'no-store', ...options,
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${login.token}`, 'X-GitHub-Api-Version': '2022-11-28' } });
    } catch (e) { throw new Error('GitHub에 연결할 수 없습니다'); }
    if (res.ok) return res.json();
    if (res.status === 409 || res.status === 422) throw new Error('CONFLICT');
    throw new Error(res.status === 401 ? '접근 키가 틀렸거나 만료됐습니다' : res.status === 403 || res.status === 404 ? '저장소 이름이나 접근 키 권한을 확인하세요' : `GitHub 오류 ${res.status}`);
  }

  let syncing = false, again = false, checkedRepo = '', timer = 0;
  const syncSoon = () => { clearTimeout(timer); timer = setTimeout(() => sync(), 3000); };

  async function sync(force = false) {
    if (running && !force) return;
    if (syncing) { again = true; return; }
    syncing = true;
    try {
      const login = await getItem(LOGIN_KEY);
      if (!login?.token) return syncText(PAGE ? '연결 안 됨 (아래 설정에서 연결)' : '연결 안 됨 (브라우저 오른쪽 위 확장 프로그램 아이콘에서 연결)');
      syncText('맞추는 중…');
      if (checkedRepo !== login.repo) {
        if (!(await gh(login, '')).private) throw new Error('공개 저장소라 중단했습니다. 비공개로 바꾸세요');
        checkedRepo = login.repo;
      }
      for (let tries = 0; ; tries++) {
        try { await exchange(login); break; } catch (e) {
          if (e.message !== 'CONFLICT') throw e;
          if (tries >= 3) throw new Error('다른 기기와 겹쳤습니다. 잠시 뒤 다시 시도하세요');
          await sleep(500 * (tries + 1));
        }
      }
      syncText(`${new Date().toLocaleString('ko-KR')} 완료`);
      $('#setup').open = false;
    } catch (e) { syncText(`실패 - ${e.message}`); } finally {
      syncing = false;
      if (again) { again = false; syncSoon(); }
    }
  }

  async function exchange(login) {
    const all = await getItem(STATE_KEY) || {};
    const state = all.repo === login.repo ? all : { repo: login.repo };
    const files = await gh(login, '/contents/');
    for (const name in FILES) {
      const file = FILES[name], sha = files.find(f => f.name === file)?.sha;
      let remote = null;
      if (sha && sha !== state[name]?.sha) {
        remote = fromB64((await gh(login, `/git/blobs/${sha}`)).content);
        LOCAL[name].merge(JSON.parse(remote));
      }
      const text = stable(LOCAL[name].get()), sig = hash(text);
      if (remote === text) state[name] = { sha, sig };
      else if (!sha || remote !== null || sig !== state[name]?.sig) {
        const put = await gh(login, `/contents/${file}`, { method: 'PUT', body: JSON.stringify({ message: '기록 동기화', content: toB64(text), ...(sha ? { sha } : {}) }) });
        state[name] = { sha: put.content.sha, sig };
      }
      await setItem(STATE_KEY, state);
    }
  }

  async function run() {
    if (running) return;
    running = true; stop = false;
    await ready;
    keepAwake();
    const c = read(); if (!c.sort) c.sort = DEFAULTS.sort; save(KEY, c);
    watch.cond = { at: Date.now(), c: { ...c, limit: '' } };
    while (syncing) await sleep(100); // 진행 중인 동기화가 검색 도중 기록을 바꾸지 않게 기다린다.
    await sync(true);
    results = [];
    const groups = GROUPS.filter(g => c[g]);
    if (!c[tab]) tab = groups[0] || 'sonata';
    // 조건이 같은 검색인지 알아보는 표시. 그 차종에 쓰이지 않는 조건은 뺀다.
    // sonata와 k5의 표시는 이전 버전과 같게 유지해야 쌓인 변동 기록이 이어진다.
    const UNUSED = { sonata: ['edgeMax'], k5: ['edgeMax', 'fCat', 'fSen'], edge: ['priceMax', 'fCat', 'fSen'] };
    const sigOf = group => JSON.stringify([group, ...Object.keys(DEFAULTS).filter(k => ![...GROUPS, 'sort', 'limit', 'lNew', 'lOld', ...UNUSED[group]].includes(k)).map(k => String(c[k])),
      ...(group === 'k5' ? ['lNew', 'lOld'].filter(k => !c[k]) : [])]);
    const at = Date.now(), raw = new Map();
    render();
    let checked = 0, unknown = 0;
    const t0 = Date.now();
    try {
      const lists = {};
      // DN8과 디 엣지는 엔카에서 같은 '쏘나타' 목록이라 한 번만 받고, 가격은 둘 중 높은 쪽까지 받는다.
      const sonataMax = () => {
        const v = [c.sonata && num(c.priceMax), c.edge && num(c.edgeMax)].filter(x => x !== false);
        return v.includes(null) ? '' : Math.max(...v);
      };
      const candidates = async group => {
        const [maker, name] = group === 'k5' ? ['기아', 'K5'] : ['현대', '쏘나타'];
        if (!lists[name]) {
          lists[name] = await list(maker, name, name === 'K5' ? c : { ...c, priceMax: sonataMax() });
          for (const x of lists[name]) raw.set(x.Id, x);
        }
        const ids = new Set();
        const cand = lists[name].filter(x => cheapFilter(x, c, group) && !ids.has(x.Id) && ids.add(x.Id)).map(x => ({ x, group }));
        return num(c.limit) ? cand.slice(0, num(c.limit)) : cand;
      };
      const parts = [];
      for (const g of groups) parts.push(await candidates(g));
      // 차종을 번갈아 확인해 모든 탭이 함께 채워지게 한다.
      const cand = [];
      for (let i = 0; i < Math.max(0, ...parts.map(x => x.length)); i++) for (const part of parts) if (part[i]) cand.push(part[i]);
      const total = cand.length;
      const known = Object.fromEntries(GROUPS.map(g => [g, { sig: !!watch.sigs[sigOf(g)], full: watch.full[g] }]));
      const first = !GROUPS.some(g => watch.full[g]);
      const ctx = { at, ids: new Set(cand.map(({ x }) => x.Id)), touched: new Set() };
      const t1 = Date.now();
      let fresh = 0;
      const left = cand.filter(({ x }) => !cache[x.Id]).length;
      for (const { x, group } of cand) {
        if (stop) break;
        const isNew = !cache[x.Id];
        const hasDocs = x.Condition?.includes('Record') && x.Condition?.includes('Inspection');
        const h = hasDocs ? await check(x.Id, c) : null;
        if (h === null) unknown++;
        else if (h) {
          const { my, myC, oth, own, gap, vent, ex, pan, parts, simple, reg, reReg, op, opt } = h;
          const row = { my, myC, oth, own, gap, vent, ex, pan, parts, simple, reg, reReg, op, opt, group, id: x.Id, name: `${x.Model} ${x.Badge || ''} ${x.BadgeDetail || ''}`, price: x.Price, km: x.Mileage,
            ym: `${String(x.Year).slice(0, 4)}-${String(x.Year).slice(4, 6)}`, fy: String(x.FormYear || ''), diag: diagOf(x), face: faceOf(x), photo: x.Photos?.[0]?.location };
          // 지난 검색 뒤에 엔카에 올라온 차는 신규다. 전부터 있던 차가 같은 조건에 처음 들어왔으면(가격 인하, 재등록 등) '새로 통과'다.
          ctx.kind = v => (known[group].full && !v.reReg && (v.adAt || v.reg) > known[group].full ? 'new' : known[group].sig ? 'in' : '');
          const key = record(row, h, sigOf(group), ctx);
          if (key) results.push(key);
          if (Date.now() - lastRender > (narrow.matches ? 6000 : 2000)) render(); else renderTabs();
        }
        checked++;
        if (isNew) fresh++;
        const sec = fresh ? Math.round((Date.now() - t1) / fresh * (left - fresh) / 1000) : 0;
        status(`확인 중 ${checked} / ${total} · 통과 ${results.length} · 확인 불가 ${unknown}${sec > 0 ? ` · 약 ${Math.floor(sec / 60)}분 ${sec % 60}초 남음` : ''}`);
        if (checked % 50 === 0) { save(CACHE_KEY, cache); saveWatch(); }
      }
      if (!stop && !num(c.limit)) {
        await findGone(groups, sigOf, raw, ctx);
        for (const g of groups) { watch.sigs[sigOf(g)] = at; watch.full[g] = at; }
        prune();
      }
      const count = t => all().filter(x => x.ev.some(e => e.at === at && e.t === t)).length;
      const changes = first ? '첫 기록을 저장했습니다. 다음 검색부터 변동이 표시됩니다' : Object.keys(EV).map(t => `${EV[t]} ${count(t)}`).join(' · ');
      status(`${stop ? '중지됨' : '완료'}: ${checked} / ${total} 확인 · 통과 ${results.length} · 확인 불가 ${unknown} · ${Math.round((Date.now() - t0) / 1000)}초 | ${changes}`);
    } catch (e) {
      status(e.message === 'BLOCKED' ? (stop ? `중지됨: ${checked}대 확인 · 통과 ${results.length}` : '엔카에 연결할 수 없습니다. 10분쯤 뒤 다시 검색하면 확인한 차는 건너뛰고 이어집니다. 계속되면 회사 네트워크 차단일 수 있습니다.') : `오류: ${e.message}`);
    } finally {
      if (results.length) watch.last = { at, keys: results };
      render(); save(CACHE_KEY, cache); saveWatch(); running = false;
      wake?.release().catch(() => {}); wake = null;
      sync();
    }
  }

  function csv() {
    const cell = v => `"${String(v ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    const cols = COLS.filter(([k]) => k !== 'photo');
    const lines = [[...cols.map(x => x[1]), '링크'].map(cell).join(',')];
    for (const r of shown()) lines.push([...cols.map(([k]) => k === 'diag' ? (r.diag < 0 ? '없음' : DIAG[r.diag]) : k === 'np' ? (r.np === Infinity ? '' : r.np) : k === 'pct' ? (r.np === Infinity ? '' : pctText(r)) : k === 'fys' ? r.model : k === 'vent' ? VENT[r.vent] : k === 'simple' ? (r.simple ? '있음' : '없음') : k === 'star' ? (r.starred ? '★' : '') : k === 'chg' ? (recent(r.rec) ? evText(lastEv(r.rec)) : '') : r[k]), `https://fem.encar.com/cars/detail/${r.id}`].map(cell).join(','));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv' }));
    a.download = `encar-${tab}.csv`;
    a.click();
  }

  $('#open').onclick = () => { $('#panel').style.display = 'block'; };
  $('#close').onclick = () => { $('#panel').style.display = 'none'; };
  $('#run').onclick = run;
  $('#stop').onclick = () => { stop = true; };
  const applySort = () => { const [k, d] = $('#sort').value.split(':'); if (k) { sortKey = k; sortDir = Number(d); } };
  applySort();
  $('#sort').onchange = () => { applySort(); save(KEY, { ...load(KEY, {}), sort: $('#sort').value }); render(); };
  $('#reset').onclick = () => { fill(DEFAULTS); applySort(); render(); };
  $('#csv').onclick = csv;
  $('#tabs').onclick = e => { const t = e.target.dataset.t; if (t) { tab = t; render(); } };
  $('thead').onclick = e => { e.stopPropagation(); const k = e.target.dataset.k; if (!k || k === 'photo' || tab === 'chg') return; sortDir = k === sortKey ? -sortDir : 1; sortKey = k; $('#sort').value = `${sortKey}:${sortDir}`; render(); };
  const recOf = e => watch.cars[e.target.closest('[data-key]')?.dataset.key];
  $('#list').onclick = e => {
    if (!e.target.classList.contains('star')) return;
    const rec = recOf(e);
    if (rec) { rec.star = !rec.star; rec.starAt = Date.now(); saveWatch(); render(); syncSoon(); }
  };
  $('#list').onchange = e => {
    const rec = e.target.classList.contains('memo') && recOf(e);
    if (rec) { rec.memo = e.target.value.trim(); rec.memoAt = Date.now(); saveWatch(); syncSoon(); }
  };
  const showLast = () => { results = (watch.last?.keys || []).filter(k => watch.cars[k]); render(); };
  if (PAGE) {
    $('#open').remove(); $('#close').remove(); $('#panel').style.display = 'block';
    $('#setup').hidden = false;
  }
  if (narrow.matches) $('#cond').open = false;
  narrow.onchange = render;
  $('#syncnow').onclick = () => sync();
  $('#repo').value = PAGE && location.hostname.endsWith('.github.io') ? `${location.hostname.split('.')[0]}/encar-data` : '';
  $('#connect').onclick = async () => {
    const repo = $('#repo').value.trim(), token = $('#token').value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) return syncText('저장소 이름과 접근 키를 입력하세요');
    await setItem(LOGIN_KEY, { repo, token }); $('#token').value = '';
    checkedRepo = ''; await sync();
  };
  $('#disconnect').onclick = async () => { await setItem(LOGIN_KEY, null); syncText('연결을 해제했습니다'); };
  const ready = loadWatch().then(showLast, () => status('변동 기록을 불러오지 못했습니다.'));
  ready.then(() => sync());
  // 다른 탭에서 바뀐 기록을 이 탭이 옛 내용으로 덮어쓰지 않게 다시 읽는다.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (running) keepAwake(); else loadWatch().then(() => { showLast(); return sync(); }, () => {});
  });
})();
