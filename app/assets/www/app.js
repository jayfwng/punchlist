/* 펀치리스트 — 건물 하자 점검 앱 (WebView UI) */
'use strict';

// ======================================================================= 상수
const CATS = [
  { key: 'arch',   name: '건축',       summary: '건축',   title: 'PUNCH LIST  (건축부문)',   color: '#2563eb' },
  { key: 'mech',   name: '기계',       summary: '기계',   title: 'PUNCH LIST  (기계부문)',   color: '#059669' },
  { key: 'elec',   name: '전기',       summary: '전기',   title: 'PUNCH LIST  (전기부문)',   color: '#d97706' },
  { key: 'fire',   name: '소방',       summary: '소방',   title: 'PUNCH LIST  (소방부문)',   color: '#dc2626' },
  { key: 'elev',   name: '승강기',     summary: '승강기', title: 'PUNCH LIST  (승강기부문)', color: '#7c3aed' },
  { key: 'safety', name: '안전(공통)', summary: '안전',   title: 'PUNCH LIST  (안전부문)',   color: '#0891b2' },
];
const CAT = Object.fromEntries(CATS.map(c => [c.key, c]));

// 자주 쓰는 문구 (탭하면 문제점에 추가)
const PHRASES = {
  arch:   ['크랙 발생', '마감 불량', '누수 흔적', '오염', '파손', '들뜸', '줄눈 손상', '코킹 불량', '도장 불량', '단차 발생', '손잡이 불량', '구멍'],
  mech:   ['누수', '보온 불량', '소음 발생', '배관 표식 미설치', '방향 표시 미설치', '고정 불량', '동파 위험', '배수 불량', '필터 오염', '작동 불량'],
  elec:   ['마감 불량', '커버 미설치', '결선 불량', '접지 미설치', '점등 불량', '전선 정리 불량', '관통부 마감 불량', '표기 미부착', '콘센트 불량'],
  fire:   ['헤드 함몰', '헤드 마개 없음', '감지기 탈락', '피난등 꺼짐', '유도등 불량', '압력게이지 파손', '방화구획 미흡', '소화기 미비치', '센터 조절 필요'],
  elev:   ['PIT 누수', '배수펌프 작동 불량', '바닥 깨짐', '도어 마감 불량', '배선 정리 불량', '불필요 배선 제거 요망', '이음 소음'],
  safety: ['추락 위험', '난간 미설치', '걸림 위험', '점검구 설치 필요', '발빠짐 위험', '안전표지 미부착', '미끄럼 위험', '고정 불량'],
};

const N = window.Native || null; // 안드로이드 브리지

// ======================================================================= 데이터
let DB = { version: 1, projects: [], settings: { photoMode: 'with' } };

function loadDB() {
  try {
    const s = N ? N.loadData() : localStorage.getItem('pl_db');
    if (s) {
      const d = JSON.parse(s);
      if (d && Array.isArray(d.projects)) DB = Object.assign({ settings: {} }, d);
    }
  } catch (e) { console.error(e); }
  if (!DB.settings) DB.settings = {};
}
let saveTimer = null;
function saveDB() {
  clearTimeout(saveTimer);
  const s = JSON.stringify(DB);
  if (N) N.saveData(s); else localStorage.setItem('pl_db', s);
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const p2 = n => String(n).padStart(2, '0');
const fmtTime = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const thumbUrl = id => `/thumbs/${id}.jpg`;
const photoUrl = id => `/photos/${id}.jpg`;

function getProject(id) { return DB.projects.find(p => p.id === id); }

/** 층 구성 → 층 목록 (위에서 아래 순) */
function floorsOf(p) {
  const c = p.floorCfg || {};
  const out = [];
  if (c.roof) out.push('옥상');
  for (let i = (c.r | 0); i >= 1; i--) out.push(`옥탑${i}층`);
  for (let i = (c.n | 0); i >= 1; i--) out.push(`${i}층`);
  for (let i = 1; i <= (c.b | 0); i++) out.push(`지하${i}층`);
  if (c.all) out.push('전층');
  if (c.ext) out.push('외부');
  (c.custom || []).forEach(f => { if (f && !out.includes(f)) out.push(f); });
  return out;
}
function elevUnits(p) {
  const n = (p.floorCfg && p.floorCfg.elev) | 0;
  return Array.from({ length: n }, (_, i) => `${i + 1}호기`);
}

/** 엑셀 현장사진 1·2 로 들어갈 사진 id (선택값이 없으면 앞의 2장) */
function xlOf(item) {
  const ids = (item.photos || []).map(x => x.id);
  if (Array.isArray(item.xl)) return item.xl.filter(x => ids.includes(x)).slice(0, 2);
  return ids.slice(0, 2);
}
/** 엑셀 사진 2칸이 덜 찼으면 남은 사진으로 채움 */
function fillXl(f) {
  const ids = f.photos.map(x => x.id);
  f.xl = (f.xl || []).filter(x => ids.includes(x));
  for (const id of ids) { if (f.xl.length >= 2) break; if (!f.xl.includes(id)) f.xl.push(id); }
}
const XLQ = {
  high: { name: '고화질', desc: '1024px · 사진 1장 약 80KB', kb: 80 },
  std:  { name: '표준 (추천)', desc: '800px · 사진 1장 약 40KB — 화면·인쇄 모두 충분', kb: 42 },
  low:  { name: '저용량', desc: '640px · 사진 1장 약 25KB — 카톡·메일 첨부용', kb: 26 },
};

function itemsOf(p, cat) {
  return p.items.filter(i => i.cat === cat).sort((a, b) => a.createdAt - b.createdAt);
}
function numberOf(p, item) { return itemsOf(p, item.cat).indexOf(item) + 1; }

// ======================================================================= 라우터
let stack = [];
let ctx = {}; // 현재 화면 상태
function go(name, params = {}, replace = false) {
  if (replace) stack.pop();
  stack.push({ name, params });
  ctx = {};
  render();
  window.scrollTo(0, 0);
}
function back() {
  if (closeTopModal()) return true;
  const cur = stack[stack.length - 1];
  if (cur && cur.name === 'item' && ctx.dirty) {
    confirmDialog('작성 중인 내용이 있습니다', '저장하지 않고 나갈까요?\n(찍은 사진도 삭제됩니다)', '나가기', true).then(ok => {
      if (ok) { discardDraftPhotos(); clearDraft(); stack.pop(); ctx = {}; render(); }
    });
    return true;
  }
  if (cur && cur.name === 'all' && ALL_ST && ALL_ST.sel) { ALL_ST.sel = null; render(); return true; }
  if (stack.length > 1) {
    if (cur.name === 'item') clearDraft();
    stack.pop(); ctx = {}; render(); return true;
  }
  if (cur && cur.name !== 'dash') { setTab('home'); return true; }
  return false;
}
const ROOT = { home: 'dash', all: 'all', review: 'review', settings: 'settings' };
function setTab(t) { if (ALL_ST) ALL_ST.sel = null; if (REV && t !== 'review') REV.y = 0; stack = [{ name: ROOT[t], params: {} }]; ctx = {}; render(); window.scrollTo(0, 0); }
function tabOf(name) { return name === 'all' ? 'all' : name === 'review' ? 'review' : name === 'settings' ? 'settings' : 'home'; }
const TAB_VIEWS = ['dash', 'projects', 'list', 'all', 'review', 'settings'];
window.onBack = back;

function render() {
  const cur = stack[stack.length - 1];
  const app = $('#app');
  const views = { dash: vDash, projects: vProjects, setup: vSetup, list: vList, floor: vFloor, item: vItem, export: vExport, all: vAll, review: vReview, settings: vSettings };
  app.innerHTML = '';
  (views[cur.name] || vDash)(app, cur.params);
  const tabs = TAB_VIEWS.includes(cur.name);
  document.body.classList.toggle('tabs', tabs);
  if (tabs) {
    const t = tabOf(cur.name);
    const nav = document.createElement('nav');
    nav.className = 'tabbar';
    nav.innerHTML = [['home', ICON.home, '홈'], ['all', ICON.list, '점검목록'], ['review', ICON.check, '조치 검수'], ['settings', ICON.gear, '설정']]
      .map(([k, ic, label]) => `<button class="${t === k ? 'on' : ''}" data-tab="${k}">${ic}<span>${label}</span></button>`).join('');
    nav.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => setTab(b.dataset.tab));
    app.appendChild(nav);
  }
}

/** 현재 선택된 현장 (없으면 최근 수정 현장) */
function curProject() {
  let p = getProject(DB.settings.currentId);
  if (!p && DB.projects.length) {
    p = [...DB.projects].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    DB.settings.currentId = p.id;
  }
  return p || null;
}
function selectProject(id) { DB.settings.currentId = id; saveDB(); setTab('home'); }

// ======================================================================= 공통 UI
const ICON = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h12"/><path d="M9 12h12"/><path d="M9 18h12"/><path d="M4 6h.01"/><path d="M4 12h.01"/><path d="M4 18h.01"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 13l2 2 4-4"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
};

function topbar(title, sub, { backBtn = true, right = '' } = {}) {
  return `<div class="top">
    ${backBtn ? `<button class="iconbtn" data-act="back" aria-label="뒤로">${ICON.back}</button>` : '<span style="width:8px"></span>'}
    <h1>${title}${sub ? `<span class="sub">${sub}</span>` : ''}</h1>${right}</div>`;
}

function toast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), ms);
}

const modals = [];
function openModal(html, onMount) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">${html}</div>`;
  bg.addEventListener('click', e => { if (e.target === bg && !bg.dataset.locked) closeTopModal(); });
  $('#modal-root').appendChild(bg);
  const m = { el: bg, onClose: null };
  modals.push(m);
  if (onMount) onMount(bg.firstElementChild, m);
  return m;
}
function closeTopModal() {
  const m = modals[modals.length - 1];
  if (!m) return false;
  if (m.el.dataset.locked) return true;
  modals.pop();
  m.el.remove();
  if (m.onClose) m.onClose();
  return true;
}
function confirmDialog(title, msg, okText = '확인', danger = false) {
  return new Promise(res => {
    let done = false;
    openModal(`<h3>${esc(title)}</h3><p>${esc(msg)}</p>
      <div class="acts"><button class="btn ghost" data-r="0">취소</button><button class="btn ${danger ? 'danger' : 'primary'}" data-r="1">${esc(okText)}</button></div>`,
      (el, m) => {
        m.onClose = () => { if (!done) res(false); };
        $$('[data-r]', el).forEach(b => b.onclick = () => { done = true; closeTopModal(); res(b.dataset.r === '1'); });
      });
  });
}
function promptDialog(title, placeholder = '', value = '') {
  return new Promise(res => {
    let done = false;
    openModal(`<h3>${esc(title)}</h3><input class="input" id="pd" placeholder="${esc(placeholder)}" value="${esc(value)}">
      <div class="acts" style="margin-top:14px"><button class="btn ghost" data-r="0">취소</button><button class="btn primary" data-r="1">확인</button></div>`,
      (el, m) => {
        const inp = $('#pd', el);
        setTimeout(() => inp.focus(), 50);
        m.onClose = () => { if (!done) res(null); };
        const ok = () => { done = true; const v = inp.value.trim(); closeTopModal(); res(v || null); };
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
        $$('[data-r]', el).forEach(b => b.onclick = () => { if (b.dataset.r === '1') ok(); else closeTopModal(); });
      });
  });
}
function lightbox(id) {
  gallery([{ id, label: '' }]);
}

// 전역 클릭 위임: data-act="back"
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act="back"]');
  if (b) { e.preventDefault(); back(); }
});

// ======================================================================= 현장 목록
function vProjects(app, params, embedded) {
  const ps = [...DB.projects].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const cur = DB.settings.currentId;
  app.innerHTML = (embedded ? topbar('펀치리스트', '건물 하자 점검', { backBtn: false }) : topbar('현장 선택', '점검할 현장을 고르세요')) +
    `<div class="page">
      ${ps.map(p => {
        const n = p.items.length, d = p.items.filter(i => i.done).length;
        return `<div class="card proj ${p.id === cur ? 'cur' : ''}" data-id="${p.id}">
          <div class="meta"><div class="name">${p.id === cur ? '<span class="curmark">현재</span>' : ''}${esc(p.name)}</div>
          <div class="info">${esc(p.date || '')}${p.inspector ? ' · ' + esc(p.inspector) : ''} · ${floorsOf(p).length}개 층</div></div>
          <div class="count"><b>${n}</b>건${d ? ` (완료 ${d})` : ''}</div></div>`;
      }).join('')}
      ${ps.length ? '' : `<div class="empty"><div class="big">📋</div><p><b>등록된 현장이 없습니다</b><br>아래 버튼으로 건물명과 층수를 입력해 시작하세요.</p></div>`}
      <button class="btn primary block" id="new" style="margin-top:6px">＋ 새 현장 등록</button>
    </div>`;
  $$('.proj', app).forEach(el => el.onclick = () => selectProject(el.dataset.id));
  $('#new', app).onclick = () => go('setup', {});
}

// ======================================================================= 현장 등록/수정
function vSetup(app, { id }) {
  const editing = id ? getProject(id) : null;
  if (!ctx.p) {
    ctx.p = editing ? JSON.parse(JSON.stringify(editing)) : {
      id: uid(), name: '', date: today(), inspector: '', items: [],
      floorCfg: { b: 1, n: 5, r: 1, roof: true, all: true, ext: false, elev: 0, custom: [] },
    };
    ctx.p.floorCfg.custom = ctx.p.floorCfg.custom || [];
  }
  const p = ctx.p, c = p.floorCfg;
  const stepper = (k, label, sub, max) => `<div class="numrow"><div class="lbl">${label}<small>${sub}</small></div>
    <div class="stepper"><button data-k="${k}" data-d="-1">−</button><input type="number" inputmode="numeric" data-k="${k}" value="${c[k] | 0}" min="0" max="${max}"><button data-k="${k}" data-d="1">＋</button></div></div>`;
  const tog = (k, label) => `<button class="chip ${c[k] ? 'on' : ''}" data-tog="${k}">${c[k] ? '✓ ' : ''}${label}</button>`;
  const fl = floorsOf(p);
  app.innerHTML = topbar(editing ? '현장 정보 수정' : '새 현장 등록', '', {}) +
    `<div class="page">
      <div class="field"><label>건물명 <span class="req">필수</span></label><input class="input" id="name" value="${esc(p.name)}" placeholder="예: OO빌딩 A동"></div>
      <div class="row">
        <div class="field"><label>점검일자</label><input class="input" type="date" id="date" value="${esc(p.date)}"></div>
        <div class="field"><label>점검자</label><input class="input" id="insp" value="${esc(p.inspector)}" placeholder="이름"></div>
      </div>
      <div class="section-title">층 구성</div>
      <div class="card">
        ${stepper('b', '지하', '지하 층수', 20)}
        ${stepper('n', '지상', '지상 층수', 150)}
        ${stepper('r', '옥탑', '옥탑 층수', 5)}
        ${stepper('elev', '승강기', '호기 수 (승강기 점검 시 선택)', 30)}
        <div class="togglerow">${tog('roof', '옥상')}${tog('all', '전층')}${tog('ext', '외부')}</div>
      </div>
      <div class="section-title">층 목록 미리보기 (${fl.length}개) · 추가 항목은 눌러서 삭제</div>
      <div class="card floorchips">
        ${fl.map(f => (c.custom || []).includes(f) ? `<button class="chip custom" data-rm="${esc(f)}">${esc(f)}<span class="x">×</span></button>` : `<span class="chip">${esc(f)}</span>`).join('')}
        <button class="chip" id="addfloor" style="border-style:dashed">＋ 직접 추가 (PIT, M층 등)</button>
      </div>
      ${editing ? `<div style="margin-top:28px"><button class="btn danger block" id="del">${ICON.trash}<span>이 현장 삭제</span></button></div>` : ''}
    </div>
    <div class="bottombar"><button class="btn primary" id="save">${editing ? '수정 완료' : '등록하고 시작'}</button></div>`;

  const sync = () => { p.name = $('#name').value; p.date = $('#date').value; p.inspector = $('#insp').value; };
  $$('.stepper button', app).forEach(b => b.onclick = () => {
    sync();
    const k = b.dataset.k, max = +$(`input[data-k="${k}"]`).max;
    c[k] = Math.max(0, Math.min(max, (c[k] | 0) + +b.dataset.d));
    render();
  });
  $$('.stepper input', app).forEach(i => i.onchange = () => { sync(); c[i.dataset.k] = Math.max(0, Math.min(+i.max, parseInt(i.value, 10) || 0)); render(); });
  $$('[data-tog]', app).forEach(b => b.onclick = () => { sync(); c[b.dataset.tog] = !c[b.dataset.tog]; render(); });
  $$('[data-rm]', app).forEach(b => b.onclick = () => { sync(); c.custom = c.custom.filter(f => f !== b.dataset.rm); render(); });
  $('#addfloor', app).onclick = async () => {
    sync();
    const v = await promptDialog('층/구역 추가', '예: PIT층, M층, 기계실동');
    if (v) { if (!c.custom.includes(v)) c.custom.push(v); render(); }
  };
  $('#save', app).onclick = () => {
    sync();
    if (!p.name.trim()) { toast('건물명을 입력하세요'); $('#name').focus(); return; }
    p.name = p.name.trim();
    p.updatedAt = Date.now();
    if (editing) Object.assign(editing, p, { items: editing.items });
    else { p.createdAt = Date.now(); DB.projects.push(p); }
    saveDB();
    toast(editing ? '수정되었습니다' : '현장이 등록되었습니다');
    if (editing) back(); else { DB.settings.currentId = p.id; saveDB(); setTab('home'); }
  };
  if (editing) $('#del', app).onclick = async () => {
    const ok = await confirmDialog('현장 삭제', `"${editing.name}"의 하자 ${editing.items.length}건과 사진이 모두 삭제됩니다.\n되돌릴 수 없습니다.`, '삭제', true);
    if (!ok) return;
    editing.items.forEach(i => [...(i.photos || []), ...(i.after || [])].forEach(ph => N && N.deletePhoto(ph.id)));
    DB.projects = DB.projects.filter(x => x !== editing);
    if (DB.settings.currentId === editing.id) DB.settings.currentId = null;
    saveDB();
    setTab('home');
    toast('삭제되었습니다');
  };
}

// ======================================================================= 홈 (현재 현장 대시보드)
function vDash(app) {
  const p = curProject();
  if (!p) return vProjects(app, {}, true);
  const id = p.id;
  const n = p.items.length, d = p.items.filter(i => i.done).length;
  app.innerHTML = `<div class="top"><span style="width:8px"></span>
      <button class="projsw" id="sw"><span class="t">${esc(p.name)} <span class="caret">▾</span></span>
      <span class="sub">${esc(p.date || '')}${p.inspector ? ' · ' + esc(p.inspector) : ''} · 현장 변경</span></button>
      <button class="iconbtn" id="edit" aria-label="수정">${ICON.edit}</button></div>` +
    `<div class="page">
      <div class="card">
        <div class="summary"><div class="s"><b>${n}</b><span>전체 하자</span></div><div class="s"><b>${n - d}</b><span>진행중</span></div><div class="s"><b style="color:var(--ok)">${d}</b><span>조치완료</span></div>
        <div class="s"><b>${p.items.reduce((s, i) => s + (i.photos || []).length, 0)}</b><span>사진</span></div></div>
        <div class="progress"><i style="width:${n ? d / n * 100 : 0}%"></i></div>
      </div>
      <div class="section-title">공종 선택</div>
      <div class="catgrid">
        ${CATS.map(c => {
          const its = p.items.filter(i => i.cat === c.key);
          return `<button class="card cat" style="--c:${c.color}" data-cat="${c.key}"><div class="cname">${c.name}</div>
            <div class="cnum"><b>${its.length}</b>건${its.some(i => i.done) ? ` · 완료 ${its.filter(i => i.done).length}` : ''}</div></button>`;
        }).join('')}
      </div>
    </div>
    <div class="bottombar"><button class="btn dark" id="exp">${ICON.share}<span>엑셀 · 사진 내보내기</span></button></div>`;
  $('#sw', app).onclick = () => go('projects');
  $$('.cat', app).forEach(b => b.onclick = () => go('list', { id, cat: b.dataset.cat }));
  $('#edit', app).onclick = () => go('setup', { id });
  $('#exp', app).onclick = () => go('export', { id });
}

// ======================================================================= 공종별 목록
function vList(app, { id, cat }) {
  const p = getProject(id), c = CAT[cat];
  const all = itemsOf(p, cat);
  const used = [...new Set(all.map(i => i.floor))];
  const order = [...elevUnits(p), ...floorsOf(p)];
  used.sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  const f = ctx.filter || '';
  const list = f ? all.filter(i => i.floor === f) : all;
  app.innerHTML = topbar(`<span class="catdot" style="background:${c.color}"></span>${c.name}`, esc(p.name)) +
    (used.length > 1 ? `<div class="filters"><button class="chip ${f ? '' : 'on'}" data-f="">전체 ${all.length}</button>
      ${used.map(u => `<button class="chip ${f === u ? 'on' : ''}" data-f="${esc(u)}">${esc(u)} ${all.filter(i => i.floor === u).length}</button>`).join('')}</div>` : '') +
    `<div class="page" style="--c:${c.color}">
      ${list.map(i => {
        const ph = orderedPhotos(i);
        return `<div class="card item" data-iid="${i.id}">
          <div class="thumb" style="${ph[0] ? `background-image:url('${thumbUrl(ph[0].id)}')` : ''}">${ph[0] ? (ph.length > 1 ? `<span class="n">📷${ph.length}</span>` : '') : '📷'}</div>
          <div class="body"><div class="where"><span class="no">${all.indexOf(i) + 1}</span>${esc(i.floor)} · ${esc(i.location)}${i.equipment ? ' · ' + esc(i.equipment) : ''}${i.done ? '<span class="badge">완료</span>' : i.check === 'ng' ? '<span class="badge ng">보완</span>' : ''}</div>
          <div class="issue">${esc(i.issue) || '<span style="color:var(--ink3)">(내용 없음)</span>'}</div></div></div>`;
      }).join('')}
      ${all.length ? '' : `<div class="empty"><div class="big">🔍</div><p><b>${c.name} 하자가 아직 없습니다</b><br>아래 <b>＋ 하자 등록</b>을 눌러 층을 고르고 기록하세요.</p></div>`}
    </div>
    <button class="fab" id="add">＋ 하자 등록</button>`;
  $$('[data-f]', app).forEach(b => b.onclick = () => { ctx.filter = b.dataset.f; const y = window.scrollY; render(); window.scrollTo(0, y); });
  $$('.item', app).forEach(el => el.onclick = () => go('item', { id, cat, iid: el.dataset.iid }));
  $('#add', app).onclick = () => go('floor', { id, cat });
}

/** 엑셀 사진을 앞에 둔 사진 목록 (목록 썸네일용) */
function orderedPhotos(i) {
  const xl = xlOf(i), ph = i.photos || [];
  return [...xl.map(id => ph.find(x => x.id === id)), ...ph.filter(x => !xl.includes(x.id))];
}

// ======================================================================= 공종 선택/변경 모달
function pickCategory(title, current, note) {
  return new Promise(res => {
    let done = false;
    openModal(`<h3>${esc(title)}</h3>${note ? `<p>${esc(note)}</p>` : ''}<div class="catgrid">${CATS.map(c => `<button class="card cat" style="--c:${c.color};min-height:72px;box-shadow:none;border:1.5px solid ${c.key === current ? c.color : 'var(--line)'}" data-pick="${c.key}"><div class="cname">${c.name}</div>${c.key === current ? '<div class="cnum">현재 공종</div>' : ''}</button>`).join('')}</div>`,
      (el, m) => {
        m.onClose = () => { if (!done) res(null); };
        $$('[data-pick]', el).forEach(b => b.onclick = () => { done = true; closeTopModal(); res(b.dataset.pick); });
      });
  });
}
/** 기존 하자의 공종 이동 시 새 번호 (등록 시간 순) */
function numberIn(p, cat, item) {
  return p.items.filter(i => i.cat === cat && i !== item && i.createdAt < item.createdAt).length + 1;
}

// ======================================================================= 점검목록 (현재 현장 전체)
/** 검색어 강조 (HTML 이스케이프 포함) */
function hl(text, q) {
  const s = String(text == null ? '' : text);
  if (!q) return esc(s);
  const lo = s.toLowerCase();
  let out = '', i = 0, k;
  while ((k = lo.indexOf(q, i)) >= 0) {
    out += esc(s.slice(i, k)) + '<mark>' + esc(s.slice(k, k + q.length)) + '</mark>';
    i = k + q.length;
  }
  return out + esc(s.slice(i));
}
function itemCard(p, i, showCat, opt = {}) {
  const ph = orderedPhotos(i), c = CAT[i.cat], q = opt.q || '', sel = opt.sel;
  const on = sel && sel.has(i.id);
  const extra = q && ((i.company || '').toLowerCase().includes(q) || (i.action || '').toLowerCase().includes(q))
    ? `<div class="extra">${i.company ? '업체 ' + hl(i.company, q) : ''}${i.company && i.action ? ' · ' : ''}${i.action ? '조치 ' + hl(i.action, q) : ''}</div>` : '';
  const tag = showCat ? (sel ? `<span class="cattag">${c.name}</span>` : `<button class="cattag" data-chcat="${i.id}">${c.name} ▾</button>`) : '';
  return `<div class="card item ${on ? 'selected' : ''}" data-iid="${i.id}" data-cat="${i.cat}" style="--c:${c.color}">
    ${sel ? `<span class="chk">✓</span>` : ''}
    <div class="thumb" style="${ph[0] ? `background-image:url('${thumbUrl(ph[0].id)}')` : ''}">${ph[0] ? (ph.length > 1 ? `<span class="n">📷${ph.length}</span>` : '') : '📷'}</div>
    <div class="body"><div class="where">${tag}<span class="no">${numberOf(p, i)}</span>${hl(i.floor, q)} · ${hl(i.location, q)}${i.equipment ? ' · ' + hl(i.equipment, q) : ''}${i.done ? '<span class="badge">완료</span>' : i.check === 'ng' ? '<span class="badge ng">보완</span>' : ''}</div>
    <div class="issue">${hl(i.issue, q) || '<span style="color:var(--ink3)">(내용 없음)</span>'}</div>${extra}</div></div>`;
}
let ALL_ST = null;
function vAll(app) {
  const p = curProject();
  if (!p) {
    app.innerHTML = topbar('점검목록', '', { backBtn: false }) + `<div class="page"><div class="empty"><div class="big">📋</div><p><b>먼저 현장을 등록하세요</b></p></div></div>`;
    return;
  }
  // 필터는 화면을 오가도 유지 (현장이 바뀌면 초기화)
  if (!ALL_ST || ALL_ST.pid !== p.id) ALL_ST = { pid: p.id, cat: '', floor: '', q: '', status: '', photo: '', y: 0, sel: null };
  const st = ALL_ST;
  const selMode = !!st.sel;
  const PHOTO_F = { none: ['사진 없음', n => n === 0], one: ['📷 1장', n => n === 1], multi: ['📷 2장↑', n => n >= 2], many: ['📷 3장↑', n => n >= 3] };
  const order = [...elevUnits(p), ...floorsOf(p)];
  const byOrder = (a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999);
  const base = p.items.filter(i => !st.cat || i.cat === st.cat);
  const floors = [...new Set(base.map(i => i.floor))].sort(byOrder);
  const qOf = () => st.q.trim().toLowerCase();
  const filtered = () => {
    const q = qOf();
    return base.filter(i => (!st.floor || i.floor === st.floor) &&
        (!st.status || (st.status === 'done' ? i.done : st.status === 'ng' ? i.check === 'ng' : !i.done)) &&
        (!st.photo || PHOTO_F[st.photo][1]((i.photos || []).length)) &&
        (!q || [i.floor, i.location, i.equipment, i.issue, i.company, i.action].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => CATS.findIndex(c => c.key === a.cat) - CATS.findIndex(c => c.key === b.cat) || a.createdAt - b.createdAt);
  };

  app.innerHTML = topbar('점검목록', `${esc(p.name)} · 전체 ${p.items.length}건`,
      { backBtn: false, right: p.items.length ? `<button class="topbtn ${selMode ? 'on' : ''}" id="selbtn">${selMode ? '완료' : '선택'}</button>` : '' }) +
    `<div class="filters" style="flex-wrap:wrap;overflow:visible">
      <div class="searchbox">${ICON.search}<input id="q" type="search" enterkeyhint="search" placeholder="내용 검색 (장소·설비·문제점·업체·조치)" value="${esc(st.q)}"><button class="qclear ${st.q ? '' : 'hidden'}" id="qclear" aria-label="지우기">✕</button></div>
      <div class="chiprow"><button class="chip ${st.cat ? '' : 'on'}" data-c="">전체 ${p.items.length}</button>
        ${CATS.map(c => { const n = p.items.filter(i => i.cat === c.key).length; return `<button class="chip ${st.cat === c.key ? 'on' : ''}" data-c="${c.key}" style="${st.cat === c.key ? `background:${c.color};border-color:${c.color}` : ''}">${c.name} ${n}</button>`; }).join('')}</div>
      <div class="chiprow">
        <select class="sel ${st.floor ? 'on' : ''}" id="fl"><option value="">층 전체</option>${floors.map(f => `<option ${st.floor === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select>
        <select class="sel ${st.status ? 'on' : ''}" id="stt"><option value="">상태 전체</option><option value="open" ${st.status === 'open' ? 'selected' : ''}>진행중</option><option value="ng" ${st.status === 'ng' ? 'selected' : ''}>보완필요</option><option value="done" ${st.status === 'done' ? 'selected' : ''}>조치완료</option></select>
        <select class="sel ${st.photo ? 'on' : ''}" id="pho"><option value="">사진 전체</option>${Object.keys(PHOTO_F).map(k => `<option value="${k}" ${st.photo === k ? 'selected' : ''}>${PHOTO_F[k][0]} (${base.filter(i => PHOTO_F[k][1]((i.photos || []).length)).length})</option>`).join('')}</select>
      </div>
    </div>
    <div class="page" style="padding-top:12px">
      <div class="listhead"><span id="cnt" class="note"></span>${selMode ? `<button class="btn sm ghost" id="selall">전체 선택</button>` : ''}</div>
      ${selMode ? `<p class="note selhint">바꿀 하자를 눌러 체크하세요 · 검색/필터로 좁힌 뒤 [전체 선택]</p>` : ''}
      <div id="lst"></div><div id="empty"></div>
    </div>` +
    (selMode ? `<div class="bulkbar"><span id="selcnt">0건 선택</span><button class="btn sm dark" id="bcat">공종 변경</button><button class="btn sm dark" id="bfloor">층 변경</button></div>`
      : `<button class="fab" id="add">＋ 하자 등록</button>`);

  const rerender = () => { const y = window.scrollY; render(); window.scrollTo(0, y); };
  let list = [];
  const updateSel = () => {
    if (!st.sel) return;
    const n = st.sel.size;
    $('#selcnt').textContent = `${n}건 선택`;
    $('#bcat').disabled = $('#bfloor').disabled = !n;
    const all = list.length > 0 && list.every(i => st.sel.has(i.id));
    $('#selall').textContent = all ? '전체 해제' : `전체 선택 (${list.length})`;
  };
  const drawList = () => {
    list = filtered();
    const q = qOf();
    if (st.sel) { const vis = new Set(list.map(i => i.id)); [...st.sel].forEach(id => { if (!vis.has(id)) st.sel.delete(id); }); }
    $('#cnt').innerHTML = `${list.length}건 표시${q ? ` · <b>"${esc(st.q.trim())}"</b> 검색` : ''}`;
    $('#qclear').classList.toggle('hidden', !st.q);
    $('#lst').innerHTML = list.map(i => itemCard(p, i, true, { q, sel: st.sel })).join('');
    $('#empty').innerHTML = list.length ? '' : `<div class="empty"><div class="big">🔍</div><p>${p.items.length ? (q ? `"${esc(st.q.trim())}" 검색 결과가 없습니다` : '조건에 맞는 하자가 없습니다') : '<b>기록된 하자가 없습니다</b><br>아래 ＋ 버튼으로 시작하세요.'}</p></div>`;
    $$('#lst .item').forEach(el => el.onclick = onCard);
    updateSel();
  };
  async function onCard(e) {
    const el = e.currentTarget, iid = el.dataset.iid;
    if (st.sel) {
      if (st.sel.has(iid)) st.sel.delete(iid); else st.sel.add(iid);
      el.classList.toggle('selected', st.sel.has(iid));
      return updateSel();
    }
    if (e.target.closest('[data-chcat]')) {
      const it = p.items.find(x => x.id === iid);
      const oldNo = numberOf(p, it), oldName = CAT[it.cat].name;
      const k = await pickCategory('공종 변경', it.cat, `No.${oldNo} ${it.floor} · ${it.location}\n${it.issue}`);
      if (!k || k === it.cat) return;
      it.cat = k; it.updatedAt = Date.now(); p.updatedAt = it.updatedAt;
      saveDB();
      toast(`${oldName} No.${oldNo} → ${CAT[k].name} No.${numberOf(p, it)}`);
      return rerender();
    }
    st.y = window.scrollY;
    go('item', { id: p.id, cat: el.dataset.cat, iid });
  }
  drawList();

  // 필터
  $$('[data-c]', app).forEach(b => b.onclick = () => { st.cat = b.dataset.c; st.floor = ''; rerender(); });
  $('#fl', app).onchange = e => { st.floor = e.target.value; rerender(); };
  $('#stt', app).onchange = e => { st.status = e.target.value; rerender(); };
  $('#pho', app).onchange = e => { st.photo = e.target.value; rerender(); };
  // 검색: 목록만 다시 그려서 키보드가 닫히지 않게
  let t;
  const qi = $('#q', app);
  qi.oninput = () => { st.q = qi.value; clearTimeout(t); t = setTimeout(drawList, 200); };
  qi.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(t); drawList(); qi.blur(); } };
  $('#qclear', app).onclick = () => { st.q = ''; qi.value = ''; drawList(); };
  if (st.y && !ctx.restored) { ctx.restored = true; const y = st.y; st.y = 0; setTimeout(() => window.scrollTo(0, y), 0); }

  // 선택 모드
  if ($('#selbtn', app)) $('#selbtn', app).onclick = () => { st.sel = st.sel ? null : new Set(); rerender(); };
  if (!selMode) {
    $('#add', app).onclick = () => {
      if (st.cat) return go('floor', { id: p.id, cat: st.cat });
      openModal(`<h3>공종 선택</h3><div class="catgrid">${CATS.map(c => `<button class="card cat" style="--c:${c.color};min-height:72px;box-shadow:none;border:1.5px solid var(--line)" data-pick="${c.key}"><div class="cname">${c.name}</div></button>`).join('')}</div>`,
        el => $$('[data-pick]', el).forEach(b => b.onclick = () => { closeTopModal(); go('floor', { id: p.id, cat: b.dataset.pick }); }));
    };
    return;
  }
  const chosen = () => p.items.filter(i => st.sel.has(i.id));
  const finish = msg => { p.updatedAt = Date.now(); saveDB(); st.sel = null; toast(msg, 2600); rerender(); };
  $('#selall', app).onclick = () => {
    const all = list.length > 0 && list.every(i => st.sel.has(i.id));
    list.forEach(i => all ? st.sel.delete(i.id) : st.sel.add(i.id));
    $$('#lst .item').forEach(el => el.classList.toggle('selected', st.sel.has(el.dataset.iid)));
    updateSel();
  };
  $('#bcat', app).onclick = async () => {
    const its = chosen();
    if (!its.length) return;
    const cats = [...new Set(its.map(i => i.cat))];
    const k = await pickCategory(`${its.length}건 공종 변경`, cats.length === 1 ? cats[0] : '',
      `현재: ${cats.map(c => `${CAT[c].name} ${its.filter(i => i.cat === c).length}`).join(', ')}`);
    if (!k) return;
    const moving = its.filter(i => i.cat !== k);
    if (!moving.length) { toast(`이미 모두 ${CAT[k].name}입니다`); return; }
    if (!await confirmDialog('공종 일괄 변경', `${moving.length}건을 ${CAT[k].name}(으)로 옮길까요?\n옮긴 공종에서 번호가 등록 순서대로 다시 매겨집니다.`, '변경')) return;
    const now = Date.now();
    moving.forEach(i => { i.cat = k; i.updatedAt = now; });
    finish(`${moving.length}건 → ${CAT[k].name}`);
  };
  $('#bfloor', app).onclick = () => {
    const its = chosen();
    if (!its.length) return;
    const fls = [...new Set(its.map(i => i.floor))];
    const anyElev = its.some(i => i.cat === 'elev');
    openModal(`<h3>${its.length}건 층 변경</h3><p>현재: ${esc(fls.join(', '))}</p>${floorButtons(p, anyElev ? 'elev' : '', fls.length === 1 ? fls[0] : '')}`, el => {
      $$('[data-floor]', el).forEach(b => b.onclick = async () => {
        const v = await pickFloorValue(b);
        if (!v) return;
        closeTopModal();
        const moving = its.filter(i => i.floor !== v);
        if (!moving.length) { toast(`이미 모두 ${v}입니다`); return; }
        if (!await confirmDialog('층 일괄 변경', `${moving.length}건의 층을 ${v}(으)로 바꿀까요?`, '변경')) return;
        const now = Date.now();
        moving.forEach(i => { i.floor = v; i.updatedAt = now; });
        finish(`${moving.length}건 → ${v}`);
      });
    });
  };
}

// ======================================================================= 조치 검수
/** 검수 상태: todo(미검수) | ng(보완필요) | ok(확인완료) */
function stOf(i) { return i.check === 'ng' ? 'ng' : i.done ? 'ok' : 'todo'; }
const STN = { todo: '미검수', ng: '보완필요', ok: '확인완료' };
const AFTER_KEY = 'pl_after';

let REV = null;
function vReview(app) {
  const p = curProject();
  if (!p) {
    app.innerHTML = topbar('조치 검수', '', { backBtn: false }) + `<div class="page"><div class="empty"><div class="big">✅</div><p><b>먼저 현장을 등록하세요</b></p></div></div>`;
    return;
  }
  if (!REV || REV.pid !== p.id) REV = { pid: p.id, floor: '', cat: '', show: '', y: 0 };
  const st = REV;
  const order = [...elevUnits(p), ...floorsOf(p)];
  const fIdx = f => order.indexOf(f) + 1 || 999;
  const cIdx = i => CATS.findIndex(c => c.key === i.cat);
  const sorted = [...p.items].sort((a, b) => fIdx(a.floor) - fIdx(b.floor) || String(a.floor).localeCompare(String(b.floor)) || cIdx(a) - cIdx(b) || a.createdAt - b.createdAt);
  const scope = () => sorted.filter(i => !st.cat || i.cat === st.cat);
  if (st.floor && !scope().some(i => i.floor === st.floor)) st.floor = '';
  const list = scope().filter(i => (!st.floor || i.floor === st.floor) && (!st.show || stOf(i) === st.show));

  app.innerHTML = topbar('조치 검수', esc(p.name), { backBtn: false }) +
    `<div class="filters rvfilters" id="rvhead"></div>
    <div class="page" style="padding-top:12px">
      <div id="rvlist">${list.length ? listHtml(list) : ''}</div>
      ${list.length ? '' : `<div class="empty"><div class="big">${p.items.length ? '🎉' : '📋'}</div><p>${p.items.length ? (st.show === 'todo' ? '<b>이 조건의 미검수 하자가 없습니다</b>' : '조건에 맞는 하자가 없습니다') : '<b>기록된 하자가 없습니다</b>'}</p></div>`}
    </div>`;

  function listHtml(items) {
    let out = '', last = null;
    items.forEach(i => {
      if (!st.floor && i.floor !== last) {
        last = i.floor;
        const fs = scope().filter(x => x.floor === i.floor), ok = fs.filter(x => stOf(x) === 'ok').length;
        out += `<div class="rvsec" data-sec="${esc(i.floor)}"><b>${esc(i.floor)}</b><span>${ok}/${fs.length} 확인</span></div>`;
      }
      out += revCard(p, i);
    });
    return out;
  }

  const drawHead = () => {
    const sc = scope();
    const floors = [...new Set(sc.map(i => i.floor))];
    const inFloor = sc.filter(i => !st.floor || i.floor === st.floor);
    const cnt = k => inFloor.filter(i => stOf(i) === k).length;
    const ok = cnt('ok'), n = inFloor.length;
    $('#rvhead').innerHTML = `
      <div class="rvprog"><div class="t"><b>${st.floor ? esc(st.floor) : '전체'}${st.cat ? ' · ' + CAT[st.cat].name : ''}</b> 확인 <b style="color:var(--ok)">${ok}</b>/${n}${cnt('ng') ? ` · 보완 <b style="color:var(--accent-d)">${cnt('ng')}</b>` : ''}</div>
        <div class="progress"><i style="width:${n ? ok / n * 100 : 0}%"></i></div></div>
      <div class="chiprow"><button class="chip ${st.floor ? '' : 'on'}" data-fl="">전체층</button>${floors.map(f => {
        const fs = sc.filter(i => i.floor === f), fo = fs.filter(i => stOf(i) === 'ok').length;
        return `<button class="chip ${st.floor === f ? 'on' : ''} ${fo === fs.length ? 'alldone' : ''}" data-fl="${esc(f)}">${esc(f)} <small>${fo === fs.length ? '✓' : `${fo}/${fs.length}`}</small></button>`;
      }).join('')}</div>
      <div class="chiprow"><button class="chip sm ${st.cat ? '' : 'on'}" data-c="">전체 공종</button>${CATS.filter(c => p.items.some(i => i.cat === c.key)).map(c =>
        `<button class="chip sm ${st.cat === c.key ? 'on' : ''}" data-c="${c.key}" style="${st.cat === c.key ? `background:${c.color};border-color:${c.color}` : ''}">${c.name}</button>`).join('')}</div>
      <div class="seg">${[['', '전체', n], ['todo', '미검수', cnt('todo')], ['ng', '보완필요', cnt('ng')], ['ok', '확인완료', ok]].map(([k, t, c]) =>
        `<button class="${st.show === k ? 'on' : ''} s-${k || 'all'}" data-show="${k}">${t} <b>${c}</b></button>`).join('')}</div>`;
    $$('[data-fl]', app).forEach(b => b.onclick = () => { st.floor = b.dataset.fl; reset(); });
    $$('[data-c]', app).forEach(b => b.onclick = () => { st.cat = b.dataset.c; reset(); });
    $$('[data-show]', app).forEach(b => b.onclick = () => { st.show = b.dataset.show; reset(); });
    // 선택한 층 칩이 보이도록
    const on = $('#rvhead [data-fl].on'); if (on && on.scrollIntoView && st.floor) on.parentElement.scrollLeft = on.offsetLeft - 40;
  };
  const reset = () => { st.y = 0; render(); window.scrollTo(0, 0); };
  const redrawCard = iid => {
    const it = p.items.find(x => x.id === iid), el = $(`#rv-${iid}`);
    if (!it || !el) return;
    el.outerHTML = revCard(p, it);
    bind($(`#rv-${iid}`));
    const sec = $(`.rvsec[data-sec="${CSS.escape(it.floor)}"] span`);
    if (sec) { const fs = scope().filter(x => x.floor === it.floor); sec.textContent = `${fs.filter(x => stOf(x) === 'ok').length}/${fs.length} 확인`; }
    drawHead();
  };
  ctx.redrawCard = redrawCard;
  const touch = it => { it.updatedAt = Date.now(); p.updatedAt = it.updatedAt; saveDB(); };

  function bind(card) {
    const iid = card.dataset.iid, it = () => p.items.find(x => x.id === iid);
    $$('[data-g]', card).forEach(t => t.onclick = () => {
      const i = it();
      const all = [...orderedPhotos(i).map(x => ({ id: x.id, label: '지적 사진' })), ...(i.after || []).map(x => ({ id: x.id, label: '조치 사진' }))];
      gallery(all, +t.dataset.g, `${CAT[i.cat].name} No.${numberOf(p, i)} · ${i.floor} · ${i.location}`);
    });
    $('[data-a="ok"]', card).onclick = () => {
      const i = it();
      if (stOf(i) === 'ok') {
        i.done = false; i.check = ''; if (i.autoDate) { i.actionDate = ''; i.autoDate = false; }
        toast('확인 취소 · 미검수로 되돌림');
      } else {
        i.done = true; i.check = 'ok'; i.checkedAt = Date.now();
        if (!i.actionDate) { i.actionDate = today(); i.autoDate = true; }
        toast(`✓ No.${numberOf(p, i)} 확인완료`);
      }
      touch(i); redrawCard(iid);
    };
    $('[data-a="ng"]', card).onclick = () => {
      const i = it(), was = stOf(i) === 'ng';
      openModal(`<h3>보완 필요</h3><p>${esc(i.floor)} · ${esc(i.location)}\n${esc(i.issue)}</p>
        <div class="field"><label>보완 요청 내용 <small>선택 · 엑셀 조치내역 칸에 함께 기록</small></label>
        <textarea class="input" id="ngnote" rows="3" placeholder="예: 코킹 재시공 필요, 오염 제거 안 됨">${esc(i.checkNote || '')}</textarea>
        <div class="sugs">${['재시공 필요', '마감 불량', '오염 제거 필요', '미조치', '일부만 조치됨'].map(v => `<button class="chip" data-ngp="${v}">＋${v}</button>`).join('')}</div></div>
        <div class="acts">${was ? '<button class="btn ghost" id="ngclear">보완 해제</button>' : '<button class="btn ghost" id="ngcancel">취소</button>'}<button class="btn primary" id="ngsave">보완필요로 저장</button></div>`, el => {
        const ta = $('#ngnote', el);
        $$('[data-ngp]', el).forEach(b => b.onclick = () => { ta.value = ta.value.trim() ? ta.value.trim() + ', ' + b.dataset.ngp : b.dataset.ngp; });
        if ($('#ngcancel', el)) $('#ngcancel', el).onclick = () => closeTopModal();
        if ($('#ngclear', el)) $('#ngclear', el).onclick = () => {
          i.check = ''; closeTopModal(); touch(i); redrawCard(iid); toast('보완 해제 · 미검수로 되돌림');
        };
        $('#ngsave', el).onclick = () => {
          i.check = 'ng'; i.checkNote = ta.value.trim(); i.done = false; i.checkedAt = Date.now();
          if (i.autoDate) { i.actionDate = ''; i.autoDate = false; }
          closeTopModal(); touch(i); redrawCard(iid); toast(`No.${numberOf(p, i)} 보완필요`);
        };
      });
    };
    $('[data-a="cam"]', card).onclick = () => {
      try { localStorage.setItem(AFTER_KEY, JSON.stringify({ pid: p.id, iid })); } catch (e) { }
      if (N) N.takePhoto('a' + Date.now());
      else { const i = it(); (i.after = i.after || []).push({ id: 'mock' + Date.now(), w: 1600, h: 1200 }); localStorage.removeItem(AFTER_KEY); touch(i); redrawCard(iid); }
    };
    $('[data-a="edit"]', card).onclick = () => { st.y = window.scrollY; go('item', { id: p.id, cat: it().cat, iid }); };
  }
  drawHead();
  $$('#rvlist .rv').forEach(bind);
  if (st.y && !ctx.restored) { ctx.restored = true; const y = st.y; st.y = 0; setTimeout(() => window.scrollTo(0, y), 0); }
}

function revCard(p, i) {
  const c = CAT[i.cat], s = stOf(i);
  const before = orderedPhotos(i), after = i.after || [];
  const tiles = [...before.map((x, k) => ({ id: x.id, k, lb: '지적', cls: '' })), ...after.map((x, k) => ({ id: x.id, k: before.length + k, lb: '조치', cls: 'af' }))];
  const one = tiles.length === 1;
  const info = [i.action && `조치: ${esc(i.action)}`, i.company && `업체: ${esc(i.company)}`, i.actionDate && `일자: ${esc(i.actionDate)}`].filter(Boolean).join(' · ');
  return `<div class="card rv s-${s}" id="rv-${i.id}" data-iid="${i.id}" style="--c:${c.color}">
    <div class="rvtop"><span class="rvcat">${c.name}</span><span class="rvno">No.${numberOf(p, i)}</span>
      <span class="rvwhere">${esc(i.floor)} · ${esc(i.location)}${i.equipment ? ' · ' + esc(i.equipment) : ''}</span>
      <span class="rvst s-${s}">${s === 'ok' ? '✓ ' : s === 'ng' ? '! ' : ''}${STN[s]}</span></div>
    ${tiles.length ? `<div class="rvph ${one ? 'one' : ''}">${tiles.map(t => `<button class="rvimg ${t.cls}" data-g="${t.k}" style="background-image:url('${thumbUrl(t.id)}')"><span>${t.lb}</span></button>`).join('')}</div>` : `<div class="rvnoph">사진 없음</div>`}
    <div class="rvissue">${esc(i.issue) || '<span style="color:var(--ink3)">(내용 없음)</span>'}</div>
    ${info ? `<div class="rvinfo">${info}</div>` : ''}
    ${s === 'ng' && i.checkNote ? `<div class="rvnote"><b>보완 요청</b> ${esc(i.checkNote)}</div>` : ''}
    <div class="rvact">
      <button class="cam" data-a="cam">📷 조치사진${after.length ? ` <b>${after.length}</b>` : ''}</button>
      <button class="ng ${s === 'ng' ? 'on' : ''}" data-a="ng">보완필요</button>
      <button class="ok ${s === 'ok' ? 'on' : ''}" data-a="ok">${s === 'ok' ? '✓ 확인됨' : '✓ 확인'}</button>
    </div>
    <button class="rvedit" data-a="edit">상세 보기 · 수정 ›</button>
  </div>`;
}

/** 조치사진: 검수 화면에서 찍은 사진을 해당 하자에 붙임 (앱이 재시작돼도 유지) */
function attachAfterPhotos(arr) {
  let t = null;
  try { t = JSON.parse(localStorage.getItem(AFTER_KEY) || 'null'); } catch (e) { }
  const p = t && getProject(t.pid), it = p && p.items.find(x => x.id === t.iid);
  if (!it) return false;
  it.after = it.after || [];
  arr.forEach(x => it.after.push({ id: x.id, w: x.w, h: x.h }));
  it.updatedAt = Date.now(); p.updatedAt = it.updatedAt;
  saveDB();
  try { localStorage.removeItem(AFTER_KEY); } catch (e) { }
  const cur = stack[stack.length - 1];
  if (cur && cur.name === 'review' && ctx.redrawCard) ctx.redrawCard(it.id);
  toast(`조치사진 ${arr.length}장 추가 · No.${numberOf(p, it)}`);
  return true;
}

// ======================================================================= 사진 크게 보기 (넘기기 · 확대)
function gallery(list, start = 0, title = '') {
  if (!list.length) return;
  const d = document.createElement('div');
  d.className = 'gallery';
  d.innerHTML = `<div class="gtrack">${list.map(x => `<div class="gslide"><img src="${photoUrl(x.id)}" draggable="false" alt=""></div>`).join('')}</div>
    <div class="gbar"><div class="gt"><b class="glabel"></b><span>${esc(title)}</span></div><span class="gidx"></span><button class="iconbtn gclose" aria-label="닫기">✕</button></div>
    <div class="ghint">두 번 탭 / 두 손가락으로 확대</div>`;
  $('#modal-root').appendChild(d);
  const m = { el: d, onClose: null };
  modals.push(m);
  const track = $('.gtrack', d), imgs = $$('img', d);
  let idx = Math.max(0, Math.min(start, list.length - 1));
  const label = () => {
    $('.glabel', d).textContent = list[idx].label || '';
    $('.glabel', d).className = 'glabel ' + (list[idx].label === '조치 사진' ? 'af' : '');
    $('.gidx', d).textContent = list.length > 1 ? `${idx + 1} / ${list.length}` : '';
  };
  requestAnimationFrame(() => { track.scrollLeft = idx * track.clientWidth; label(); });
  label();
  $('.gclose', d).onclick = () => closeTopModal();
  setTimeout(() => { const h = $('.ghint', d); if (h) h.classList.add('off'); }, 1800);

  // 확대/이동
  let z = { s: 1, x: 0, y: 0 }, g = null, lastTap = 0;
  const cur = () => imgs[idx];
  const apply = () => {
    const im = cur();
    const maxX = Math.max(0, (im.clientWidth * z.s - track.clientWidth) / 2), maxY = Math.max(0, (im.clientHeight * z.s - track.clientHeight) / 2);
    z.x = Math.max(-maxX, Math.min(maxX, z.x)); z.y = Math.max(-maxY, Math.min(maxY, z.y));
    im.style.transform = z.s > 1 ? `translate(${z.x}px,${z.y}px) scale(${z.s})` : '';
    track.classList.toggle('zoomed', z.s > 1);
  };
  const resetZoom = () => { imgs.forEach(im => im.style.transform = ''); z = { s: 1, x: 0, y: 0 }; track.classList.remove('zoomed'); };
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  track.addEventListener('scroll', () => {
    if (z.s > 1) return;
    const k = Math.round(track.scrollLeft / track.clientWidth);
    if (k !== idx && k >= 0 && k < list.length) { idx = k; label(); }
  });
  track.addEventListener('touchstart', e => {
    const t = e.touches;
    if (t.length === 2) {
      e.preventDefault();
      g = { pinch: true, d: dist(t), s: z.s, x: z.x, y: z.y, mx: (t[0].clientX + t[1].clientX) / 2, my: (t[0].clientY + t[1].clientY) / 2 };
      track.classList.add('zoomed');
    } else if (t.length === 1) {
      const now = Date.now();
      if (now - lastTap < 280) {
        e.preventDefault();
        if (z.s > 1) resetZoom();
        else {
          const r = track.getBoundingClientRect();
          z.s = 2.5; z.x = -(t[0].clientX - r.left - r.width / 2) * 1.5; z.y = -(t[0].clientY - r.top - r.height / 2) * 1.5; apply();
        }
        lastTap = 0; g = null; return;
      }
      lastTap = now;
      g = z.s > 1 ? { pan: true, px: t[0].clientX, py: t[0].clientY, x: z.x, y: z.y } : null;
    }
  }, { passive: false });
  track.addEventListener('touchmove', e => {
    if (!g) return;
    const t = e.touches;
    if (g.pinch && t.length === 2) {
      e.preventDefault();
      const s = Math.max(1, Math.min(5, g.s * dist(t) / g.d));
      const mx = (t[0].clientX + t[1].clientX) / 2, my = (t[0].clientY + t[1].clientY) / 2;
      z.s = s; z.x = g.x * s / g.s + (mx - g.mx); z.y = g.y * s / g.s + (my - g.my); apply();
    } else if (g.pan && t.length === 1) {
      e.preventDefault();
      z.x = g.x + t[0].clientX - g.px; z.y = g.y + t[0].clientY - g.py; apply();
    }
  }, { passive: false });
  track.addEventListener('touchend', e => {
    if (e.touches.length) return;
    g = null;
    if (z.s < 1.05) resetZoom();
  });
}

// ======================================================================= 1단계: 층 선택
function floorButtons(p, cat, selected) {
  const counts = {};
  p.items.filter(i => i.cat === cat).forEach(i => counts[i.floor] = (counts[i.floor] || 0) + 1);
  const btn = f => `<button class="floorbtn ${f.startsWith('지하') ? 'basement' : ''} ${f === selected ? 'on' : ''}" data-floor="${esc(f)}">${esc(f)}${counts[f] ? `<span class="cnt">${counts[f]}건</span>` : ''}</button>`;
  const elev = cat === 'elev' ? elevUnits(p) : [];
  return (elev.length ? `<div class="section-title">승강기 호기</div><div class="floorgrid">${elev.map(btn).join('')}</div><div class="section-title">층</div>` : '') +
    `<div class="floorgrid">${floorsOf(p).map(btn).join('')}<button class="floorbtn" data-floor="" style="border-style:dashed;color:var(--ink2)">직접 입력</button></div>`;
}
async function pickFloorValue(el) {
  if (el.dataset.floor) return el.dataset.floor;
  return await promptDialog('층/위치 직접 입력', '예: PIT층, 3~5층, 6호기');
}
function vFloor(app, { id, cat }) {
  const p = getProject(id), c = CAT[cat];
  app.innerHTML = topbar(`<span class="catdot" style="background:${c.color}"></span>${c.name} · 하자 등록`, esc(p.name)) +
    `<div class="steps"><span class="on">① 층 선택</span><span>›</span><span>② 장소·문제점</span><span>›</span><span>③ 사진</span></div>
    <div class="page">${floorButtons(p, cat, ctx.sel)}</div>`;
  $$('[data-floor]', app).forEach(b => b.onclick = async () => {
    const f = await pickFloorValue(b);
    if (f) go('item', { id, cat, floor: f }, true);
  });
}

// ======================================================================= 2·3단계: 하자 입력
const DRAFT_KEY = 'pl_draft';
function saveDraft() {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ params: stack[stack.length - 1].params, f: ctx.f, newPhotos: ctx.newPhotos, removed: ctx.removed })); } catch (e) { }
}
function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (e) { } }
function discardDraftPhotos() { (ctx.newPhotos || []).forEach(id => N && N.deletePhoto(id)); }

function recentValues(p, key, prefer) {
  const items = [...p.items].sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
  const out = [];
  const push = v => { v = (v || '').trim(); if (v && !out.includes(v)) out.push(v); };
  if (prefer) items.filter(prefer).forEach(i => push(i[key]));
  items.forEach(i => push(i[key]));
  return out.slice(0, 10);
}

function vItem(app, params) {
  const { id, iid } = params;
  const p = getProject(id);
  const editing = iid ? p.items.find(i => i.id === iid) : null;
  if (!ctx.f) {
    if (params._restore) {
      ctx.f = params._restore.f; ctx.newPhotos = params._restore.newPhotos || []; ctx.removed = params._restore.removed || [];
      ctx.dirty = true;
      delete params._restore;
    } else {
      const src = editing || {};
      ctx.f = {
        floor: src.floor || params.floor || '', location: src.location || params.location || '', equipment: src.equipment || '',
        issue: src.issue || '', photos: JSON.parse(JSON.stringify(src.photos || [])),
        company: src.company || '', action: src.action || '', actionDate: src.actionDate || '', done: !!src.done,
        after: JSON.parse(JSON.stringify(src.after || [])), check: src.check || '', checkNote: src.checkNote || '',
        cat: src.cat || params.cat,
        xl: editing ? xlOf(editing) : [],
      };
      ctx.newPhotos = []; ctx.removed = [];
    }
  }
  const f = ctx.f;
  if (!Array.isArray(f.after)) f.after = [];
  if (!Array.isArray(f.xl)) { f.xl = []; fillXl(f); }
  if (!CAT[f.cat]) f.cat = editing ? editing.cat : params.cat;
  const cat = f.cat, c = CAT[cat];
  const catChanged = editing && editing.cat !== cat;
  const no = editing ? (catChanged ? numberIn(p, cat, editing) : numberOf(p, editing)) : itemsOf(p, cat).length + 1;
  const locs = recentValues(p, 'location', i => i.floor === f.floor);
  const eqs = recentValues(p, 'equipment', i => i.cat === cat);
  const showMore = editing && (f.company || f.action || f.actionDate || f.done || f.after.length || f.check);

  app.innerHTML = topbar(`${editing ? '하자 수정' : '하자 등록'} · No.${no}`, esc(p.name),
      { right: editing ? `<button class="iconbtn" id="del" aria-label="삭제">${ICON.trash}</button>` : '' }) +
    `<div class="ctxbar" style="--c:${c.color}"><button class="tag" id="chcat">${c.name} <span style="opacity:.75">▾</span></button>
      <button class="floor" id="chfloor">${esc(f.floor) || '층 선택'} <span style="color:var(--ink3)">▾</span></button>
      <span style="margin-left:auto;font-size:12px;color:var(--ink3);text-align:right">${catChanged ? `<b style="color:var(--accent)">${CAT[editing.cat].name} → ${c.name}</b><br>` : ''}${editing ? fmtTime(editing.createdAt) : ''}</span></div>
    <div class="page">
      <div class="field"><label>장소 <span class="req">필수</span></label>
        <input class="input" id="location" value="${esc(f.location)}" placeholder="예: 계단실1, 남자화장실, 기계실" autocomplete="off">
        ${locs.length ? `<div class="sugs">${locs.map(v => `<button class="chip" data-set="location" data-v="${esc(v)}">${esc(v)}</button>`).join('')}</div>` : ''}</div>
      <div class="field"><label>설비(장비)명 <small>선택</small></label>
        <input class="input" id="equipment" value="${esc(f.equipment)}" placeholder="예: 벽, 바닥, 스프링클러, FCU" autocomplete="off">
        ${eqs.length ? `<div class="sugs">${eqs.map(v => `<button class="chip" data-set="equipment" data-v="${esc(v)}">${esc(v)}</button>`).join('')}</div>` : ''}</div>
      <div class="field"><label>현황 및 문제점 <span class="req">필수</span></label>
        <textarea class="input" id="issue" rows="3" placeholder="예: 출입문 손잡이 불량">${esc(f.issue)}</textarea>
        <div class="sugs">${(PHRASES[cat] || []).map(v => `<button class="chip" data-add="${esc(v)}">＋${esc(v)}</button>`).join('')}</div></div>
      <div class="field"><label>현장 사진 <small>초록 <b style="color:var(--ok)">엑셀</b> 2장이 엑셀에 들어갑니다 · 눌러서 변경</small></label>
        <div class="photobtns"><button class="btn cam" id="cam">📷 사진 촬영</button><button class="btn" id="gal">🖼 앨범</button></div>
        <div class="photos" id="photos"></div></div>
      <details class="more" ${showMore ? 'open' : ''}><summary>조치 정보 (업체 · 조치내역 · 조치사진 · 완료)</summary>
        <div class="field"><label>업체명</label><input class="input" id="company" value="${esc(f.company)}" placeholder="예: 영강, 직영"></div>
        <div class="field"><label>조치 내역</label><textarea class="input" id="action" rows="2" placeholder="예: 손보기 작업 완료">${esc(f.action)}</textarea></div>
        <div class="field"><label>조치일자</label><input class="input" id="actionDate" value="${esc(f.actionDate)}" placeholder="예: 2026-11-20 / 6월 8일 완료 예정"></div>
        <div class="field"><label>조치 사진 <small>앞의 2장이 엑셀 조치사진 칸에 들어갑니다</small></label>
          <div class="photobtns"><button class="btn" id="acam">📷 조치사진 촬영</button><button class="btn" id="agal">🖼 앨범</button></div>
          <div class="photos" id="aphotos"></div></div>
        ${f.check === 'ng' ? `<div class="field"><label>보완 요청 <small>검수에서 보완필요로 표시됨</small></label><textarea class="input" id="checkNote" rows="2">${esc(f.checkNote)}</textarea></div>` : ''}
        <label class="check"><input type="checkbox" id="done" ${f.done ? 'checked' : ''}> 조치 완료</label>
      </details>
    </div>
    <div class="bottombar">
      ${editing ? `<button class="btn primary" id="save">저장</button>` :
        `<button class="btn ghost" id="save" style="flex:.8">저장</button><button class="btn primary" id="savenext">저장 후 다음 ›</button>`}
    </div>`;

  const renderPhotos = () => {
    $('#photos').innerHTML = f.photos.map((ph, i) => {
      const k = f.xl.indexOf(ph.id);
      return `<div class="ph ${k >= 0 ? 'inxl' : ''}" data-pid="${ph.id}" style="background-image:url('${thumbUrl(ph.id)}')">
      <span class="num">${i + 1}</span><button class="del" data-pdel="${ph.id}">×</button>
      <button class="xlbtn ${k >= 0 ? 'on' : ''}" data-xl="${ph.id}">${k >= 0 ? `✓ 엑셀 사진${k + 1}` : '＋ 엑셀'}</button></div>`;
    }).join('');
    $$('#photos .ph').forEach((el, k) => el.onclick = e => { if (!e.target.closest('.del') && !e.target.closest('.xlbtn')) gallery(f.photos.map(x => ({ id: x.id, label: '지적 사진' })), k); });
    $$('[data-xl]').forEach(b => b.onclick = e => {
      e.stopPropagation();
      const pid = b.dataset.xl;
      if (f.xl.includes(pid)) f.xl = f.xl.filter(x => x !== pid);
      else if (f.xl.length >= 2) { toast('엑셀 사진은 2장까지예요.\n먼저 다른 사진의 ✓ 엑셀을 눌러 해제하세요', 2800); return; }
      else f.xl.push(pid);
      ctx.dirty = true; saveDraft(); renderPhotos();
    });
    $$('#photos [data-pdel]').forEach(b => b.onclick = async e => {
      e.stopPropagation();
      if (!await confirmDialog('사진 삭제', '이 사진을 삭제할까요?', '삭제', true)) return;
      const pid = b.dataset.pdel;
      f.photos = f.photos.filter(x => x.id !== pid);
      if (ctx.newPhotos.includes(pid)) { ctx.newPhotos = ctx.newPhotos.filter(x => x !== pid); N && N.deletePhoto(pid); }
      else ctx.removed.push(pid);
      if (f.xl.includes(pid)) { f.xl = f.xl.filter(x => x !== pid); fillXl(f); }
      ctx.dirty = true; saveDraft(); renderPhotos();
    });
  };
  const renderAfter = () => {
    $('#aphotos').innerHTML = f.after.map((ph, i) => `<div class="ph ${i < 2 ? 'inxl af' : ''}" data-pid="${ph.id}" style="background-image:url('${thumbUrl(ph.id)}')">
      <span class="num">${i + 1}</span><button class="del" data-adel="${ph.id}">×</button>${i < 2 ? `<span class="xlbtn on af">엑셀 조치사진${i + 1}</span>` : ''}</div>`).join('');
    $$('#aphotos .ph').forEach((el, k) => el.onclick = e => { if (!e.target.closest('.del')) gallery(f.after.map(x => ({ id: x.id, label: '조치 사진' })), k); });
    $$('[data-adel]').forEach(b => b.onclick = async e => {
      e.stopPropagation();
      if (!await confirmDialog('조치사진 삭제', '이 사진을 삭제할까요?', '삭제', true)) return;
      const pid = b.dataset.adel;
      f.after = f.after.filter(x => x.id !== pid);
      if (ctx.newPhotos.includes(pid)) { ctx.newPhotos = ctx.newPhotos.filter(x => x !== pid); N && N.deletePhoto(pid); }
      else ctx.removed.push(pid);
      ctx.dirty = true; saveDraft(); renderAfter();
    });
  };
  renderPhotos();
  renderAfter();
  ctx.renderPhotos = () => { renderPhotos(); renderAfter(); };

  ['location', 'equipment', 'issue', 'company', 'action', 'actionDate', 'checkNote'].forEach(k => {
    if ($('#' + k)) $('#' + k).addEventListener('input', e => { f[k] = e.target.value; ctx.dirty = true; saveDraft(); });
  });
  $('#done').onchange = e => { f.done = e.target.checked; ctx.dirty = true; saveDraft(); };
  $$('[data-set]', app).forEach(b => b.onclick = () => {
    const k = b.dataset.set; f[k] = b.dataset.v; $('#' + k).value = f[k]; ctx.dirty = true; saveDraft();
  });
  $$('[data-add]', app).forEach(b => b.onclick = () => {
    const t = $('#issue'); const v = b.dataset.add;
    f.issue = f.issue.trim() ? f.issue.replace(/\s+$/, '') + (/[\n,]$/.test(f.issue.trim()) ? ' ' : ', ') + v : v;
    t.value = f.issue; ctx.dirty = true; saveDraft();
  });
  $('#chfloor').onclick = () => {
    openModal(`<h3>층 변경</h3>${floorButtons(p, cat, f.floor)}`, el => {
      $$('[data-floor]', el).forEach(b => b.onclick = async () => {
        const v = await pickFloorValue(b);
        if (!v) return;
        closeTopModal();
        f.floor = v; ctx.dirty = true; saveDraft();
        $('#chfloor').firstChild.textContent = v + ' ';
      });
    });
  };
  $('#chcat').onclick = async () => {
    const k = await pickCategory('공종 변경', f.cat, editing ? '저장하면 선택한 공종 목록으로 옮겨지고 번호가 다시 매겨집니다.' : '');
    if (!k || k === f.cat) return;
    f.cat = k; ctx.dirty = true;
    stack[stack.length - 1].params.cat = k;
    saveDraft();
    const y = window.scrollY; render(); window.scrollTo(0, y);
    toast(`공종: ${CAT[k].name}`);
  };
  const reqId = 'r' + Date.now();
  ctx.reqId = reqId;
  const shoot = (dest, gal) => {
    f._dest = dest; saveDraft();
    try { localStorage.removeItem(AFTER_KEY); } catch (e) { }
    if (N) gal ? N.pickPhotos(reqId) : N.takePhoto(reqId); else mockPhoto();
  };
  $('#cam').onclick = () => shoot('photos', false);
  $('#gal').onclick = () => shoot('photos', true);
  $('#acam').onclick = () => shoot('after', false);
  $('#agal').onclick = () => shoot('after', true);

  const doSave = next => {
    if (!f.floor) { toast('층을 선택하세요'); return; }
    if (!f.location.trim()) { toast('장소를 입력하세요'); $('#location').focus(); return; }
    if (!f.issue.trim()) { toast('현황 및 문제점을 입력하세요'); $('#issue').focus(); return; }
    const now = Date.now();
    const data = {
      floor: f.floor.trim(), location: f.location.trim(), equipment: f.equipment.trim(), issue: f.issue.trim(), photos: f.photos,
      company: f.company.trim(), action: f.action.trim(), actionDate: f.actionDate.trim(), done: f.done, updatedAt: now, cat,
      after: f.after, checkNote: (f.checkNote || '').trim(),
      check: f.done ? (f.check === 'ng' || f.check === 'ok' ? 'ok' : f.check) : (f.check === 'ok' ? '' : f.check), xl: f.xl.filter(x => f.photos.some(ph => ph.id === x)).slice(0, 2),
    };
    if (editing) Object.assign(editing, data);
    else p.items.push(Object.assign({ id: uid(), createdAt: now }, data));
    ctx.removed.forEach(pid => N && N.deletePhoto(pid));
    p.updatedAt = now;
    saveDB();
    clearDraft();
    ctx.dirty = false;
    if (next) {
      toast(`No.${no} 저장됨 · 같은 층/장소로 계속`);
      go('item', { id, cat, floor: data.floor, location: data.location }, true);
    } else {
      toast(editing ? (catChanged ? `${c.name} No.${no}(으)로 이동되었습니다` : '수정되었습니다') : `${c.name} No.${no} 저장되었습니다`);
      stack.pop(); ctx = {}; render();
    }
  };
  $('#save').onclick = () => doSave(false);
  if (!editing) $('#savenext').onclick = () => doSave(true);
  if (editing) $('#del').onclick = async () => {
    if (!await confirmDialog('하자 삭제', `No.${no} 항목과 사진을 삭제할까요?\n(이후 번호가 하나씩 당겨집니다)`, '삭제', true)) return;
    [...(editing.photos || []), ...(editing.after || [])].map(x => x.id).concat(ctx.newPhotos).forEach(pid => N && N.deletePhoto(pid));
    p.items = p.items.filter(i => i !== editing);
    p.updatedAt = Date.now();
    saveDB(); clearDraft(); ctx.dirty = false;
    stack.pop(); ctx = {}; render();
    toast('삭제되었습니다');
  };
}

// 네이티브에서 사진 처리 완료 알림
window.onNativePhotos = function () {
  if (!N) return;
  let arr = [];
  try { arr = JSON.parse(N.takePendingPhotos() || '[]'); } catch (e) { }
  const cur = stack[stack.length - 1];
  if (!arr.length) return;
  if (!cur || cur.name !== 'item' || !ctx.f) {
    if (!attachAfterPhotos(arr)) arr.forEach(x => N.deletePhoto(x.id));
    return;
  }
  const after = ctx.f._dest === 'after';
  arr.forEach(x => { (after ? ctx.f.after : ctx.f.photos).push({ id: x.id, w: x.w, h: x.h }); ctx.newPhotos.push(x.id); });
  if (!after) fillXl(ctx.f);
  ctx.dirty = true;
  saveDraft();
  if (ctx.renderPhotos) ctx.renderPhotos();
  toast(`${after ? '조치사진' : '사진'} ${arr.length}장 추가됨`);
};
window.onPhotoBusy = function (on) { $('#busy').classList.toggle('hidden', !on); };

// 브라우저 미리보기용 가짜 사진
function mockPhoto() {
  const id = 'mock' + Date.now();
  if (ctx.f._dest === 'after') ctx.f.after.push({ id, w: 1600, h: 1200 }); else { ctx.f.photos.push({ id, w: 1600, h: 1200 }); fillXl(ctx.f); }
  ctx.newPhotos.push(id); ctx.dirty = true; ctx.renderPhotos();
}

// ======================================================================= 내보내기
function vExport(app, { id }) {
  const p = getProject(id);
  if (!ctx.o) {
    const has = CATS.filter(c => p.items.some(i => i.cat === c.key)).map(c => c.key);
    ctx.o = { excel: true, photoMode: DB.settings.photoMode || 'with', xlq: DB.settings.excelQuality || 'std', pmode: DB.settings.portraitMode || 'fit', cats: has.length ? has : CATS.map(c => c.key) };
  }
  const o = ctx.o;
  const nPhotos = p.items.filter(i => o.cats.includes(i.cat)).reduce((s, i) => s + (i.photos || []).length + (i.after || []).length, 0);
  const nItems = p.items.filter(i => o.cats.includes(i.cat)).length;
  const nXl = p.items.filter(i => o.cats.includes(i.cat)).reduce((s, i) => s + xlOf(i).length + Math.min(2, (i.after || []).length), 0);
  const estMB = q => Math.max(0.1, (nXl * XLQ[q].kb + 30) / 1024).toFixed(1);
  const radio = (v, t, d) => `<label class="opt"><input type="radio" name="pm" value="${v}" ${o.photoMode === v ? 'checked' : ''}><div><div class="t">${t}</div><div class="d">${d}</div></div></label>`;
  app.innerHTML = topbar('내보내기', esc(p.name)) +
    `<div class="page">
      <div class="section-title">엑셀 파일</div>
      <div class="card"><label class="opt"><input type="checkbox" id="excel" ${o.excel ? 'checked' : ''}>
        <div><div class="t">PUNCH LIST 엑셀 (.xlsx)</div><div class="d">집계표 + 공종별 시트, 선택한 엑셀 사진 2장 삽입</div></div></label>
        <div class="xlq ${o.excel ? '' : 'hidden'}" id="xlqbox"><div class="t" style="font-size:13px;color:var(--ink2);margin-bottom:6px">엑셀 사진 화질 · 엑셀 사진 ${nXl}장</div>
        ${Object.keys(XLQ).map(k => `<label class="opt sub"><input type="radio" name="xlq" value="${k}" ${o.xlq === k ? 'checked' : ''}>
          <div style="flex:1"><div class="t">${XLQ[k].name}</div><div class="d">${XLQ[k].desc}</div></div><div class="est">약 ${estMB(k)}MB</div></label>`).join('')}
        <div class="t" style="font-size:13px;color:var(--ink2);margin:8px 0 6px">세로 사진 (가로 사진은 칸에 꽉 차게 들어갑니다)</div>
        <label class="opt sub"><input type="radio" name="pmode" value="fit" ${o.pmode === 'fit' ? 'checked' : ''}>
          <div><div class="t">전체 보이기 (추천)</div><div class="d">사진이 잘리지 않고 좌우에 여백</div></div></label>
        <label class="opt sub"><input type="radio" name="pmode" value="crop" ${o.pmode === 'crop' ? 'checked' : ''}>
          <div><div class="t">잘라서 칸 채우기</div><div class="d">가운데 부분만 보이게 위아래를 자름 · 엑셀 [그림 서식 → 자르기]로 다시 늘릴 수 있음</div></div></label>
        </div></div>
      <div class="section-title">사진 파일 저장 방식</div>
      <div class="card">
        ${radio('with', '워터마크 있음', '사진 하단에 건물 / 층 / 위치 / 문제점 / 일시 표시')}
        ${radio('without', '워터마크 없음', '깨끗한 사진 그대로 저장')}
        ${radio('both', '둘 다', '워터마크 · 원본 폴더로 나눠 저장')}
        ${radio('none', '사진 저장 안 함', '엑셀만 만들기')}
      </div>
      <div id="pvwrap"></div>
      <div class="section-title">공종 선택</div>
      <div class="card togglerow">${CATS.map(c => {
        const n = p.items.filter(i => i.cat === c.key).length;
        return `<button class="chip ${o.cats.includes(c.key) ? 'on' : ''}" data-c="${c.key}">${o.cats.includes(c.key) ? '✓ ' : ''}${c.name} ${n}</button>`;
      }).join('')}</div>
      <p class="note" style="margin:12px 4px">선택: 하자 ${nItems}건 · 사진 ${nPhotos}장<br>
      휴대폰 저장 위치 — 엑셀: <b>다운로드/PunchList</b>, 사진: <b>사진(Pictures)/PunchList/건물명_날짜/공종</b></p>
    </div>
    <div class="bottombar"><button class="btn dark" id="share">${ICON.share}<span>공유</span></button><button class="btn primary" id="savebtn" style="flex:1.4">📥 휴대폰에 저장</button></div>`;

  $('#excel').onchange = e => { o.excel = e.target.checked; $('#xlqbox').classList.toggle('hidden', !o.excel); };
  $$('input[name=xlq]', app).forEach(r => r.onchange = () => { o.xlq = r.value; DB.settings.excelQuality = r.value; saveDB(); });
  $$('input[name=pmode]', app).forEach(r => r.onchange = () => { o.pmode = r.value; DB.settings.portraitMode = r.value; saveDB(); });
  $$('input[name=pm]', app).forEach(r => r.onchange = () => { o.photoMode = r.value; DB.settings.photoMode = r.value; saveDB(); showPreview(); });
  $$('[data-c]', app).forEach(b => b.onclick = () => {
    const k = b.dataset.c;
    o.cats = o.cats.includes(k) ? o.cats.filter(x => x !== k) : [...o.cats, k];
    render();
  });

  const firstWithPhoto = () => {
    for (const c of CATS) {
      if (!o.cats.includes(c.key)) continue;
      const it = itemsOf(p, c.key).find(i => (i.photos || []).length);
      if (it) return it;
    }
    return null;
  };
  function showPreview() {
    const w = $('#pvwrap');
    if (!(o.photoMode === 'with' || o.photoMode === 'both')) { w.innerHTML = ''; return; }
    const it = firstWithPhoto();
    if (!it) { w.innerHTML = ''; return; }
    w.innerHTML = `<div class="section-title">워터마크 미리보기</div><div class="card" style="padding:10px"><button class="btn block sm" id="pvbtn">미리보기 만들기</button><div id="pv"></div></div>`;
    $('#pvbtn').onclick = () => {
      if (!N) { $('#pv').innerHTML = '<p class="note">앱에서만 미리보기가 가능합니다</p>'; return; }
      $('#pvbtn').textContent = '만드는 중…';
      setTimeout(() => {
        const url = N.watermarkPreview(JSON.stringify({
          photoId: it.photos[0].id, building: p.name, floor: it.floor, location: it.location, category: CAT[it.cat].name,
          equipment: it.equipment, issue: it.issue, date: fmtTime(it.createdAt), no: numberOf(p, it),
        }));
        $('#pvbtn').remove();
        $('#pv').innerHTML = url ? `<img class="preview" src="${url}">` : '<p class="note">미리보기를 만들 수 없습니다</p>';
      }, 30);
    };
  }
  showPreview();

  const run = target => {
    if (!o.excel && o.photoMode === 'none') { toast('엑셀 또는 사진 중 하나는 선택하세요'); return; }
    if (!o.cats.length) { toast('공종을 하나 이상 선택하세요'); return; }
    const payload = {
      target, excel: o.excel, photoMode: o.photoMode, excelQuality: o.xlq, portraitMode: o.pmode,
      project: { name: p.name, date: p.date, inspector: p.inspector },
      cats: CATS.filter(c => o.cats.includes(c.key)).map(c => ({
        key: c.key, name: c.name, title: c.title, summary: c.summary,
        items: itemsOf(p, c.key).map((i, idx) => ({
          no: idx + 1, floor: i.floor, location: i.location, equipment: i.equipment, issue: i.issue,
          action: i.action, company: i.company, actionDate: i.actionDate, done: !!i.done, check: i.check || '', checkNote: i.checkNote || '',
          createdAt: fmtTime(i.createdAt), photos: (i.photos || []).map(x => x.id), xl: xlOf(i), after: (i.after || []).map(x => x.id),
        })),
      })),
    };
    openModal(`<h3>${target === 'share' ? '공유 파일 만드는 중' : '저장 중'}</h3><div class="pbar"><i id="pb" style="width:0%"></i></div><div class="pmsg" id="pm">준비 중…</div>`,
      el => { el.parentElement.dataset.locked = '1'; });
    if (N) N.exportProject(JSON.stringify(payload));
    else setTimeout(() => window.onExportDone({ ok: true, saved: ['(브라우저 미리보기 — 실제 저장은 앱에서)'], shared: false }), 400);
  };
  $('#savebtn').onclick = () => run('save');
  $('#share').onclick = () => run('share');
}
window.onExportProgress = function (msg, pct) {
  const pb = $('#pb'), pm = $('#pm');
  if (pb) pb.style.width = pct + '%';
  if (pm) pm.textContent = msg;
};
window.onExportDone = function (r) {
  const m = modals[modals.length - 1];
  if (m) { delete m.el.dataset.locked; closeTopModal(); }
  if (!r.ok) {
    openModal(`<h3>내보내기 실패</h3><p>${esc(r.error || '알 수 없는 오류')}</p><div class="acts"><button class="btn dark" onclick="closeTopModal()">닫기</button></div>`);
    return;
  }
  if (r.shared && !(r.saved || []).length) return; // 공유 창이 바로 뜸
  openModal(`<h3>✅ 저장 완료</h3><ul class="result">${(r.saved || []).map(s => `<li>${esc(s)}</li>`).join('')}</ul>
    <p class="note">파일 관리자(내 파일) 앱의 다운로드 / 사진 폴더에서 확인할 수 있습니다.</p>
    <div class="acts"><button class="btn dark" onclick="closeTopModal()">확인</button></div>`);
};

// ======================================================================= 설정
function vSettings(app) {
  let info = { photos: 0, mb: 0 };
  try { if (N) info = JSON.parse(N.storageInfo()); } catch (e) { }
  const nItems = DB.projects.reduce((s, p) => s + p.items.length, 0);
  app.innerHTML = topbar('설정', '', { backBtn: false }) +
    `<div class="page">
      <div class="section-title">데이터 백업 (현장·하자·사진 전체)</div>
      <div class="card" style="padding:14px">
        <p class="note" style="margin:0 0 12px">현장 ${DB.projects.length}곳 · 하자 ${nItems}건 · 사진 ${info.photos}장 (${info.mb}MB)<br>
        백업 ZIP 파일로 다른 휴대폰에 옮기거나, 앱 삭제·초기화 전에 보관할 수 있습니다.</p>
        <div class="row" style="margin-bottom:10px"><button class="btn primary" id="bsave">📥 백업 저장</button><button class="btn dark" id="bshare">${ICON.share}<span>백업 공유</span></button></div>
        <button class="btn ghost block" id="bload">📂 백업 불러오기</button>
      </div>
      <div class="section-title">데이터 초기화</div>
      <div class="card" style="padding:14px">
        <p class="note" style="margin:0 0 12px">모든 현장, 하자 기록, 사진을 삭제합니다. 되돌릴 수 없으니 먼저 백업하세요.<br>(이미 휴대폰 다운로드·사진 폴더에 내보낸 파일은 지워지지 않습니다)</p>
        <button class="btn danger block" id="reset">${ICON.trash}<span>데이터 초기화</span></button>
      </div>
      <div class="section-title">앱 정보</div>
      <div class="card" style="padding:14px">
        <p class="note" style="margin:0;color:var(--ink2)"><b>펀치리스트 ${N && N.version ? 'v' + esc(N.version()) : ''}</b><br>
        건축 · 기계 · 전기 · 소방 · 승강기 · 안전(공통) 하자를 기록하고 PUNCH LIST 엑셀(사진 포함)과 사진 파일로 내보냅니다.<br>
        데이터는 이 휴대폰 안에만 저장됩니다.</p>
      </div>
    </div>`;
  const backup = target => {
    if (!N) { toast('앱에서만 가능합니다'); return; }
    openModal(`<h3>백업 ${target === 'share' ? '파일 만드는 중' : '저장 중'}</h3><div class="pbar"><i id="pb" style="width:0%"></i></div><div class="pmsg" id="pm">준비 중…</div>`,
      el => { el.parentElement.dataset.locked = '1'; });
    N.exportBackup(JSON.stringify(DB), target);
  };
  $('#bsave', app).onclick = () => backup('save');
  $('#bshare', app).onclick = () => backup('share');
  $('#bload', app).onclick = async () => {
    if (!N) { toast('앱에서만 가능합니다'); return; }
    if (DB.projects.length && !await confirmDialog('백업 불러오기', '현재 앱의 모든 데이터가 백업 파일 내용으로 바뀝니다.\n계속할까요?', '파일 선택')) return;
    N.importBackup();
  };
  $('#reset', app).onclick = async () => {
    if (!await confirmDialog('데이터 초기화', `현장 ${DB.projects.length}곳, 하자 ${nItems}건, 사진 ${info.photos}장이 모두 삭제됩니다.\n되돌릴 수 없습니다.`, '계속', true)) return;
    const v = await promptDialog('확인을 위해 "초기화"를 입력하세요', '초기화');
    if (v !== '초기화') { if (v !== null) toast('입력이 일치하지 않아 취소했습니다'); return; }
    if (N) N.resetAll();
    DB = { version: 1, projects: [], settings: { photoMode: DB.settings.photoMode || 'with', seededW4: true } };
    saveDB();
    clearDraft();
    setTab('home');
    toast('초기화되었습니다');
  };
}
window.onBackupImported = function (r) {
  if (!r) return;
  if (!r.ok) {
    openModal(`<h3>불러오기 실패</h3><p>${esc(r.error || '알 수 없는 오류')}</p><div class="acts"><button class="btn dark" onclick="closeTopModal()">닫기</button></div>`);
    return;
  }
  try {
    const d = JSON.parse(r.data);
    if (!d || !Array.isArray(d.projects)) throw new Error('형식 오류');
    DB = Object.assign({ settings: {} }, d);
    DB.settings.seededW4 = true;
    saveDB();
    const keep = [];
    DB.projects.forEach(p => p.items.forEach(i => [...(i.photos || []), ...(i.after || [])].forEach(ph => keep.push(ph.id))));
    if (N) N.cleanupPhotos(JSON.stringify(keep));
    clearDraft();
    setTab('home');
    const n = DB.projects.reduce((s, p) => s + p.items.length, 0);
    openModal(`<h3>✅ 불러오기 완료</h3><p>현장 ${DB.projects.length}곳 · 하자 ${n}건 · 사진 ${r.photos}장</p><div class="acts"><button class="btn dark" onclick="closeTopModal()">확인</button></div>`);
  } catch (e) {
    openModal(`<h3>불러오기 실패</h3><p>백업 파일을 읽을 수 없습니다.</p><div class="acts"><button class="btn dark" onclick="closeTopModal()">닫기</button></div>`);
  }
};

// 기본 현장: 무신사 W4 (지하1층 ~ 지상7층, 옥상) — 최초 1회만 생성
function seedDefaults() {
  if (DB.settings.seededW4) return;
  DB.settings.seededW4 = true;
  if (!DB.projects.some(p => p.name === '무신사 W4')) {
    DB.projects.push({
      id: uid(), name: '무신사 W4', date: today(), inspector: '', items: [],
      floorCfg: { b: 1, n: 7, r: 0, roof: true, all: true, ext: false, elev: 0, custom: [] },
      createdAt: Date.now(), updatedAt: Date.now(),
    });
  }
  saveDB();
}

// ======================================================================= 시작
function start() {
  loadDB();
  seedDefaults();
  stack = [{ name: 'dash', params: {} }];
  // 작성 중이던 하자(카메라 촬영 중 앱이 종료된 경우 등) 복원
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (d && d.params && getProject(d.params.id) && CAT[d.params.cat]) {
      DB.settings.currentId = d.params.id;
      stack.push({ name: 'list', params: { id: d.params.id, cat: d.params.cat } });
      stack.push({ name: 'item', params: Object.assign({}, d.params, { _restore: d }) });
    }
  } catch (e) { }
  render();
  if (N) setTimeout(window.onNativePhotos, 300);
}
start();
