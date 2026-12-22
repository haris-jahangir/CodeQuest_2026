const $ = (selector) => document.querySelector(selector);
const state = {
  me: localStorage.getItem('rf_user') || 'student_ali', users: [], tab: null, draft: '', result: null, preview: null,
  busy: false, autorefresh: false, open: new Set(), filters: { q: '', dept: '', pri: '', status: '' }, lastKey: '',
};
const DEPTS = ['EE', 'CSE', 'IS', 'Library', 'Cafeteria', 'Labs'];
const PRI = { 1: 'Critical', 2: 'High', 3: 'Normal', 4: 'Minor' };


function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (key === 'class') node.className = value;
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value !== null && value !== undefined && value !== false) node.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child !== null && child !== undefined && child !== false) node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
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
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [attr, value] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'ic' })) svg.setAttribute(attr, value);
  svg.innerHTML = ICONS[name] || '';
  return svg;
}

async function api(method, path, body) {
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json', 'X-User-Id': state.me }, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) {
    const msg = data.error || (typeof data.detail === 'string' ? data.detail : Array.isArray(data.detail) ? data.detail.map((detail) => detail.msg).join('; ') : null) || ('Request failed (HTTP ' + response.status + ')');
    const err = new Error(msg); err.status = response.status; throw err;
  }
  if (method === 'GET' && state.recording) state.recording.push(JSON.stringify(data));
  return data;
}


function toast(msg, bad) {
  const node = el('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, icon(bad ? 'alert' : 'check', 17), el('span', {}, msg));
  $('#toasts').append(node); setTimeout(() => { node.style.transition = 'opacity .25s'; node.style.opacity = '0'; setTimeout(() => node.remove(), 260); }, 3400);
}
function modal(title, text, { ok = 'Confirm', danger = false, cancel = 'Cancel', body = null } = {}) {
  return new Promise((resolve) => {
    const close = (result) => { backdrop.remove(); document.removeEventListener('keydown', onKey); resolve(result); };
    const onKey = (event) => { if (event.key === 'Escape') close(false); };
    const okBtn = el('button', { class: 'btn ' + (danger ? 'danger-solid' : 'primary'), onclick: () => close(true) }, ok);
    const backdrop = el('div', { class: 'modal-bg', onclick: (event) => { if (event.target === backdrop) close(false); } },
      el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, el('h3', {}, title), text ? el('p', {}, text) : null, body,
        el('div', { class: 'row' }, cancel ? el('button', { class: 'btn', onclick: () => close(false) }, cancel) : null, okBtn)));
    document.body.append(backdrop); document.addEventListener('keydown', onKey); okBtn.focus();
  });
}
async function guard(action) {
  try { await action(); } catch (error) { toast(error.message, true); if (error.status === 401) state.me = (state.users[0] || {}).id || 's1'; }
  await refresh();
}

const fmtTime = (ts) => new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const fmtFull = (ts) => new Date(ts * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
function ago(ts) {
  const seconds = Math.max(0, Date.now() / 1000 - ts);
  if (seconds < 60) return 'just now'; if (seconds < 3600) return Math.floor(seconds / 60) + 'm ago'; if (seconds < 86400) return Math.floor(seconds / 3600) + 'h ago'; return Math.floor(seconds / 86400) + 'd ago';
}
const meUser = () => state.users.find((user) => user.id === state.me) || {};
const cleanName = (name) => String(name || '').replace(/\s*\(.*\)\s*$/, '');
const initials = (name) => cleanName(name).split(/\s+/).filter((word) => /^[A-Za-z]/.test(word)).slice(0, 2).map((word) => word[0].toUpperCase()).join('') || '?';
const AV_COLORS = ['#262626', '#404040', '#525252', '#737373'];
function avatar(user, size = 32) {
  let hash = 0; for (const ch of String(user.id || user.name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return el('div', { class: 'avatar', style: { background: AV_COLORS[hash % AV_COLORS.length], width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.38) + 'px' } }, initials(user.name));
}
const roleLabel = (user) => user.role === 'staff' ? (user.dept || '') + ' staff' : user.role === 'admin' ? 'Administrator' : 'Student';
const statusKey = (status) => String(status || '').replace(/\(.*\)/, '').replace(/[^A-Za-z]/g, '');


const TABS = {
  student: [['Report', 'report'], ['My issues', 'inbox'], ['Board', 'board'], ['My trust', 'shield']],
  staff: [['Queue', 'list']],
  admin: [['Dashboard', 'grid'], ['Welfare', 'lock'], ['Students & trust', 'users'], ['Audit log', 'file']],
};

async function loadUsers() {
  state.users = (await api('GET', '/api/users')).users;

  const seen = new Set(); state.users = state.users.filter((user) => { const key = user.role === 'admin' ? 'admin:' + user.name : user.id; if (seen.has(key)) return false; seen.add(key); return true; });
  if (!state.users.find((user) => user.id === state.me)) state.me = state.users[0].id;
}
function switchUser(id) { state.me = id; localStorage.setItem('rf_user', id); state.tab = null; state.result = null; state.preview = null; state.open.clear(); $('#app').classList.remove('nav-open'); refresh(); }

function renderSide() {
  const user = meUser(); const tabs = TABS[user.role] || [];
  if (!state.tab || !tabs.find((tab) => tab[0] === state.tab)) state.tab = tabs[0][0];
  const side = $('#side'); side.innerHTML = '';
  side.append(
    el('div', { class: 'brand' }, el('div', { class: 'brand-mark' }, icon('wrench', 18)), el('div', {}, el('div', { class: 'brand-name' }, 'ReportFix'), el('div', { class: 'brand-sub' }, 'Campus issue platform'))),
    el('div', { class: 'nav-label' }, user.role === 'admin' ? 'Administration' : user.role === 'staff' ? 'Department' : 'Student'),
    el('nav', { class: 'nav' }, tabs.map(([name, iconName]) => el('button', { class: name === state.tab ? 'on' : '', onclick: () => { state.tab = name; state.filters = { q: '', dept: '', pri: '', status: '' }; $('#app').classList.remove('nav-open'); refresh(); window.scrollTo(0, 0); }, title: name }, icon(iconName, 18), el('span', { class: 'lbl' }, name)))),
    el('div', { class: 'side-foot' }, el('div', { class: 'nav-label' }, 'Acting as'),
      el('button', { class: 'me-card', title: cleanName(user.name), onclick: (event) => openSwitcher(event.currentTarget, 'up') }, avatar(user, 34),
        el('div', { class: 'who' }, el('div', { class: 'nm' }, cleanName(user.name)), el('div', { class: 'rl' }, roleLabel(user) + (user.role === 'student' ? ' · trust ' + user.trust : ''))), icon('updown', 16))));
}
function toggleSidebar() { $('#app').classList.toggle('nav-open'); }
localStorage.removeItem('rf_side');

function renderTop() {
  const user = meUser(); const top = $('#top'); top.innerHTML = '';
  top.append(
    el('button', { class: 'btn ghost menu-btn', 'aria-label': 'Menu', onclick: toggleSidebar }, icon('sidebar', 20)),
    el('h1', {}, state.tab === 'Queue' ? (user.dept + ' queue') : state.tab));
}
function openSwitcher(anchor, direction) {
  const rect = anchor.getBoundingClientRect();
  const close = () => { backdrop.remove(); popover.remove(); };
  const group = (label, role) => {
    const people = state.users.filter((person) => person.role === role); if (!people.length) return null;
    return [el('div', { class: 'pop-h' }, label), people.map((person) => el('button', { class: 'pop-user' + (person.id === state.me ? ' on' : ''), onclick: () => { close(); switchUser(person.id); } },
      avatar(person, 30), el('div', {}, el('div', { class: 'nm' }, cleanName(person.name)), el('div', { class: 'rl' }, roleLabel(person) + (person.new ? ' · new account' : ''))),
      person.role === 'student' ? el('span', { class: 'tr' }, person.trust) : null, person.id === state.me ? icon('check', 16) : null))];
  };
  const backdrop = el('div', { class: 'pop-backdrop', onclick: close });
  const popover = el('div', { class: 'pop' }, group('Students', 'student'), group('Department staff', 'staff'), group('Admin', 'admin'),
    el('div', { class: 'pop-foot' },
      el('button', { class: 'btn sm', onclick: () => { close(); addUserDialog(); } }, icon('plususer', 15), 'Add user'),
      el('button', { class: 'btn sm danger', onclick: async () => { close(); if (await modal('Reset all data?', 'Every issue, vote and trust change will be wiped and the demo data reseeded.', { ok: 'Reset everything', danger: true })) guard(async () => { await api('POST', '/api/judge/reset'); state.me = 'student_ali'; state.tab = null; state.result = null; await loadUsers(); toast('Data reset'); }); } }, icon('trash', 15), 'Reset data')));
  document.body.append(backdrop, popover);
  const width = 340; let left = Math.min(Math.max(8, direction === 'up' ? rect.left : rect.right - width), window.innerWidth - width - 8);
  popover.style.left = left + 'px';
  if (direction === 'up') popover.style.bottom = (window.innerHeight - rect.top + 8) + 'px'; else popover.style.top = (rect.bottom + 8) + 'px';
}

async function addUserDialog() {
  const name = el('input', { class: 'input', placeholder: 'Full name', maxlength: 60 });
  const role = el('select', { class: 'select' }, [['student', 'Student'], ['staff', 'Department staff'], ['admin', 'Admin']].map(([value, text]) => el('option', { value: value }, text)));
  const dept = el('select', { class: 'select' }, DEPTS.map((option) => el('option', { value: option }, option)));
  const deptField = el('label', { class: 'field', hidden: true }, el('span', {}, 'Department'), dept);
  role.addEventListener('change', () => { deptField.hidden = role.value !== 'staff'; });
  name.addEventListener('keydown', (event) => { if (event.key === 'Enter') name.closest('.modal').querySelector('.btn.primary').click(); });
  const body = el('div', { class: 'stack' }, el('label', { class: 'field' }, el('span', {}, 'Name'), name), el('label', { class: 'field' }, el('span', {}, 'Role'), role), deptField);
  setTimeout(() => name.focus(), 0);
  if (!await modal('Add user', null, { ok: 'Create', body })) return;
  guard(async () => {
    if (!name.value.trim()) throw new Error('Enter a name');
    const result = await api('POST', '/api/judge/new-student', { name: name.value.trim(), role: role.value, dept: role.value === 'staff' ? dept.value : null });
    state.me = result.user.id; localStorage.setItem('rf_user', state.me); state.tab = null; await loadUsers(); toast('Created ' + result.user.name);
  });
}

const priPill = (issue) => issue.confidential ? el('span', { class: 'pill conf' }, icon('lock', 12), 'Confidential') : el('span', { class: 'pill P' + issue.priority }, el('span', { class: 'dot' }), 'P' + issue.priority + ' · ' + (PRI[issue.priority] || ''));
const statusPill = (status) => el('span', { class: 'pill s-' + statusKey(status) }, status);

function issueCard(issue, role) {
  const card = el('article', { class: 'issue ' + (issue.confidential ? 'conf' : 'P' + issue.priority) });
  const body = el('div', { class: 'issue-body' });
  const pills = el('div', { class: 'issue-pills' }, priPill(issue), statusPill(issue.status),
    issue.escalated ? el('span', { class: 'pill bad' }, icon('alert', 12), 'Escalated') : null,
    issue.needs_reroute ? el('span', { class: 'pill warn' }, icon('flag', 12), 'Needs reroute') : null,
    issue.my_vote ? el('span', { class: 'pill' }, 'You voted: ' + issue.my_vote) : null);
  const main = el('div', { class: 'issue-main' },
    el('div', { class: 'issue-title' }, issue.type_label || 'Issue', el('span', { class: 'issue-id' }, '#' + issue.id)),
    el('div', { class: 'issue-meta' }, el('span', {}, icon('pin', 14), issue.place || 'Unknown place'), el('span', {}, icon('building', 14), issue.dept || '—'),
      issue.timeline && issue.timeline.length ? el('span', {}, icon('clock', 14), 'Updated ' + ago(issue.timeline[issue.timeline.length - 1].ts)) : null),
    pills);

  let side = null;
  if (!issue.confidential) {
    const canJoin = role === 'student' && issue.can_join;
    side = el('div', { class: 'metoo' + (canJoin ? ' btnish' : ''), title: canJoin ? 'I have this problem too' : 'Students affected',
      onclick: canJoin ? () => guard(async () => { await api('POST', '/api/issues/' + issue.id + '/join'); toast('You joined issue #' + issue.id); }) : null },
    el('b', {}, issue.me_too ?? issue.affected_count ?? 0), el('small', {}, canJoin ? '+ Me too' : 'affected'));
  }
  body.append(el('div', { class: 'issue-top' }, main, side));

  const alerts = el('div', { class: 'issue-alerts' });
  if (issue.crowd && issue.crowd.brigading) alerts.append(el('div', { class: 'alert bad' }, icon('alert', 16), el('div', {}, 'Brigading detected')));
  if (issue.recurrence_of) alerts.append(el('div', { class: 'alert warn' }, icon('info', 16), el('div', {}, 'Possible recurrence of issue #' + issue.recurrence_of)));
  (issue.flags || []).forEach((flag) => alerts.append(el('div', { class: 'alert warn' }, icon('flag', 16), el('div', {}, el('b', {}, flag.kind + ': '), flag.detail))));
  if (alerts.childNodes.length) body.append(alerts);
  (issue.my_reports || []).forEach((myText) => body.append(el('div', { class: 'quote' }, el('span', { class: 'muted' }, 'You wrote: '), '“', myText, '”')));

  if (issue.status === 'Reopened') body.append(reopenedPanel(issue, role));
  else if (issue.vote && String(issue.status).startsWith('Resolved')) body.append(votePanel(issue, role));


  const details = el('div', { class: 'details' });
  if (role !== 'student' && (issue.reports || []).length) details.append(el('div', {}, el('div', { class: 'sub-label' }, 'Original reports'), issue.reports.map((report) => el('div', { class: 'quote' }, '“', report.text, '”',
    report.injection ? el('span', { class: 'q-flag' }, 'instruction-like text ignored') : null, report.shouting ? el('span', { class: 'q-flag' }, 'shouting ignored') : null))));
  if (issue.reporters) details.append(el('div', {}, el('div', { class: 'sub-label' }, 'Reporters'),
    Array.isArray(issue.reporters) ? el('div', { class: 'stack', style: { gap: '6px' } }, issue.reporters.map((reporter) => el('div', { class: 'row', style: { fontSize: '13px' } }, avatar(reporter, 24), el('b', {}, cleanName(reporter.name)), el('span', { class: 'muted' }, reporter.kind))))
      : el('div', { class: 'text-2' }, issue.reporters)));
  if ((issue.notes || []).length) details.append(el('div', {}, el('div', { class: 'sub-label' }, 'Staff notes'), issue.notes.map((note) => el('div', { class: 'quote' }, el('b', {}, note.who + ': '), note.text))));
  if ((issue.timeline || []).length) details.append(el('div', {}, el('div', { class: 'sub-label' }, 'Timeline'), el('ul', { class: 'timeline' }, issue.timeline.map((entry) => el('li', {}, el('time', {}, fmtFull(entry.ts)), entry.text)))));
  if (details.childNodes.length) {
    const isOpen = state.open.has(issue.id);
    if (!isOpen) details.hidden = true;
    const toggle = el('button', { class: 'toggle' + (isOpen ? ' open' : ''), onclick: () => { const wasHidden = details.hidden; details.hidden = !wasHidden; toggle.classList.toggle('open', wasHidden); toggle.firstChild.textContent = wasHidden ? 'Hide details' : 'Show details'; wasHidden ? state.open.add(issue.id) : state.open.delete(issue.id); } },
      isOpen ? 'Hide details' : 'Show details', icon('chevron', 14));
    body.append(toggle, details);
  }
  card.append(body);
  const actions = actionBar(issue, role);
  if (actions) card.append(actions);
  return card;
}

function votePanel(issue, role) {
  const tally = issue.vote; const confirmCount = tally.confirm_count ?? tally.confirms ?? 0; const disputeCount = tally.dispute_count ?? tally.disputes ?? 0; const total = Math.max(confirmCount + disputeCount, 0.0001);
  const panel = el('div', { class: 'vote' },
    el('div', { class: 'row', style: { justifyContent: 'space-between' } }, el('b', { style: { fontSize: '13.5px' } }, 'Is it really fixed?'),
      el('span', { class: 'muted', style: { fontSize: '12.5px' } }, tally.affected + ' affected' + (issue.deadline ? ' · voting closes ' + fmtTime(issue.deadline) : ''))),
    el('div', { class: 'vote-bar' }, el('div', { class: 'c', style: { width: (100 * confirmCount / total) + '%' } }), el('div', { class: 'd', style: { width: (100 * disputeCount / total) + '%' } })),
    el('div', { class: 'vote-legend' }, el('span', {}, el('i', { style: { background: '#111111' } }), confirmCount + ' confirm'), el('span', {}, el('i', { style: { background: '#a3a3a3' } }), disputeCount + ' dispute')));
  if (role === 'student' && issue.my_vote) {
    const needed = tally.disputes_needed || 0;
    panel.append(el('div', { class: 'vote-state' }, icon(issue.my_vote === 'confirm' ? 'check' : 'flag', 14),
      issue.my_vote === 'confirm' ? 'You confirmed the fix'
        : 'You said it isn’t fixed' + (needed > 0 ? ' · ' + needed + ' more affected student' + (needed > 1 ? 's' : '') + ' needed to reopen' : '')));
  }
  if (role !== 'student' && (issue.disputes || []).length) panel.append(disputeQuotes(issue.disputes));
  if (role === 'student' && issue.can_vote) {
    const commentInput = el('input', { class: 'input sm', placeholder: 'What’s still wrong? (needed to dispute)' });
    const vote = (choice) => guard(async () => {
      if (choice === 'dispute' && !commentInput.value.trim()) { commentInput.focus(); throw new Error('Say what’s still wrong so staff can fix it'); }
      const response = await api('POST', '/api/issues/' + issue.id + '/vote', { choice, comment: commentInput.value.trim() });
      if (choice === 'confirm') toast('You confirmed the fix');
      else toast(response.reopen_result && response.reopen_result.action === 'reopened' ? 'Reopened and sent back to ' + issue.dept + ' staff' : 'Dispute recorded');
    });
    panel.append(el('div', { class: 'row', style: { marginTop: '12px' } }, el('div', { style: { flex: 1, minWidth: '180px' } }, commentInput),
      el('button', { class: 'btn sm ok', onclick: () => vote('confirm') }, icon('check', 14), issue.my_vote === 'confirm' ? 'Confirmed' : 'Confirm fixed'),
      el('button', { class: 'btn sm danger', onclick: () => vote('dispute') }, icon('x', 14), issue.my_vote === 'dispute' ? 'Update dispute' : 'Dispute')));
  }
  return panel;
}

function disputeQuotes(list) {
  return el('div', { style: { marginTop: '10px' } }, el('div', { class: 'sub-label' }, 'What students said'), list.map((text) => el('div', { class: 'quote' }, '“', text, '”')));
}

function reopenedPanel(issue, role) {
  const panel = el('div', { class: 'vote' },
    el('div', { class: 'row' }, icon('flag', 15), el('b', { style: { fontSize: '13.5px' } }, role === 'student' ? 'Reopened · sent back to ' + issue.dept + ' staff' : 'Reopened · students say it isn’t fixed'),
      issue.reopen_count > 1 ? el('span', { class: 'pill' }, 'Reopened ' + issue.reopen_count + '×') : null));
  if ((issue.disputes || []).length) panel.append(disputeQuotes(issue.disputes));
  if (role !== 'student') {
    const fixNote = el('input', { class: 'input sm', placeholder: 'What did you fix this time?' });
    const markFixed = () => guard(async () => {
      if (!fixNote.value.trim()) { fixNote.focus(); throw new Error('Say what you fixed so students can check'); }
      await api('POST', '/api/issues/' + issue.id + '/status', { status: 'Resolved', note: fixNote.value.trim() });
      toast('#' + issue.id + ' marked fixed. Students can vote again');
    });
    fixNote.addEventListener('keydown', (event) => { if (event.key === 'Enter') markFixed(); });
    panel.append(el('div', { class: 'row', style: { marginTop: '12px' } },
      el('div', { style: { flex: 1, minWidth: '200px' } }, fixNote),
      el('button', { class: 'btn sm ok', onclick: markFixed }, icon('check', 14), 'Fixed now')));
  }
  return panel;
}

function actionBar(issue, role) {
  if (role === 'student') return null;
  const bar = el('div', { class: 'issue-actions' });
  const next = { New: ['Acknowledged', 'In Progress'], Acknowledged: ['In Progress', 'Resolved'], 'In Progress': ['Acknowledged', 'Resolved'], Reopened: ['Acknowledged', 'In Progress'] }[issue.status] || [];
  if (next.length) {
    const note = el('input', { class: 'input sm', placeholder: issue.reopen_count ? 'Note required to resolve a reopened issue' : 'Add a note (optional)' });
    bar.append(el('div', { class: 'row' }, el('span', { class: 'lbl' }, 'Status'), note,
      next.map((status) => el('button', { class: 'btn sm' + (status === 'Resolved' ? ' ok' : ''), onclick: () => guard(async () => { await api('POST', '/api/issues/' + issue.id + '/status', { status: status, note: note.value }); toast('#' + issue.id + ' marked ' + status); }) }, status === 'Resolved' ? icon('check', 14) : null, status))));
  }
  if (role === 'staff' && !issue.confidential) {
    const reasonInput = el('input', { class: 'input sm', placeholder: 'Why is this the wrong department?' });
    bar.append(el('div', { class: 'row' }, el('span', { class: 'lbl' }, 'Routing'), reasonInput,
      el('button', { class: 'btn sm', onclick: () => guard(async () => { await api('POST', '/api/issues/' + issue.id + '/reject-dept', { reason: reasonInput.value }); toast('Sent back to admin for rerouting'); }) }, icon('flag', 14), 'Wrong department')));
  }
  if (role === 'admin') {
    const deptSelect = el('select', { class: 'select sm' }, el('option', { value: '' }, 'Keep department'), DEPTS.map((dept) => el('option', { value: dept }, dept)));
    const prioritySelect = el('select', { class: 'select sm' }, el('option', { value: '' }, 'Keep priority'), [1, 2, 3, 4].map((priority) => el('option', { value: priority }, 'P' + priority + ' · ' + PRI[priority])));
    const fakeCheckbox = el('input', { type: 'checkbox' }); const reasonInput = el('input', { class: 'input sm', placeholder: 'Reason (required)' });
    bar.append(el('div', { class: 'row' }, el('span', { class: 'lbl' }, 'Override'), deptSelect, prioritySelect, el('label', { class: 'row', style: { gap: '5px', fontSize: '13px', cursor: 'pointer' } }, fakeCheckbox, 'Mark fake'), reasonInput,
      el('button', { class: 'btn sm primary', onclick: () => guard(async () => { await api('POST', '/api/issues/' + issue.id + '/override', { dept: deptSelect.value, priority: prioritySelect.value ? Number(prioritySelect.value) : null, fake: fakeCheckbox.checked, reason: reasonInput.value }); toast('Override applied to #' + issue.id); }) }, 'Apply')));
    if (String(issue.status).startsWith('Resolved')) bar.append(el('div', { class: 'row' }, el('span', { class: 'lbl' }, 'Voting'),
      el('button', { class: 'btn sm', onclick: () => guard(async () => { await api('POST', '/api/admin/issues/' + issue.id + '/close-vote'); toast('Voting closed for #' + issue.id); }) }, icon('clock', 14), 'Close voting now')));
    if (issue.confidential) {
      const revealReason = el('input', { class: 'input sm', placeholder: 'Reason for revealing the reporter (logged)' });
      bar.append(el('div', { class: 'row' }, el('span', { class: 'lbl' }, 'Identity'), revealReason,
        el('button', { class: 'btn sm danger', onclick: () => guard(async () => { const response = await api('POST', '/api/issues/' + issue.id + '/reveal', { reason: revealReason.value }); await modal('Reporter identity', null, { ok: 'Done', cancel: null, body: el('div', { class: 'stack' }, el('div', { style: { fontSize: '18px', fontWeight: 700 } }, response.reporter), el('div', { class: 'alert warn' }, icon('file', 16), el('div', {}, 'This reveal has been written to the audit log.'))) }); }) }, icon('eye', 14), 'Reveal identity')));
    }
  }
  return bar.childNodes.length ? bar : null;
}


function emptyState(iconName, title) { return el('div', { class: 'empty' }, icon(iconName, 34), el('b', {}, title)); }

function issueList(container, issues, role, { empty = ['inbox', 'Nothing here yet'], filters = true } = {}) {
  const list = el('div', { class: 'stack' });
  const draw = () => {
    const filter = state.filters; const query = filter.q.trim().toLowerCase();
    const shown = issues.filter((issue) => (!query || [issue.type_label, issue.place, issue.dept, issue.reason, '#' + issue.id].join(' ').toLowerCase().includes(query))
      && (!filter.dept || issue.dept === filter.dept) && (!filter.pri || String(issue.priority) === filter.pri) && (!filter.status || statusKey(issue.status) === filter.status));
    list.innerHTML = '';
    if (!issues.length) list.append(emptyState(...empty));
    else if (!shown.length) list.append(emptyState('search', 'No issues match these filters'));
    else shown.forEach((issue) => list.append(issueCard(issue, role)));
    if (count) count.textContent = shown.length === issues.length ? issues.length + ' issues' : shown.length + ' of ' + issues.length + ' issues';
  };
  let count = null;
  if (filters && issues.length > 1) {
    const statuses = [...new Set(issues.map((issue) => statusKey(issue.status)))];
    const depts = [...new Set(issues.map((issue) => issue.dept).filter(Boolean))];
    const makeSelect = (key, label, options) => { const select = el('select', { class: 'select sm', onchange: (event) => { state.filters[key] = event.target.value; draw(); } }, el('option', { value: '' }, label), options.map(([value, text]) => el('option', { value: value }, text))); select.value = state.filters[key]; return select; };
    const searchInput = el('input', { class: 'input sm', placeholder: 'Search by place, problem or #id', oninput: (event) => { state.filters.q = event.target.value; draw(); } }); searchInput.value = state.filters.q;
    count = el('span', { class: 'muted', style: { fontSize: '13px', alignSelf: 'center', marginLeft: 'auto' } });
    container.append(el('div', { class: 'filters' }, el('div', { class: 'search' }, icon('search', 15), searchInput),
      depts.length > 1 ? makeSelect('dept', 'All departments', depts.map((dept) => [dept, dept])) : null,
      makeSelect('pri', 'All priorities', [1, 2, 3, 4].map((priority) => [String(priority), 'P' + priority + ' · ' + PRI[priority]])),
      statuses.length > 1 ? makeSelect('status', 'All statuses', statuses.map((status) => [status, issues.find((issue) => statusKey(issue.status) === status).status])) : null, count));
  }
  container.append(list); draw();
}

function viewReport(container) {
  const textarea = el('textarea', { placeholder: 'Describe the problem', 'aria-label': 'Describe the problem', oninput: (event) => { state.draft = event.target.value; } });
  textarea.value = state.draft;
  textarea.addEventListener('keydown', (event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit(); });
  const submit = () => guard(async () => {
    if (!state.draft.trim()) throw new Error('Describe the problem first');
    state.result = await api('POST', '/api/reports', { text: state.draft, token: Math.random().toString(36).slice(2) }); state.draft = ''; state.preview = null;
  });
  const left = el('div', { class: 'stack', style: { gap: '20px' } },
    el('div', { class: 'panel composer' }, textarea,
      el('div', { class: 'composer-foot' }, el('span', { class: 'hint' }),
        el('button', { class: 'btn', onclick: () => guard(async () => { if (!state.draft.trim()) throw new Error('Describe the problem first'); state.preview = await api('POST', '/api/triage-preview', { text: state.draft }); state.result = null; }) }, icon('eye', 15), 'Preview triage'),
        el('button', { class: 'btn primary', onclick: submit }, icon('send', 15), 'Submit report'))));

  if (state.preview) left.append(previewPanel(state.preview));
  if (state.result) left.append(resultPanel(state.result));

  left.style.maxWidth = '760px'; left.style.margin = '0 auto';
  container.append(left);
}

function itemRow(item) {
  return el('div', { class: 'preview-item' }, el('span', { class: 'pill P' + item.priority }, 'P' + item.priority),
    el('div', { style: { flex: 1, minWidth: 0 } }, el('div', { style: { fontWeight: 600 } }, (item.type_label || item.type || 'Issue') + ' · ' + item.place)),
    el('span', { class: 'pill dept' }, item.dept));
}
const clarText = (clarification) => typeof clarification === 'string' ? clarification : (clarification.message || clarification.question || JSON.stringify(clarification));

function previewPanel(preview) {
  const box = el('div', { class: 'panel' }, el('div', { class: 'panel-head' }, icon('eye', 17), el('h3', {}, 'Triage preview'),
    el('div', { class: 'spacer', style: { flex: 1 } }), el('button', { class: 'btn ghost sm', onclick: () => { state.preview = null; refresh(); } }, icon('x', 14))));
  const content = el('div', { class: 'panel-pad stack' });
  if (preview.confidential) content.append(el('div', { class: 'alert info' }, icon('lock', 16), el('div', {}, 'This will be treated as a confidential welfare report.')));
  if ((preview.injection || []).length) content.append(el('div', { class: 'alert bad' }, icon('alert', 16), el('div', {}, 'Instruction-like text ignored')));
  (preview.items || []).forEach((item) => content.append(itemRow(item)));
  (preview.clarifications || []).forEach((clarification) => content.append(el('div', { class: 'alert warn' }, icon('msg', 16), el('div', {}, el('b', {}, 'Needs clarification: '), clarText(clarification)))));
  if (!content.childNodes.length) content.append(el('div', { class: 'muted' }, 'No problem detected.'));
  box.append(content); return box;
}

function resultPanel(result) {
  const out = el('div', { class: 'stack' }, el('div', { class: 'section-title', style: { margin: '6px 0 0' } }, el('h2', {}, 'Your report')));
  if (result.injection) out.append(el('div', { class: 'alert bad' }, icon('alert', 16), el('div', {}, 'Instruction-like text ignored')));
  if (!(result.results || []).length && result.message) out.append(el('div', { class: 'alert ' + (result.confidential ? 'info' : 'ok') }, icon(result.confidential ? 'lock' : 'check', 16), el('div', {}, result.message)));
  (result.results || []).forEach((entry) => {
    if (entry.kind === 'clarification') out.append(el('div', { class: 'alert warn' }, icon('msg', 16), el('div', {}, el('b', {}, 'We need a bit more detail. '), entry.message)));
    else { if (entry.message) out.append(el('div', { class: 'alert ok' }, icon('check', 16), el('div', {}, entry.message))); if (entry.issue) out.append(issueCard(entry.issue, 'student')); }
  });
  return out;
}

function ring(score, label) {
  const percent = Math.max(0, Math.min(100, score));
  const color = '#111111';
  return el('div', { class: 'ring', style: { background: `conic-gradient(${color} ${percent * 3.6}deg, #e8e8e8 0)` } }, el('span', {}, el('b', {}, score), el('small', {}, label)));
}
async function viewTrust(container, uid, compact) {
  const trust = await api('GET', '/api/trust/' + uid);
  const user = trust.user;
  const ledger = el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'When'), el('th', {}, 'Change'), el('th', {}, 'Reason'), el('th', {}, 'Issue'))),
    el('tbody', {}, trust.ledger.slice().reverse().map((entry) => el('tr', {}, el('td', { style: { whiteSpace: 'nowrap' } }, fmtFull(entry.ts)),
      el('td', { class: entry.delta > 0 ? 'delta-pos' : entry.delta < 0 ? 'delta-neg' : 'num' }, (entry.delta > 0 ? '+' : '') + entry.delta), el('td', {}, entry.reason), el('td', {}, entry.issue ? '#' + entry.issue : '—'))))));
  if (compact) {
    container.append(el('div', { class: 'panel', style: { marginBottom: '14px' } }, el('div', { class: 'panel-head' }, avatar(user, 30), el('h3', {}, cleanName(user.name)),
      el('span', { class: 'sub' }, 'trust ' + user.trust)), ledger));
    return;
  }
  container.append(el('div', { class: 'panel panel-pad' }, el('div', { class: 'trust-hero' }, ring(user.trust, 'trust score'),
    el('div', { class: 'stack', style: { gap: '10px' } }, el('div', { style: { fontSize: '18px', fontWeight: 700 } }, cleanName(user.name)),
      user.new ? el('div', {}, el('span', { class: 'pill' }, 'New account')) : null))));
  container.append(el('div', { class: 'section-title' }, el('h2', {}, 'Ledger'), el('span', { class: 'muted' }, trust.ledger.length + ' entries')), el('div', { class: 'panel' }, ledger));
}

function stat(iconName, color, label, value, note) {
  return el('div', { class: 'stat' }, el('div', { class: 'k' }, el('span', { class: 'ico', style: { background: color + '1a', color } }, icon(iconName, 15)), label), el('div', { class: 'v' }, value), note ? el('div', { class: 's' }, note) : null);
}

async function viewDashboard(container, data) {
  const summary = data.summary_data || {};
  container.append(el('div', { class: 'stats' },
    stat('inbox', '#111111', 'Active issues', summary.total_active_issues ?? data.issues.length),
    stat('alert', '#111111', 'Safety hazards', summary.critical_safety_hazards ?? data.issues.filter((issue) => issue.priority === 1).length),
    stat('lock', '#111111', 'Welfare cases', summary.confidential_welfare_reports ?? data.welfare.length),
    stat('flag', '#111111', 'Security flags', summary.security_and_brigading_flags ?? data.flags.length)));

  const reliability = summary.department_reliability || [];
  const hotspots = summary.campus_hotspots || [];
  if (reliability.length || data.flags.length) {
    const columns = el('div', { class: 'grid2', style: { marginTop: '20px' } });
    if (reliability.length) columns.append(el('div', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h3', {}, 'Department reliability'), null),
      el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Department'), el('th', {}, 'Resolved'), el('th', {}, 'Reopened'), el('th', {}, 'Reliability'))),
        el('tbody', {}, reliability.map((row) => el('tr', {}, el('td', { class: 'num' }, row.department), el('td', {}, row.total_resolved), el('td', {}, row.reopened),
          el('td', {}, el('div', { class: 'row', style: { flexWrap: 'nowrap' } }, el('div', { class: 'bar', style: { flex: 1 } }, el('div', { style: { width: row.reliability_pct + '%', background: '#111111' } })), el('span', { class: 'num', style: { fontSize: '12px' } }, Math.round(row.reliability_pct) + '%'))))))))));
    const side = el('div', { class: 'stack' });
    if (hotspots.length) side.append(el('div', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h3', {}, 'Hotspots')),
      el('div', { class: 'panel-pad stack', style: { gap: '8px' } }, hotspots.slice(0, 6).map((spot) => el('div', { class: 'row', style: { justifyContent: 'space-between' } }, el('span', { class: 'row', style: { gap: '6px' } }, icon('pin', 14), spot.place ?? String(spot)), el('span', { class: 'pill' }, (spot.issue_count ?? '') + ' issues'))))));
    side.append(el('div', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h3', {}, 'Recent flags'), el('span', { class: 'sub' }, data.flags.length ? data.flags.length + ' total' : '')),
      data.flags.length ? el('div', { class: 'panel-pad stack', style: { gap: '10px' } }, data.flags.slice(0, 8).map((flag) => el('div', { class: 'row', style: { alignItems: 'flex-start', flexWrap: 'nowrap', fontSize: '13px' } },
        el('span', { class: 'pill warn' }, flag.kind), el('div', { style: { flex: 1 } }, el('div', {}, flag.detail), el('div', { class: 'muted', style: { fontSize: '12px' } }, (/^\d+$/.test(String(flag.issue)) ? '#' + flag.issue + ' · ' : '') + ago(flag.ts))))))
        : el('div', { class: 'panel-pad muted' }, 'No flags. All clear.')));
    columns.append(side); container.append(columns);
  }
  container.append(el('div', { class: 'section-title' }, el('h2', {}, 'All public issues')));
  issueList(container, data.issues, 'admin', { empty: ['inbox', 'No issues yet'] });
}

async function viewStudents(container, data) {
  const students = data.users.filter((student) => student.role === 'student');
  container.append(el('div', { class: 'panel' }, el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Student'), el('th', {}, 'Trust'), el('th', {}, 'Account'))),
    el('tbody', {}, students.map((student) => el('tr', {}, el('td', {}, el('div', { class: 'row', style: { flexWrap: 'nowrap' } }, avatar(student, 28), el('b', { style: { color: 'var(--text)' } }, cleanName(student.name)))),
      el('td', {}, el('div', { class: 'row', style: { flexWrap: 'nowrap' } }, el('div', { class: 'bar', style: { width: '110px' } }, el('div', { style: { width: Math.min(100, student.trust) + '%' } })), el('span', { class: 'num' }, student.trust))),
      el('td', {}, student.new ? el('span', { class: 'pill warn' }, 'New') : el('span', { class: 'pill good' }, 'Established')))))))));
  container.append(el('div', { class: 'section-title' }, el('h2', {}, 'Recent ledgers')));
  for (const student of students.slice(-3)) await viewTrust(container, student.id, true);
}

async function viewAudit(container) {
  const result = await api('GET', '/api/audit');
  if (!result.audit.length) { container.append(emptyState('file', 'No privileged actions yet')); return; }
  container.append(el('div', { class: 'panel' }, el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'When'), el('th', {}, 'Actor'), el('th', {}, 'Action'), el('th', {}, 'Target'), el('th', {}, 'Detail'))),
    el('tbody', {}, result.audit.map((entry) => el('tr', {}, el('td', { style: { whiteSpace: 'nowrap' } }, fmtFull(entry.ts)), el('td', { class: 'num' }, entry.actor), el('td', {}, el('span', { class: 'pill' + (/reveal/i.test(entry.action) ? ' bad' : '') }, entry.action)),
      el('td', { style: { whiteSpace: 'nowrap' } }, !entry.target ? '—' : /^\d+$/.test(String(entry.target)) ? '#' + entry.target : entry.target), el('td', {}, entry.detail))))))));
}

async function render() {
  const role = meUser().role; const main = $('#main');
  const focused = document.activeElement;
  if (state.autorefresh && focused && ['INPUT', 'TEXTAREA'].includes(focused.tagName)) return;
  if (state.autorefresh && (document.querySelector('.modal-bg') || document.querySelector('.pop'))) return;
  if (state.autorefresh && state.tab === 'Report') return;
  const frag = document.createElement('div');
  state.recording = [];
  try {
    if (role === 'student') {
      if (state.tab === 'Report') viewReport(frag);
      else if (state.tab === 'My issues') issueList(frag, (await api('GET', '/api/my/issues')).issues, 'student', { empty: ['inbox', 'You have not reported or joined anything yet'] });
      else if (state.tab === 'Board') issueList(frag, (await api('GET', '/api/board')).issues, 'student', { empty: ['board', 'The board is empty'] });
      else if (state.tab === 'My trust') await viewTrust(frag, state.me);
    } else if (role === 'staff') {
      issueList(frag, (await api('GET', '/api/staff/queue')).issues, 'staff', { empty: ['check', 'Queue is clear'] });
    } else if (role === 'admin') {
      if (state.tab === 'Audit log') await viewAudit(frag);
      else {
        const data = await api('GET', '/api/admin/dashboard');
        if (state.tab === 'Dashboard') await viewDashboard(frag, data);
        else if (state.tab === 'Welfare') {
          issueList(frag, data.welfare, 'admin', { empty: ['lock', 'No confidential cases'] });
        } else if (state.tab === 'Students & trust') await viewStudents(frag, data);
      }
    }
  } catch (error) {
    frag.innerHTML = ''; frag.append(el('div', { class: 'alert bad' }, icon('alert', 16), el('div', {}, error.message)));
    if (error.status === 401) state.me = state.users[0].id;
  }
  const key = state.me + '|' + state.tab + '|' + state.recording.join('');
  state.recording = null;
  if (state.autorefresh && key === state.lastKey) return; 
  state.lastKey = key;
  main.innerHTML = ''; main.append(...frag.childNodes);
}

async function refresh() {
  if (state.busy) return; state.busy = true;
  try { await loadUsers(); renderSide(); renderTop(); await render(); }
  catch (error) { const main = $('#main'); main.innerHTML = ''; main.append(el('div', { class: 'alert bad' }, icon('alert', 16), el('div', {}, el('b', {}, 'Cannot reach the ReportFix server. '), error.message))); }
  state.busy = false;
}
setInterval(() => {
  if (document.hidden) return;
  state.autorefresh = true; refresh().finally(() => { state.autorefresh = false; });
}, 4000);
refresh();
