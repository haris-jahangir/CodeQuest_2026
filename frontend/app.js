/* ReportFix frontend: plain JS, no build step.
   All server/user text is inserted with textContent (never innerHTML). innerHTML is only used for our own constant SVG icon paths. */
const $ = (s) => document.querySelector(s);
const st = {
  me: localStorage.getItem('rf_user') || 'student_ali', users: [], tab: null, draft: '', result: null, preview: null,
  busy: false, autorefresh: false, open: new Set(), f: { q: '', dept: '', pri: '', status: '' }, lastKey: '', tests: null, testsRunning: false,
};
const DEPTS = ['EE', 'CSE', 'IS', 'Library', 'Cafeteria', 'Labs'];
const PRI = { 1: 'Critical', 2: 'High', 3: 'Normal', 4: 'Minor' };

/* ---------- DOM helpers ---------- */
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v);
  }
  for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const ICONS = {
  report: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  board: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  trending: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
  plususer: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  chevron: '<polyline points="6 9 12 15 18 9"/>',
  updown: '<polyline points="7 15 12 20 17 15"/><polyline points="7 9 12 4 17 9"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  sidebar: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/>',
  menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
  cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>',
  sparkle: '<path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/>',
  msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
};
function icon(name, size = 18) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'ic' })) s.setAttribute(k, v);
  s.innerHTML = ICONS[name] || '';
  return s;
}

/* ---------- API ---------- */
async function api(method, path, body) {
  const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json', 'X-User-Id': st.me }, body: body ? JSON.stringify(body) : undefined });
  let j = {};
  try { j = await r.json(); } catch (e) { /* ignore */ }
  if (!r.ok) {
    const msg = j.error || (typeof j.detail === 'string' ? j.detail : Array.isArray(j.detail) ? j.detail.map((d) => d.msg).join('; ') : null) || ('Request failed (HTTP ' + r.status + ')');
    const err = new Error(msg); err.status = r.status; throw err;
  }
  if (method === 'GET' && st.recording) st.recording.push(JSON.stringify(j));
  return j;
}

/* ---------- feedback ---------- */
function toast(msg, bad) {
  const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, icon(bad ? 'alert' : 'check', 17), h('span', {}, msg));
  $('#toasts').append(t); setTimeout(() => { t.style.transition = 'opacity .25s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 260); }, 3400);
}
function modal(title, text, { ok = 'Confirm', danger = false, cancel = 'Cancel', body = null } = {}) {
  return new Promise((resolve) => {
    const close = (v) => { bg.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') close(false); };
    const okBtn = h('button', { class: 'btn ' + (danger ? 'danger-solid' : 'primary'), onclick: () => close(true) }, ok);
    const bg = h('div', { class: 'modal-bg', onclick: (e) => { if (e.target === bg) close(false); } },
      h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, h('h3', {}, title), text ? h('p', {}, text) : null, body,
        h('div', { class: 'row' }, cancel ? h('button', { class: 'btn', onclick: () => close(false) }, cancel) : null, okBtn)));
    document.body.append(bg); document.addEventListener('keydown', onKey); okBtn.focus();
  });
}
async function guard(fn) {
  try { await fn(); } catch (e) { toast(e.message, true); if (e.status === 401) st.me = (st.users[0] || {}).id || 's1'; }
  await refresh();
}

/* ---------- formatting ---------- */
const fmtTime = (ts) => new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const fmtFull = (ts) => new Date(ts * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
function ago(ts) {
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago'; return Math.floor(s / 86400) + 'd ago';
}
const meUser = () => st.users.find((u) => u.id === st.me) || {};
const cleanName = (n) => String(n || '').replace(/\s*\(.*\)\s*$/, '');
const initials = (n) => cleanName(n).split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const AV_COLORS = ['#262626', '#404040', '#525252', '#737373'];
function avatar(u, size = 32) {
  let x = 0; for (const c of String(u.id || u.name)) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return h('div', { class: 'avatar', style: { background: AV_COLORS[x % AV_COLORS.length], width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.38) + 'px' } }, initials(u.name));
}
const roleLabel = (u) => u.role === 'staff' ? (u.dept || '') + ' staff' : u.role === 'admin' ? 'Administrator' : 'Student';
const statusKey = (s) => String(s || '').replace(/\(.*\)/, '').replace(/[^A-Za-z]/g, '');

/* ---------- navigation ---------- */
const TABS = {
  student: [['Report', 'report'], ['My issues', 'inbox'], ['Board', 'board'], ['My trust', 'shield']],
  staff: [['Queue', 'list']],
  admin: [['Dashboard', 'grid'], ['Welfare', 'lock'], ['Students & trust', 'users'], ['Audit log', 'file'], ['Attack tests', 'zap'], ['System health', 'activity']],
};

async function loadUsers() {
  st.users = (await api('GET', '/api/users')).users;
  // The API returns 'admin' and 'admin_user' as the same person; show one.
  const seen = new Set(); st.users = st.users.filter((u) => { const k = u.role === 'admin' ? 'admin:' + u.name : u.id; if (seen.has(k)) return false; seen.add(k); return true; });
  if (!st.users.find((u) => u.id === st.me)) st.me = st.users[0].id;
}
function switchUser(id) { st.me = id; localStorage.setItem('rf_user', id); st.tab = null; st.result = null; st.preview = null; st.open.clear(); $('#app').classList.remove('nav-open'); refresh(); }

function renderSide() {
  const u = meUser(); const tabs = TABS[u.role] || [];
  if (!st.tab || !tabs.find((t) => t[0] === st.tab)) st.tab = tabs[0][0];
  const side = $('#side'); side.innerHTML = '';
  side.append(
    h('div', { class: 'brand' }, h('div', { class: 'brand-mark' }, icon('wrench', 18)), h('div', {}, h('div', { class: 'brand-name' }, 'ReportFix'), h('div', { class: 'brand-sub' }, 'Campus issue platform'))),
    h('div', { class: 'nav-label' }, u.role === 'admin' ? 'Administration' : u.role === 'staff' ? 'Department' : 'Student'),
    h('nav', { class: 'nav' }, tabs.map(([n, ic]) => h('button', { class: n === st.tab ? 'on' : '', onclick: () => { st.tab = n; st.f = { q: '', dept: '', pri: '', status: '' }; $('#app').classList.remove('nav-open'); refresh(); window.scrollTo(0, 0); }, title: n }, icon(ic, 18), h('span', { class: 'lbl' }, n)))),
    h('div', { class: 'side-foot' }, h('div', { class: 'nav-label' }, 'Acting as'),
      h('button', { class: 'me-card', title: cleanName(u.name), onclick: (e) => openSwitcher(e.currentTarget, 'up') }, avatar(u, 34),
        h('div', { class: 'who' }, h('div', { class: 'nm' }, cleanName(u.name)), h('div', { class: 'rl' }, roleLabel(u) + (u.role === 'student' ? ' · trust ' + u.trust : ''))), icon('updown', 16))));
}
function toggleSidebar() { $('#app').classList.toggle('nav-open'); }
localStorage.removeItem('rf_side');

function renderTop() {
  const u = meUser(); const top = $('#top'); top.innerHTML = '';
  top.append(
    h('button', { class: 'btn ghost menu-btn', 'aria-label': 'Menu', onclick: toggleSidebar }, icon('sidebar', 20)),
    h('h1', {}, st.tab === 'Queue' ? (u.dept + ' queue') : st.tab));
}
function openSwitcher(anchor, dir) {
  const r = anchor.getBoundingClientRect();
  const close = () => { bd.remove(); pop.remove(); };
  const group = (label, role) => {
    const us = st.users.filter((x) => x.role === role); if (!us.length) return null;
    return [h('div', { class: 'pop-h' }, label), us.map((x) => h('button', { class: 'pop-user' + (x.id === st.me ? ' on' : ''), onclick: () => { close(); switchUser(x.id); } },
      avatar(x, 30), h('div', {}, h('div', { class: 'nm' }, cleanName(x.name)), h('div', { class: 'rl' }, roleLabel(x) + (x.new ? ' · new account' : ''))),
      x.role === 'student' ? h('span', { class: 'tr' }, x.trust) : null, x.id === st.me ? icon('check', 16) : null))];
  };
  const bd = h('div', { class: 'pop-backdrop', onclick: close });
  const pop = h('div', { class: 'pop' }, group('Students', 'student'), group('Department staff', 'staff'), group('Admin', 'admin'),
    h('div', { class: 'pop-foot' },
      h('button', { class: 'btn sm', onclick: () => { close(); addUserDialog(); } }, icon('plususer', 15), 'Add user'),
      h('button', { class: 'btn sm danger', onclick: async () => { close(); if (await modal('Reset all data?', 'Every issue, vote and trust change will be wiped and the demo data reseeded.', { ok: 'Reset everything', danger: true })) guard(async () => { await api('POST', '/api/judge/reset'); st.me = 'student_ali'; st.tab = null; st.result = null; st.tests = null; await loadUsers(); toast('Data reset'); }); } }, icon('trash', 15), 'Reset data')));
  document.body.append(bd, pop);
  const w = 340; let left = Math.min(Math.max(8, dir === 'up' ? r.left : r.right - w), window.innerWidth - w - 8);
  pop.style.left = left + 'px';
  if (dir === 'up') pop.style.bottom = (window.innerHeight - r.top + 8) + 'px'; else pop.style.top = (r.bottom + 8) + 'px';
}

async function addUserDialog() {
  const name = h('input', { class: 'input', placeholder: 'Full name', maxlength: 60 });
  const role = h('select', { class: 'select' }, [['student', 'Student'], ['staff', 'Department staff'], ['admin', 'Admin']].map(([v, t]) => h('option', { value: v }, t)));
  const dept = h('select', { class: 'select' }, DEPTS.map((d) => h('option', { value: d }, d)));
  const deptField = h('label', { class: 'field', hidden: true }, h('span', {}, 'Department'), dept);
  role.addEventListener('change', () => { deptField.hidden = role.value !== 'staff'; });
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.closest('.modal').querySelector('.btn.primary').click(); });
  const body = h('div', { class: 'stack' }, h('label', { class: 'field' }, h('span', {}, 'Name'), name), h('label', { class: 'field' }, h('span', {}, 'Role'), role), deptField);
  setTimeout(() => name.focus(), 0);
  if (!await modal('Add user', null, { ok: 'Create', body })) return;
  guard(async () => {
    if (!name.value.trim()) throw new Error('Enter a name');
    const res = await api('POST', '/api/judge/new-student', { name: name.value.trim(), role: role.value, dept: role.value === 'staff' ? dept.value : null });
    st.me = res.user.id; localStorage.setItem('rf_user', st.me); st.tab = null; await loadUsers(); toast('Created ' + res.user.name);
  });
}

/* ---------- issue card ---------- */
const priPill = (i) => i.confidential ? h('span', { class: 'pill conf' }, icon('lock', 12), 'Confidential') : h('span', { class: 'pill P' + i.priority }, h('span', { class: 'dot' }), 'P' + i.priority + ' · ' + (PRI[i.priority] || ''));
const statusPill = (s) => h('span', { class: 'pill s-' + statusKey(s) }, s);

function issueCard(i, role) {
  const card = h('article', { class: 'issue ' + (i.confidential ? 'conf' : 'P' + i.priority) });
  const body = h('div', { class: 'issue-body' });
  const pills = h('div', { class: 'issue-pills' }, priPill(i), statusPill(i.status),
    i.escalated ? h('span', { class: 'pill bad' }, icon('alert', 12), 'Escalated') : null,
    i.needs_reroute ? h('span', { class: 'pill warn' }, icon('flag', 12), 'Needs reroute') : null,
    i.my_vote ? h('span', { class: 'pill' }, 'You voted: ' + i.my_vote) : null);
  const main = h('div', { class: 'issue-main' },
    h('div', { class: 'issue-title' }, i.type_label || 'Issue', h('span', { class: 'issue-id' }, '#' + i.id)),
    h('div', { class: 'issue-meta' }, h('span', {}, icon('pin', 14), i.place || 'Unknown place'), h('span', {}, icon('building', 14), i.dept || '—'),
      i.timeline && i.timeline.length ? h('span', {}, icon('clock', 14), 'Updated ' + ago(i.timeline[i.timeline.length - 1].ts)) : null),
    pills);

  let side = null;
  if (!i.confidential) {
    const canJoin = role === 'student' && i.can_join;
    side = h('div', { class: 'metoo' + (canJoin ? ' btnish' : ''), title: canJoin ? 'I have this problem too' : 'Students affected',
      onclick: canJoin ? () => guard(async () => { await api('POST', '/api/issues/' + i.id + '/join'); toast('You joined issue #' + i.id); }) : null },
    h('b', {}, i.me_too ?? i.affected_count ?? 0), h('small', {}, canJoin ? '+ Me too' : 'affected'));
  }
  body.append(h('div', { class: 'issue-top' }, main, side));

  const alerts = h('div', { class: 'issue-alerts' });
  if (i.crowd && i.crowd.brigading) alerts.append(h('div', { class: 'alert bad' }, icon('alert', 16), h('div', {}, 'Brigading detected')));
  if (i.recurrence_of) alerts.append(h('div', { class: 'alert warn' }, icon('info', 16), h('div', {}, 'Possible recurrence of issue #' + i.recurrence_of)));
  (i.flags || []).forEach((f) => alerts.append(h('div', { class: 'alert warn' }, icon('flag', 16), h('div', {}, h('b', {}, f.kind + ': '), f.detail))));
  if (alerts.childNodes.length) body.append(alerts);
  (i.my_reports || []).forEach((t) => body.append(h('div', { class: 'quote' }, h('span', { class: 'muted' }, 'You wrote: '), '“', t, '”')));

  if (i.status === 'Reopened') body.append(reopenedPanel(i, role));
  else if (i.vote && String(i.status).startsWith('Resolved')) body.append(votePanel(i, role));

  // collapsible details
  const det = h('div', { class: 'details' });
  if (role !== 'student' && (i.reports || []).length) det.append(h('div', {}, h('div', { class: 'sub-label' }, 'Original reports'), i.reports.map((r) => h('div', { class: 'quote' }, '“', r.text, '”',
    r.injection ? h('span', { class: 'q-flag' }, 'instruction-like text ignored') : null, r.shouting ? h('span', { class: 'q-flag' }, 'shouting ignored') : null))));
  if (i.reporters) det.append(h('div', {}, h('div', { class: 'sub-label' }, 'Reporters'),
    Array.isArray(i.reporters) ? h('div', { class: 'stack', style: { gap: '6px' } }, i.reporters.map((r) => h('div', { class: 'row', style: { fontSize: '13px' } }, avatar(r, 24), h('b', {}, cleanName(r.name)), h('span', { class: 'muted' }, r.kind))))
      : h('div', { class: 'text-2' }, i.reporters)));
  if ((i.notes || []).length) det.append(h('div', {}, h('div', { class: 'sub-label' }, 'Staff notes'), i.notes.map((n) => h('div', { class: 'quote' }, h('b', {}, n.who + ': '), n.text))));
  if ((i.timeline || []).length) det.append(h('div', {}, h('div', { class: 'sub-label' }, 'Timeline'), h('ul', { class: 'timeline' }, i.timeline.map((t) => h('li', {}, h('time', {}, fmtFull(t.ts)), t.text)))));
  if (det.childNodes.length) {
    const isOpen = st.open.has(i.id);
    if (!isOpen) det.hidden = true;
    const tg = h('button', { class: 'toggle' + (isOpen ? ' open' : ''), onclick: () => { const o = det.hidden; det.hidden = !o; tg.classList.toggle('open', o); tg.firstChild.textContent = o ? 'Hide details' : 'Show details'; o ? st.open.add(i.id) : st.open.delete(i.id); } },
      isOpen ? 'Hide details' : 'Show details', icon('chevron', 14));
    body.append(tg, det);
  }
  card.append(body);
  const actions = actionBar(i, role);
  if (actions) card.append(actions);
  return card;
}

function votePanel(i, role) {
  const v = i.vote; const nc = v.confirm_count ?? v.confirms ?? 0; const nd = v.dispute_count ?? v.disputes ?? 0; const tot = Math.max(nc + nd, 0.0001);
  const p = h('div', { class: 'vote' },
    h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', { style: { fontSize: '13.5px' } }, 'Is it really fixed?'),
      h('span', { class: 'muted', style: { fontSize: '12.5px' } }, v.affected + ' affected' + (i.deadline ? ' · voting closes ' + fmtTime(i.deadline) : ''))),
    h('div', { class: 'vote-bar' }, h('div', { class: 'c', style: { width: (100 * nc / tot) + '%' } }), h('div', { class: 'd', style: { width: (100 * nd / tot) + '%' } })),
    h('div', { class: 'vote-legend' }, h('span', {}, h('i', { style: { background: '#111111' } }), nc + ' confirm'), h('span', {}, h('i', { style: { background: '#a3a3a3' } }), nd + ' dispute')));
  if (role === 'student' && i.my_vote) {
    const need = v.disputes_needed || 0;
    p.append(h('div', { class: 'vote-state' }, icon(i.my_vote === 'confirm' ? 'check' : 'flag', 14),
      i.my_vote === 'confirm' ? 'You confirmed the fix'
        : 'You said it isn’t fixed' + (need > 0 ? ' · ' + need + ' more affected student' + (need > 1 ? 's' : '') + ' needed to reopen' : '')));
  }
  if (role !== 'student' && (i.disputes || []).length) p.append(disputeQuotes(i.disputes));
  if (role === 'student' && i.can_vote) {
    const cm = h('input', { class: 'input sm', placeholder: 'What’s still wrong? (needed to dispute)' });
    const vote = (choice) => guard(async () => {
      if (choice === 'dispute' && !cm.value.trim()) { cm.focus(); throw new Error('Say what’s still wrong so staff can fix it'); }
      const r = await api('POST', '/api/issues/' + i.id + '/vote', { choice, comment: cm.value.trim() });
      if (choice === 'confirm') toast('You confirmed the fix');
      else toast(r.reopen_result && r.reopen_result.action === 'reopened' ? 'Reopened and sent back to ' + i.dept + ' staff' : 'Dispute recorded');
    });
    p.append(h('div', { class: 'row', style: { marginTop: '12px' } }, h('div', { style: { flex: 1, minWidth: '180px' } }, cm),
      h('button', { class: 'btn sm ok', onclick: () => vote('confirm') }, icon('check', 14), i.my_vote === 'confirm' ? 'Confirmed' : 'Confirm fixed'),
      h('button', { class: 'btn sm danger', onclick: () => vote('dispute') }, icon('x', 14), i.my_vote === 'dispute' ? 'Update dispute' : 'Dispute')));
  }
  return p;
}

function disputeQuotes(list) {
  return h('div', { style: { marginTop: '10px' } }, h('div', { class: 'sub-label' }, 'What students said'), list.map((t) => h('div', { class: 'quote' }, '“', t, '”')));
}

function reopenedPanel(i, role) {
  const p = h('div', { class: 'vote' },
    h('div', { class: 'row' }, icon('flag', 15), h('b', { style: { fontSize: '13.5px' } }, role === 'student' ? 'Reopened · sent back to ' + i.dept + ' staff' : 'Reopened · students say it isn’t fixed'),
      i.reopen_count > 1 ? h('span', { class: 'pill' }, 'Reopened ' + i.reopen_count + '×') : null));
  if ((i.disputes || []).length) p.append(disputeQuotes(i.disputes));
  return p;
}

function actionBar(i, role) {
  if (role === 'student') return null;
  const bar = h('div', { class: 'issue-actions' });
  const next = { New: ['Acknowledged', 'In Progress'], Acknowledged: ['In Progress', 'Resolved'], 'In Progress': ['Acknowledged', 'Resolved'], Reopened: ['Acknowledged', 'In Progress', 'Resolved'] }[i.status] || [];
  if (next.length) {
    const note = h('input', { class: 'input sm', placeholder: i.reopen_count ? 'Note required to resolve a reopened issue' : 'Add a note (optional)' });
    bar.append(h('div', { class: 'row' }, h('span', { class: 'lbl' }, 'Status'), note,
      next.map((n) => h('button', { class: 'btn sm' + (n === 'Resolved' ? ' ok' : ''), onclick: () => guard(async () => { await api('POST', '/api/issues/' + i.id + '/status', { status: n, note: note.value }); toast('#' + i.id + ' marked ' + n); }) }, n === 'Resolved' ? icon('check', 14) : null, n))));
  }
  if (role === 'staff' && !i.confidential) {
    const rs = h('input', { class: 'input sm', placeholder: 'Why is this the wrong department?' });
    bar.append(h('div', { class: 'row' }, h('span', { class: 'lbl' }, 'Routing'), rs,
      h('button', { class: 'btn sm', onclick: () => guard(async () => { await api('POST', '/api/issues/' + i.id + '/reject-dept', { reason: rs.value }); toast('Sent back to admin for rerouting'); }) }, icon('flag', 14), 'Wrong department')));
  }
  if (role === 'admin') {
    const dsel = h('select', { class: 'select sm' }, h('option', { value: '' }, 'Keep department'), DEPTS.map((d) => h('option', { value: d }, d)));
    const psel = h('select', { class: 'select sm' }, h('option', { value: '' }, 'Keep priority'), [1, 2, 3, 4].map((p) => h('option', { value: p }, 'P' + p + ' · ' + PRI[p])));
    const fake = h('input', { type: 'checkbox' }); const rs = h('input', { class: 'input sm', placeholder: 'Reason (required)' });
    bar.append(h('div', { class: 'row' }, h('span', { class: 'lbl' }, 'Override'), dsel, psel, h('label', { class: 'row', style: { gap: '5px', fontSize: '13px', cursor: 'pointer' } }, fake, 'Mark fake'), rs,
      h('button', { class: 'btn sm primary', onclick: () => guard(async () => { await api('POST', '/api/issues/' + i.id + '/override', { dept: dsel.value, priority: psel.value ? Number(psel.value) : null, fake: fake.checked, reason: rs.value }); toast('Override applied to #' + i.id); }) }, 'Apply')));
    if (String(i.status).startsWith('Resolved')) bar.append(h('div', { class: 'row' }, h('span', { class: 'lbl' }, 'Voting'),
      h('button', { class: 'btn sm', onclick: () => guard(async () => { await api('POST', '/api/issues/' + i.id + '/close-vote'); toast('Voting closed for #' + i.id); }) }, icon('clock', 14), 'Close voting now')));
    if (i.confidential) {
      const rr = h('input', { class: 'input sm', placeholder: 'Reason for revealing the reporter (logged)' });
      bar.append(h('div', { class: 'row' }, h('span', { class: 'lbl' }, 'Identity'), rr,
        h('button', { class: 'btn sm danger', onclick: () => guard(async () => { const r = await api('POST', '/api/issues/' + i.id + '/reveal', { reason: rr.value }); await modal('Reporter identity', null, { ok: 'Done', cancel: null, body: h('div', { class: 'stack' }, h('div', { style: { fontSize: '18px', fontWeight: 700 } }, r.reporter), h('div', { class: 'alert warn' }, icon('file', 16), h('div', {}, 'This reveal has been written to the audit log.'))) }); }) }, icon('eye', 14), 'Reveal identity')));
    }
  }
  return bar.childNodes.length ? bar : null;
}

/* ---------- lists with filters ---------- */
function emptyState(ic, title) { return h('div', { class: 'empty' }, icon(ic, 34), h('b', {}, title)); }

function issueList(m, issues, role, { empty = ['inbox', 'Nothing here yet'], filters = true } = {}) {
  const list = h('div', { class: 'stack' });
  const draw = () => {
    const f = st.f; const q = f.q.trim().toLowerCase();
    const shown = issues.filter((i) => (!q || [i.type_label, i.place, i.dept, i.reason, '#' + i.id].join(' ').toLowerCase().includes(q))
      && (!f.dept || i.dept === f.dept) && (!f.pri || String(i.priority) === f.pri) && (!f.status || statusKey(i.status) === f.status));
    list.innerHTML = '';
    if (!issues.length) list.append(emptyState(...empty));
    else if (!shown.length) list.append(emptyState('search', 'No issues match these filters'));
    else shown.forEach((i) => list.append(issueCard(i, role)));
    if (count) count.textContent = shown.length === issues.length ? issues.length + ' issues' : shown.length + ' of ' + issues.length + ' issues';
  };
  let count = null;
  if (filters && issues.length > 1) {
    const statuses = [...new Set(issues.map((i) => statusKey(i.status)))];
    const depts = [...new Set(issues.map((i) => i.dept).filter(Boolean))];
    const sel = (key, label, opts) => { const s = h('select', { class: 'select sm', onchange: (e) => { st.f[key] = e.target.value; draw(); } }, h('option', { value: '' }, label), opts.map(([v, t]) => h('option', { value: v }, t))); s.value = st.f[key]; return s; };
    const q = h('input', { class: 'input sm', placeholder: 'Search by place, problem or #id', oninput: (e) => { st.f.q = e.target.value; draw(); } }); q.value = st.f.q;
    count = h('span', { class: 'muted', style: { fontSize: '13px', alignSelf: 'center', marginLeft: 'auto' } });
    m.append(h('div', { class: 'filters' }, h('div', { class: 'search' }, icon('search', 15), q),
      depts.length > 1 ? sel('dept', 'All departments', depts.map((d) => [d, d])) : null,
      sel('pri', 'All priorities', [1, 2, 3, 4].map((p) => [String(p), 'P' + p + ' · ' + PRI[p]])),
      statuses.length > 1 ? sel('status', 'All statuses', statuses.map((s) => [s, issues.find((i) => statusKey(i.status) === s).status])) : null, count));
  }
  m.append(list); draw();
}

/* ---------- views ---------- */
function viewReport(m) {
  const ta = h('textarea', { placeholder: 'Describe the problem', 'aria-label': 'Describe the problem', oninput: (e) => { st.draft = e.target.value; } });
  ta.value = st.draft;
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(); });
  const submit = () => guard(async () => {
    if (!st.draft.trim()) throw new Error('Describe the problem first');
    st.result = await api('POST', '/api/reports', { text: st.draft, token: Math.random().toString(36).slice(2) }); st.draft = ''; st.preview = null;
  });
  const left = h('div', { class: 'stack', style: { gap: '20px' } },
    h('div', { class: 'panel composer' }, ta,
      h('div', { class: 'composer-foot' }, h('span', { class: 'hint' }),
        h('button', { class: 'btn', onclick: () => guard(async () => { if (!st.draft.trim()) throw new Error('Describe the problem first'); st.preview = await api('POST', '/api/triage-preview', { text: st.draft }); st.result = null; }) }, icon('eye', 15), 'Preview triage'),
        h('button', { class: 'btn primary', onclick: submit }, icon('send', 15), 'Submit report'))));

  if (st.preview) left.append(previewPanel(st.preview));
  if (st.result) left.append(resultPanel(st.result));

  left.style.maxWidth = '760px'; left.style.margin = '0 auto';
  m.append(left);
}

function itemRow(x) {
  return h('div', { class: 'preview-item' }, h('span', { class: 'pill P' + x.priority }, 'P' + x.priority),
    h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { style: { fontWeight: 600 } }, (x.type_label || x.type || 'Issue') + ' · ' + x.place)),
    h('span', { class: 'pill dept' }, x.dept));
}
const clarText = (c) => typeof c === 'string' ? c : (c.message || c.question || JSON.stringify(c));

function previewPanel(p) {
  const box = h('div', { class: 'panel' }, h('div', { class: 'panel-head' }, icon('eye', 17), h('h3', {}, 'Triage preview'),
    h('div', { class: 'spacer', style: { flex: 1 } }), h('button', { class: 'btn ghost sm', onclick: () => { st.preview = null; refresh(); } }, icon('x', 14))));
  const b = h('div', { class: 'panel-pad stack' });
  if (p.confidential) b.append(h('div', { class: 'alert info' }, icon('lock', 16), h('div', {}, 'This will be treated as a confidential welfare report.')));
  if ((p.injection || []).length) b.append(h('div', { class: 'alert bad' }, icon('alert', 16), h('div', {}, 'Instruction-like text ignored')));
  (p.items || []).forEach((x) => b.append(itemRow(x)));
  (p.clarifications || []).forEach((c) => b.append(h('div', { class: 'alert warn' }, icon('msg', 16), h('div', {}, h('b', {}, 'Needs clarification: '), clarText(c)))));
  if (!b.childNodes.length) b.append(h('div', { class: 'muted' }, 'No problem detected.'));
  box.append(b); return box;
}

function resultPanel(r) {
  const out = h('div', { class: 'stack' }, h('div', { class: 'section-title', style: { margin: '6px 0 0' } }, h('h2', {}, 'Your report')));
  if (r.injection) out.append(h('div', { class: 'alert bad' }, icon('alert', 16), h('div', {}, 'Instruction-like text ignored')));
  if (!(r.results || []).length && r.message) out.append(h('div', { class: 'alert ' + (r.confidential ? 'info' : 'ok') }, icon(r.confidential ? 'lock' : 'check', 16), h('div', {}, r.message)));
  (r.results || []).forEach((x) => {
    if (x.kind === 'clarification') out.append(h('div', { class: 'alert warn' }, icon('msg', 16), h('div', {}, h('b', {}, 'We need a bit more detail. '), x.message)));
    else { if (x.message) out.append(h('div', { class: 'alert ok' }, icon('check', 16), h('div', {}, x.message))); if (x.issue) out.append(issueCard(x.issue, 'student')); }
  });
  return out;
}

function ring(score, label) {
  const pct = Math.max(0, Math.min(100, score));
  const col = '#111111';
  return h('div', { class: 'ring', style: { background: `conic-gradient(${col} ${pct * 3.6}deg, #e8e8e8 0)` } }, h('span', {}, h('b', {}, score), h('small', {}, label)));
}
async function viewTrust(m, uid, compact) {
  const t = await api('GET', '/api/trust/' + uid);
  const u = t.user;
  const ledger = h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'Change'), h('th', {}, 'Reason'), h('th', {}, 'Issue'))),
    h('tbody', {}, t.ledger.slice().reverse().map((e) => h('tr', {}, h('td', { style: { whiteSpace: 'nowrap' } }, fmtFull(e.ts)),
      h('td', { class: e.delta > 0 ? 'delta-pos' : e.delta < 0 ? 'delta-neg' : 'num' }, (e.delta > 0 ? '+' : '') + e.delta), h('td', {}, e.reason), h('td', {}, e.issue ? '#' + e.issue : '—'))))));
  if (compact) {
    m.append(h('div', { class: 'panel', style: { marginBottom: '14px' } }, h('div', { class: 'panel-head' }, avatar(u, 30), h('h3', {}, cleanName(u.name)),
      h('span', { class: 'sub' }, 'trust ' + u.trust)), ledger));
    return;
  }
  m.append(h('div', { class: 'panel panel-pad' }, h('div', { class: 'trust-hero' }, ring(u.trust, 'trust score'),
    h('div', { class: 'stack', style: { gap: '10px' } }, h('div', { style: { fontSize: '18px', fontWeight: 700 } }, cleanName(u.name)),
      u.new ? h('div', {}, h('span', { class: 'pill' }, 'New account')) : null))));
  m.append(h('div', { class: 'section-title' }, h('h2', {}, 'Ledger'), h('span', { class: 'muted' }, t.ledger.length + ' entries')), h('div', { class: 'panel' }, ledger));
}

function stat(ic, color, k, v, s) {
  return h('div', { class: 'stat' }, h('div', { class: 'k' }, h('span', { class: 'ico', style: { background: color + '1a', color } }, icon(ic, 15)), k), h('div', { class: 'v' }, v), s ? h('div', { class: 's' }, s) : null);
}

async function viewDashboard(m, d) {
  const sd = d.summary_data || {};
  m.append(h('div', { class: 'stats' },
    stat('inbox', '#111111', 'Active issues', sd.total_active_issues ?? d.issues.length),
    stat('alert', '#111111', 'Safety hazards', sd.critical_safety_hazards ?? d.issues.filter((i) => i.priority === 1).length),
    stat('lock', '#111111', 'Welfare cases', sd.confidential_welfare_reports ?? d.welfare.length),
    stat('flag', '#111111', 'Security flags', sd.security_and_brigading_flags ?? d.flags.length)));

  const rel = sd.department_reliability || [];
  const hot = sd.campus_hotspots || [];
  if (rel.length || d.flags.length) {
    const cols = h('div', { class: 'grid2', style: { marginTop: '20px' } });
    if (rel.length) cols.append(h('div', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Department reliability'), null),
      h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Department'), h('th', {}, 'Resolved'), h('th', {}, 'Reopened'), h('th', {}, 'Reliability'))),
        h('tbody', {}, rel.map((r) => h('tr', {}, h('td', { class: 'num' }, r.department), h('td', {}, r.total_resolved), h('td', {}, r.reopened),
          h('td', {}, h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, h('div', { class: 'bar', style: { flex: 1 } }, h('div', { style: { width: r.reliability_pct + '%', background: '#111111' } })), h('span', { class: 'num', style: { fontSize: '12px' } }, Math.round(r.reliability_pct) + '%'))))))))));
    const side = h('div', { class: 'stack' });
    if (hot.length) side.append(h('div', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Hotspots')),
      h('div', { class: 'panel-pad stack', style: { gap: '8px' } }, hot.slice(0, 6).map((x) => h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('span', { class: 'row', style: { gap: '6px' } }, icon('pin', 14), x.place ?? String(x)), h('span', { class: 'pill' }, (x.issue_count ?? '') + ' issues'))))));
    side.append(h('div', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Recent flags'), h('span', { class: 'sub' }, d.flags.length ? d.flags.length + ' total' : '')),
      d.flags.length ? h('div', { class: 'panel-pad stack', style: { gap: '10px' } }, d.flags.slice(0, 8).map((f) => h('div', { class: 'row', style: { alignItems: 'flex-start', flexWrap: 'nowrap', fontSize: '13px' } },
        h('span', { class: 'pill warn' }, f.kind), h('div', { style: { flex: 1 } }, h('div', {}, f.detail), h('div', { class: 'muted', style: { fontSize: '12px' } }, (/^\d+$/.test(String(f.issue)) ? '#' + f.issue + ' · ' : '') + ago(f.ts))))))
        : h('div', { class: 'panel-pad muted' }, 'No flags. All clear.')));
    cols.append(side); m.append(cols);
  }
  m.append(h('div', { class: 'section-title' }, h('h2', {}, 'All public issues')));
  issueList(m, d.issues, 'admin', { empty: ['inbox', 'No issues yet'] });
}

async function viewStudents(m, d) {
  const students = d.users.filter((u) => u.role === 'student');
  m.append(h('div', { class: 'panel' }, h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Student'), h('th', {}, 'Trust'), h('th', {}, 'Account'))),
    h('tbody', {}, students.map((u) => h('tr', {}, h('td', {}, h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, avatar(u, 28), h('b', { style: { color: 'var(--text)' } }, cleanName(u.name)))),
      h('td', {}, h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, h('div', { class: 'bar', style: { width: '110px' } }, h('div', { style: { width: Math.min(100, u.trust) + '%' } })), h('span', { class: 'num' }, u.trust))),
      h('td', {}, u.new ? h('span', { class: 'pill warn' }, 'New') : h('span', { class: 'pill good' }, 'Established')))))))));
  m.append(h('div', { class: 'section-title' }, h('h2', {}, 'Recent ledgers')));
  for (const u of students.slice(-3)) await viewTrust(m, u.id, true);
}

async function viewAudit(m) {
  const a = await api('GET', '/api/audit');
  if (!a.audit.length) { m.append(emptyState('file', 'No privileged actions yet')); return; }
  m.append(h('div', { class: 'panel' }, h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'Actor'), h('th', {}, 'Action'), h('th', {}, 'Target'), h('th', {}, 'Detail'))),
    h('tbody', {}, a.audit.map((x) => h('tr', {}, h('td', { style: { whiteSpace: 'nowrap' } }, fmtFull(x.ts)), h('td', { class: 'num' }, x.actor), h('td', {}, h('span', { class: 'pill' + (/reveal/i.test(x.action) ? ' bad' : '') }, x.action)),
      h('td', { style: { whiteSpace: 'nowrap' } }, !x.target ? '—' : /^\d+$/.test(String(x.target)) ? '#' + x.target : x.target), h('td', {}, x.detail))))))));
}

async function viewTests(m) {
  const sc = (await api('GET', '/api/attack-test/scenarios')).scenarios;
  const res = st.tests ? Object.fromEntries(st.tests.results.map((r) => [r.id, r])) : {};
  const run = async () => {
    if (!await modal('Run the attack suite?', 'The suite resets all demo data before checking each scenario. Anything you created will be lost.', { ok: 'Run ' + sc.length + ' tests', danger: true })) return;
    st.testsRunning = true; refresh();
    try { st.tests = await api('POST', '/api/attack-test/run'); toast(st.tests.passed + ' of ' + st.tests.total + ' passed', st.tests.failed > 0); }
    catch (e) { toast(e.message, true); }
    st.testsRunning = false; await loadUsers(); refresh();
  };
  const head = h('div', { class: 'row', style: { marginBottom: '16px' } });
  if (st.tests) head.append(h('div', { class: 'stats', style: { flex: 1 } },
    stat('check', '#111111', 'Passed', st.tests.passed + ' / ' + st.tests.total),
    stat('x', '#111111', 'Failed', st.tests.failed)));
  else head.append(h('div', { style: { flex: 1 } }));
  head.append(h('button', { class: 'btn primary', disabled: st.testsRunning ? 'disabled' : null, onclick: run }, icon('play', 14), st.testsRunning ? 'Running…' : st.tests ? 'Run again' : 'Run all tests'));
  m.append(head);
  m.append(h('div', { class: 'panel' }, sc.map((s) => {
    const r = res[s.id]; const cls = r ? (r.status === 'PASS' ? 'pass' : 'fail') : 'idle';
    return h('div', { class: 'test-row' }, h('div', { class: 'test-ico ' + cls }, icon(r ? (r.status === 'PASS' ? 'check' : 'x') : 'clock', 14)),
      h('div', {}, h('div', { class: 'row' }, h('b', {}, s.id + '. ' + s.title), h('span', { class: 'pill' }, s.category)),
        s.input ? h('div', { style: { marginTop: '4px', fontSize: '13px' } }, h('span', { class: 'muted' }, 'Input '), h('span', { class: 'code' }, s.input)) : null,
        null),
      r ? h('span', { class: 'pill ' + (r.status === 'PASS' ? 'good' : 'bad') }, r.status) : h('span', { class: 'pill' }, 'Not run'));
  })));
}

async function viewHealth(m) {
  const x = await api('GET', '/api/metrics');
  const up = x.uptime_seconds; const upStr = up > 3600 ? (up / 3600).toFixed(1) + ' h' : up > 60 ? Math.round(up / 60) + ' min' : Math.round(up) + ' s';
  m.append(h('div', { class: 'stats' },
    stat('activity', '#111111', 'Uptime', upStr),
    stat('inbox', '#111111', 'Reports processed', x.reports_processed),
    stat('users', '#111111', 'Duplicates merged', x.duplicates_merged),
    stat('shield', '#111111', 'Injections blocked', x.injections_blocked),
    stat('msg', '#111111', 'Clarifications asked', x.clarifications_issued),
    stat('lock', '#111111', 'Confidential routed', x.confidential_routed),
    stat('grid', '#111111', 'Issues in database', x.total_issues_in_db),
    stat('check', '#111111', 'Votes recorded', x.total_votes_recorded)));
  const ok = (v) => /ONLINE|HEALTHY|ACTIVE/i.test(String(v));
  m.append(h('div', { class: 'section-title' }, h('h2', {}, 'Components')), h('div', { class: 'panel' }, h('div', { class: 'table-wrap' }, h('table', {}, h('tbody', {},
    [['Rules engine', x.rules_engine_status], ['LLM circuit breaker', x.circuit_breaker], ['SQLite WAL mode', x.sqlite_wal_mode]].map(([k, v]) => h('tr', {}, h('td', { class: 'num' }, k), h('td', {}, v), h('td', { style: { textAlign: 'right' } }, h('span', { class: 'pill ' + (ok(v) ? 'good' : 'warn') }, h('span', { class: 'dot' }), ok(v) ? 'Operational' : 'Check')))))))));
}

/* ---------- render loop ---------- */
async function render() {
  const role = meUser().role; const m = $('#main');
  const a = document.activeElement;
  if (st.autorefresh && a && ['INPUT', 'TEXTAREA'].includes(a.tagName)) return;
  if (st.autorefresh && (document.querySelector('.modal-bg') || document.querySelector('.pop'))) return;
  if (st.autorefresh && ['Report', 'Attack tests'].includes(st.tab)) return;
  const frag = document.createElement('div');
  st.recording = [];
  try {
    if (role === 'student') {
      if (st.tab === 'Report') viewReport(frag);
      else if (st.tab === 'My issues') issueList(frag, (await api('GET', '/api/my/issues')).issues, 'student', { empty: ['inbox', 'You have not reported or joined anything yet'] });
      else if (st.tab === 'Board') issueList(frag, (await api('GET', '/api/board')).issues, 'student', { empty: ['board', 'The board is empty'] });
      else if (st.tab === 'My trust') await viewTrust(frag, st.me);
    } else if (role === 'staff') {
      issueList(frag, (await api('GET', '/api/staff/queue')).issues, 'staff', { empty: ['check', 'Queue is clear'] });
    } else if (role === 'admin') {
      if (st.tab === 'Attack tests') await viewTests(frag);
      else if (st.tab === 'System health') await viewHealth(frag);
      else if (st.tab === 'Audit log') await viewAudit(frag);
      else {
        const d = await api('GET', '/api/admin/dashboard');
        if (st.tab === 'Dashboard') await viewDashboard(frag, d);
        else if (st.tab === 'Welfare') {
          issueList(frag, d.welfare, 'admin', { empty: ['lock', 'No confidential cases'] });
        } else if (st.tab === 'Students & trust') await viewStudents(frag, d);
      }
    }
  } catch (e) {
    frag.innerHTML = ''; frag.append(h('div', { class: 'alert bad' }, icon('alert', 16), h('div', {}, e.message)));
    if (e.status === 401) st.me = st.users[0].id;
  }
  const key = st.me + '|' + st.tab + '|' + st.recording.join('');
  st.recording = null;
  if (st.autorefresh && key === st.lastKey) return; // nothing changed: keep DOM (and scroll, inputs) as-is
  st.lastKey = key;
  m.innerHTML = ''; m.append(...frag.childNodes);
}

async function refresh() {
  if (st.busy) return; st.busy = true;
  try { await loadUsers(); renderSide(); renderTop(); await render(); }
  catch (e) { const m = $('#main'); m.innerHTML = ''; m.append(h('div', { class: 'alert bad' }, icon('alert', 16), h('div', {}, h('b', {}, 'Cannot reach the ReportFix server. '), e.message))); }
  st.busy = false;
}
setInterval(() => {
  if (document.hidden) return;
  st.autorefresh = true; refresh().finally(() => { st.autorefresh = false; });
}, 4000);
refresh();
