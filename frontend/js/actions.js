// Everything a button can do. Buttons call these as  A.something(...)  (see window.A at the bottom).
import { S } from './state.js';
import { api } from './api.js';
import { API_BASE } from './config.js';
import * as auth from './auth.js';
import { toast, formModal } from './ui.js';
import { go, render, enterApp, leaveApp } from './router.js';
import { peerListHtml, refreshChat } from './pages.js';

const $ = id => document.getElementById(id);
const val = id => $(id).value;
const split = id => val(id).split(',').map(x => x.trim()).filter(Boolean);

/** Runs an action; any error becomes a toast instead of a crash. */
const safe = fn => async (...args) => {
  try { return await fn(...args); } catch (e) { toast(e.message || String(e)); }
};

export async function startFirebaseSession(extra) {
  const r = await api('/auth/session', { method: 'POST', body: extra || {} });
  S.user = r.user;
  enterApp();
}

let fbMode = 'in';

const A = {
  go,

  /* ----- sign in / out ----- */
  demoLogin: safe(async () => {
    const r = await api('/auth/demo-login', {
      method: 'POST',
      body: { username: val('loginUser').trim(), password: val('loginPass'), role: val('loginRole') },
    });
    auth.setDemoToken(r.token);
    S.user = r.user;
    enterApp();
  }),

  fbTab(mode) {
    fbMode = mode;
    $('fbSignupFields').classList.toggle('hidden', mode !== 'up');
    $('tabIn').className = mode === 'in' ? '' : 'secondary';
    $('tabUp').className = mode === 'up' ? '' : 'secondary';
    $('fbGo').textContent = mode === 'up' ? 'Create account' : 'Sign in';
  },

  fbSubmit: async () => {
    const email = val('fbEmail').trim(), pw = val('fbPass');
    if (!email || !pw) return toast('Enter your e-mail and password');
    try {
      if (fbMode === 'up') {
        if (!val('fbName').trim()) return toast('Please enter your name');
        await auth.firebaseSignUp(email, pw);
        await startFirebaseSession({
          name: val('fbName').trim(), usn: val('fbUsn').trim(), dept: val('fbDept').trim(),
          semester: val('fbSem').trim(), section: val('fbSection').trim(),
        });
      } else {
        await auth.firebaseSignIn(email, pw);
        await startFirebaseSession();
      }
    } catch (e) {
      toast(e.code ? auth.friendlyAuthError(e) : e.message);
    }
  },

  fbReset: async () => {
    const email = val('fbEmail').trim();
    if (!email) return toast('Type your e-mail first, then click "Forgot password?"');
    try { await auth.firebaseReset(email); toast('Password reset e-mail sent'); }
    catch (e) { toast(auth.friendlyAuthError(e)); }
  },

  logout: async () => {
    if (S.cfg.mode === 'firebase') await auth.firebaseSignOut(); else auth.clearDemoToken();
    leaveApp();
  },

  /* ----- profile ----- */
  saveProfile: safe(async () => {
    S.user = await api('/me', {
      method: 'PUT',
      body: {
        name: val('pname'), usn: val('pusn'), dept: val('pdept'), semester: val('psem'), section: val('psection'),
        level: val('plevel'), bio: val('pbio'), skills: split('pskills'), learn: split('plearn'),
        subjects: split('psubjects'), interests: split('pinterests'), roles: split('proles'),
        availability: split('pavail'),
      },
    });
    S.matches = null;
    toast('Profile saved');
    render({ quiet: true });
  }),

  /* ----- peers ----- */
  filterPeers() {
    S.peerFilter = { q: val('fq'), avail: val('favail'), min: +val('fmin') };
    $('peerList').innerHTML = peerListHtml();
  },
  connect: safe(async id => {
    await api('/connections', { method: 'POST', body: { to: id } });
    toast('Connection request sent');
    render({ quiet: true });
  }),
  respond: safe(async (id, accept) => {
    await api(`/connections/${id}/respond`, { method: 'POST', body: { accept } });
    toast(accept ? 'Connected!' : 'Request declined');
    render({ quiet: true });
  }),
  removeConn: safe(async id => {
    if (!confirm('Remove this connection / request?')) return;
    await api(`/connections/${id}`, { method: 'DELETE' });
    render({ quiet: true });
  }),
  endorse: safe(async el => {
    const r = await api('/endorsements', { method: 'POST', body: { to: el.dataset.uid, skill: el.dataset.skill } });
    toast(r.endorsed ? 'Skill endorsed' : 'Endorsement removed');
    render({ quiet: true });
  }),

  /* ----- groups ----- */
  pickGroup(id) { S.groupId = id; render({ quiet: true }); },
  openGroup(id, page) { S.groupId = id; go(page); },
  approveGroup: safe(async id => {
    await api(`/groups/${id}/approve`, { method: 'POST', body: {} });
    toast('Group approved');
    render({ quiet: true });
  }),
  deleteGroup: safe(async id => {
    if (!confirm('Remove this group, its chat and its tasks?')) return;
    await api(`/groups/${id}`, { method: 'DELETE' });
    render({ quiet: true });
  }),
  editGroup: safe(async id => {
    const g = (S.groups || []).find(x => x.id === id);
    if (!g) return;
    const students = await api('/students');
    const v = await formModal('Edit group', [
      { id: 'name', label: 'Group name', value: g.name },
      { id: 'project', label: 'Project title', value: g.project || '' },
      { id: 'members', label: 'Members', type: 'checks',
        options: students.map(s => ({ value: s.id, label: `${s.name} (${(s.skills || []).slice(0, 3).join(', ')})`, checked: g.members.includes(s.id) })) },
    ]);
    if (!v) return;
    await api(`/groups/${id}`, { method: 'PUT', body: v });
    toast('Group updated');
    render({ quiet: true });
  }),

  saveFormation: safe(async quiet => {
    await api('/settings', {
      method: 'PUT',
      body: {
        department: val('fdept'), semester: val('fsem'), section: val('fsection'), subject: val('fsubject'),
        groupSize: +val('fsize') || 4, minScore: +val('fmin') || 0,
      },
    });
    if (quiet !== true) { toast('Settings saved'); render({ quiet: true }); }
  }),
  generateGroups: safe(async () => {
    await A.saveFormation(true);
    if (!confirm('This replaces all current groups, chats and tasks. Continue?')) return;
    const r = await api('/groups/generate', { method: 'POST', body: {} });
    toast(`Generated ${r.created} groups. Review and approve them.`);
    go('My Groups');
  }),

  /* ----- chat ----- */
  sendChat: safe(async () => {
    const input = $('chatText');
    const text = input.value.trim();
    if (!text || !S.groupId) return;
    input.value = '';
    await api(`/groups/${S.groupId}/messages`, { method: 'POST', body: { text } });
    S.chatSig = '';
    await refreshChat();
    const box = $('chatMessages');
    if (box) box.scrollTop = box.scrollHeight;
  }),

  /* ----- project board ----- */
  addTask: safe(async () => {
    const members = S.boardMembers || [];
    const v = await formModal('Add task', [
      { id: 'title', label: 'Task title', required: true },
      { id: 'desc', label: 'Short description', type: 'textarea' },
      { id: 'due', label: 'Due date', type: 'date', full: false },
      { id: 'priority', label: 'Priority', type: 'select', value: 'Medium', full: false,
        options: ['Low', 'Medium', 'High'].map(x => ({ value: x, label: x })) },
      { id: 'assignee', label: 'Assign to', type: 'select', value: S.user.id,
        options: members.map(m => ({ value: m.id, label: m.name })) },
    ], 'Create task');
    if (!v) return;
    await api(`/groups/${S.groupId}/tasks`, { method: 'POST', body: v });
    toast('Task created');
    render({ quiet: true });
  }),
  moveTask: safe(async el => {
    await api(`/tasks/${el.dataset.id}`, { method: 'PUT', body: { status: el.dataset.to } });
    render({ quiet: true });
  }),
  deleteTask: safe(async id => {
    if (!confirm('Delete this task?')) return;
    await api(`/tasks/${id}`, { method: 'DELETE' });
    render({ quiet: true });
  }),

  /* ----- resources & announcements ----- */
  saveResource: safe(async () => {
    const text = val('resourceText').trim();
    if (!text) return;
    await api('/resources', { method: 'POST', body: { text, group: val('resourceGroup') || null } });
    toast('Resource saved');
    render({ quiet: true });
  }),
  deleteResource: safe(async id => {
    await api(`/resources/${id}`, { method: 'DELETE' });
    render({ quiet: true });
  }),
  postAnnouncement: safe(async () => {
    const text = val('annText').trim();
    if (!text) return;
    await api('/announcements', { method: 'POST', body: { text } });
    toast('Announcement published');
    render({ quiet: true });
  }),
  deleteAnnouncement: safe(async id => {
    await api(`/announcements/${id}`, { method: 'DELETE' });
    render({ quiet: true });
  }),

  /* ----- admin ----- */
  addUser: safe(async role => {
    const fbOn = S.cfg.mode === 'firebase';
    const fields = [
      { id: 'name', label: 'Full name', required: true },
      { id: 'username', label: 'Username', required: true },
      { id: 'email', label: fbOn ? 'E-mail (required)' : 'E-mail (optional)', type: 'email' },
    ];
    if (fbOn) fields.push({ id: 'password', label: 'Temporary password (min 6 characters)', type: 'password' });
    const v = await formModal(`Add ${role}`, fields, `Add ${role}`);
    if (!v) return;
    await api('/admin/users', { method: 'POST', body: { ...v, role } });
    toast(fbOn ? `${role} created` : `${role} created (demo password: demo123)`);
    render({ quiet: true });
  }),
  removeUser: safe(async id => {
    if (!confirm('Remove this account? This cannot be undone.')) return;
    await api(`/admin/users/${id}`, { method: 'DELETE' });
    render({ quiet: true });
  }),
  setRole: safe(async el => {
    await api(`/admin/users/${el.dataset.id}/role`, { method: 'PUT', body: { role: el.value } });
    toast('Role updated');
    render({ quiet: true });
  }),
  saveWeights: safe(async () => {
    const weights = {};
    document.querySelectorAll('[data-weight]').forEach(i => { weights[i.dataset.weight] = +i.value || 0; });
    await api('/settings', { method: 'PUT', body: { weights } });
    S.matches = null;
    toast('Matching weights saved');
    render({ quiet: true });
  }),
  exportData: safe(async () => {
    const data = await api('/admin/export');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'skillsync-backup.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }),
  resetDemo: safe(async () => {
    if (!confirm('Reset ALL demo data?')) return;
    await api('/admin/reset-demo', { method: 'POST', body: {} });
    toast('Demo reset');
    render({ quiet: true });
  }),
};

window.A = A;
export default A;
