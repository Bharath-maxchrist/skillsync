// Navigation, page rendering, and entering / leaving the signed-in app.
import { S } from './state.js';
import { api } from './api.js';
import { esc } from './ui.js';
import { PAGES, refreshChat } from './pages.js';

const NAV = {
  student: ['Dashboard', 'My Profile', 'Find Peers', 'Connections', 'My Groups', 'Group Chat', 'Project Board',
    'Study Planner', 'Resources', 'Skill Insights', 'Notifications'],
  teacher: ['Dashboard', 'Group Formation', 'My Groups', 'Group Chat', 'Project Board', 'Resources',
    'Skill Insights', 'Announcements', 'Notifications'],
  admin: ['Dashboard', 'Students', 'Teachers', 'Group Formation', 'Groups', 'Group Chat', 'Project Board',
    'Projects', 'Resources', 'Skill Insights', 'Announcements', 'Settings'],
};
const SUBTITLE = {
  student: 'Your learning collaboration space',
  teacher: 'Faculty group and project management',
  admin: 'Application administration',
};

let renderToken = 0;
let badgeTimer = null;
const $ = id => document.getElementById(id);

export function renderNav() {
  $('nav').innerHTML = NAV[S.user.role].map(p =>
    `<button class="${p === S.page ? 'active' : ''}" data-page="${esc(p)}" onclick="A.go(this.dataset.page)">${esc(p)}${
      p === 'Notifications' && S.unread ? `<span class="count">${S.unread}</span>` : ''}</button>`).join('');
  $('userChip').innerHTML = `${esc(S.user.name)} <span class="badge">${esc(S.user.role)}</span>`;
}

export function go(page) {
  S.page = page;
  $('pageTitle').textContent = page;
  $('pageSub').textContent = SUBTITLE[S.user.role];
  renderNav();
  return render();
}

export async function render({ quiet = false } = {}) {
  const box = $('content');
  const mine = ++renderToken;
  clearInterval(S.chatTimer);
  if (!quiet) box.innerHTML = '<div class="empty">Loading…</div>';
  try {
    const html = await (PAGES[S.page] || PAGES.Dashboard)();
    if (mine !== renderToken) return;
    box.innerHTML = html;
  } catch (e) {
    if (mine !== renderToken) return;
    box.innerHTML = `<div class="card empty">${esc(e.message)}</div>`;
  }
  renderNav();
  const chatBox = $('chatMessages');
  if (S.page === 'Group Chat' && chatBox) {
    chatBox.scrollTop = chatBox.scrollHeight;
    S.chatTimer = setInterval(() => refreshChat().catch(() => {}), 4000);
  }
}

async function refreshBadge() {
  try {
    const s = await api('/stats');
    if (s.unread !== S.unread) { S.unread = s.unread; renderNav(); }
  } catch { /* ignore */ }
}

export function enterApp() {
  $('loginView').classList.add('hidden');
  $('app').classList.remove('hidden');
  clearInterval(badgeTimer);
  badgeTimer = setInterval(refreshBadge, 30000);
  S.matches = null;
  go('Dashboard');
}

export function leaveApp() {
  clearInterval(S.chatTimer);
  clearInterval(badgeTimer);
  Object.assign(S, { user: null, matches: null, groupId: null, unread: 0, page: 'Dashboard' });
  $('app').classList.add('hidden');
  $('loginView').classList.remove('hidden');
}
