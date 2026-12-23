// Every screen is a function that fetches its data and returns HTML.
import { S } from './state.js';
import { api } from './api.js';
import { esc, tags, fmtTime, linkify, bar } from './ui.js';

const isStaff = () => S.user.role !== 'student';
const csv = arr => esc((arr || []).join(', '));

const BREAKDOWN_LABELS = {
  skills: 'Complementary skills', exchange: 'Skill exchange', subjects: 'Shared subjects',
  interests: 'Shared interests', availability: 'Availability', roles: 'Team-role mix',
};

/* ---------- shared pieces ---------- */
function pickGroup(groups) {
  if (!groups.find(g => g.id === S.groupId)) S.groupId = groups[0] ? groups[0].id : null;
  return groups.find(g => g.id === S.groupId) || null;
}

const groupSelect = (groups, g) => `<select onchange="A.pickGroup(this.value)" style="max-width:240px">${groups.map(x =>
  `<option value="${esc(x.id)}" ${x.id === g.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;

/* ---------- dashboard ---------- */
async function dashboard() {
  const jobs = [api('/stats'), api('/announcements'), api('/insights/skills')];
  if (S.user.role === 'student') jobs.push(api('/matches'));
  const [stats, anns, insights, matches] = await Promise.all(jobs);
  S.unread = stats.unread;

  const fourth = isStaff()
    ? `<div class="card"><div class="muted">Groups awaiting approval</div><div class="metric">${stats.pendingGroups}</div></div>`
    : `<div class="card"><div class="muted">My Pending Tasks</div><div class="metric">${stats.myPendingTasks}</div></div>`;

  const top = (matches || []).slice(0, 3).map(m => `
    <div class="item match"><div><strong>${esc(m.user.name)}</strong>
      <div>${tags(m.user.skills)}</div>
      <div class="muted" style="margin-top:6px">${esc(m.reasons[0] || '')}</div></div>
      <div class="score">${m.score}%</div></div>`).join('');

  const maxWant = Math.max(1, ...insights.want.map(x => x.count));
  return `
  <div class="grid">
    <div class="card"><div class="muted">Students</div><div class="metric">${stats.students}</div></div>
    <div class="card"><div class="muted">Study Groups</div><div class="metric">${stats.groups}</div></div>
    <div class="card"><div class="muted">Projects</div><div class="metric">${stats.projects}</div></div>
    ${fourth}
  </div>
  <div class="section grid">
    <div class="card wide"><h2>Recent announcements</h2>
      ${anns.slice(0, 4).map(a => `<div class="item"><div>${esc(a.text)}<div class="muted">${esc(a.by)} · ${fmtTime(a.time)}</div></div></div>`).join('')
        || '<div class="empty">No announcements</div>'}</div>
    <div class="card wide"><h2>Quick actions</h2><div class="actions">
      ${S.user.role === 'student' ? `
        <button class="secondary" onclick="A.go('My Profile')">Update profile</button>
        <button class="secondary" onclick="A.go('Find Peers')">Find peers</button>
        <button class="secondary" onclick="A.go('Project Board')">Project board</button>`
      : `<button class="secondary" onclick="A.go('Group Formation')">Group formation</button>
         <button class="secondary" onclick="A.go('Skill Insights')">Skill insights</button>`}
    </div></div>
  </div>
  <div class="section grid">
    ${top ? `<div class="card wide"><h2>Your top matches</h2>${top}
      <div class="actions"><button class="secondary small" onclick="A.go('Find Peers')">See all peers</button></div></div>` : ''}
    <div class="card ${top ? 'wide' : 'three'}"><h2>What the class wants to learn</h2>
      ${insights.want.length ? `<div class="bars">${insights.want.slice(0, 6).map(x => bar(x.skill, x.count, maxWant, 'orange')).join('')}</div>`
        : '<div class="empty">Students have not added learning goals yet.</div>'}</div>
  </div>`;
}

/* ---------- profile ---------- */
async function profile() {
  const s = await api('/me');
  S.user = s;
  const e = s.endorsements || {};
  const endorsed = (s.skills || []).map(k => {
    const n = e[k.toLowerCase()] || 0;
    return `<span class="tag ${n ? 'green' : ''}">${esc(k)}${n ? ' · ▲' + n : ''}</span>`;
  }).join('');
  return `<div class="card"><h2>Edit student profile</h2>
    <p class="muted">These details power peer matching. "Skills I want to learn" is used for skill exchange.</p>
    <div class="form">
      <div class="field"><label>Full name</label><input id="pname" value="${esc(s.name)}"></div>
      <div class="field"><label>USN / Student ID</label><input id="pusn" value="${esc(s.usn || '')}"></div>
      <div class="field"><label>Department</label><input id="pdept" value="${esc(s.dept || 'CSE')}"></div>
      <div class="field"><label>Semester</label><input id="psem" value="${esc(s.semester || '5')}"></div>
      <div class="field"><label>Section</label><input id="psection" value="${esc(s.section || 'A')}"></div>
      <div class="field"><label>Skill level</label><select id="plevel">${['Beginner', 'Intermediate', 'Advanced'].map(l =>
        `<option ${s.level === l ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field full"><label>Skills I have (comma separated)</label><input id="pskills" value="${csv(s.skills)}" placeholder="Python, UI Design, Testing"></div>
      <div class="field full"><label>Skills I want to learn (comma separated)</label><input id="plearn" value="${csv(s.learn)}" placeholder="SQL, Machine Learning"></div>
      <div class="field full"><label>Subjects</label><input id="psubjects" value="${csv(s.subjects)}"></div>
      <div class="field full"><label>Project interests</label><input id="pinterests" value="${csv(s.interests)}"></div>
      <div class="field full"><label>Preferred roles</label><input id="proles" value="${csv(s.roles)}" placeholder="Developer, Designer, Tester"></div>
      <div class="field full"><label>Availability</label><input id="pavail" value="${csv(s.availability)}" placeholder="Morning, Evening, Weekend"></div>
      <div class="field full"><label>Bio</label><textarea id="pbio">${esc(s.bio || '')}</textarea></div>
    </div>
    <div class="actions"><button onclick="A.saveProfile()">Save profile</button></div></div>
    <div class="card section"><h2>Peer endorsements</h2>
      <p class="muted">Classmates can endorse the skills on your profile.</p>
      ${endorsed || '<div class="empty">Add skills to your profile to get endorsed.</div>'}</div>`;
}

/* ---------- find peers ---------- */
export function peerListHtml() {
  const f = S.peerFilter;
  const q = f.q.trim().toLowerCase();
  const rows = (S.matches || []).filter(m => {
    const u = m.user;
    const hay = [u.name, ...(u.skills || []), ...(u.learn || []), ...(u.subjects || []), ...(u.interests || [])].join(' ').toLowerCase();
    return m.score >= f.min && (!q || hay.includes(q))
      && (!f.avail || (u.availability || []).some(a => a.toLowerCase() === f.avail.toLowerCase()));
  });
  if (!rows.length) return '<div class="empty">No peers match these filters.</div>';

  return rows.map(m => {
    const u = m.user;
    const endorsed = u.endorsements || {};
    const skillTags = (u.skills || []).map(k => {
      const n = endorsed[k.toLowerCase()] || 0;
      return `<span class="tag clickable" title="Click to endorse" data-uid="${esc(u.id)}" data-skill="${esc(k)}" onclick="A.endorse(this)">${esc(k)}${n ? ' · ▲' + n : ''}</span>`;
    }).join('');
    const action = {
      none: `<button class="small" data-id="${esc(u.id)}" onclick="A.connect(this.dataset.id)">Connect</button>`,
      pending_out: '<button class="small secondary" disabled>Request sent</button>',
      pending_in: `<button class="small" data-id="${esc(m.connectionId)}" onclick="A.respond(this.dataset.id,true)">Accept</button>`,
      connected: '<span class="tag green">Connected</span>',
    }[m.link];
    return `<div class="item match"><div style="flex:1;min-width:0">
        <strong>${esc(u.name)}</strong>
        <div class="muted">${esc(u.dept || '')} · Semester ${esc(u.semester || '')} · ${esc(u.level || '')}</div>
        <div>${skillTags}</div>
        ${(u.learn || []).length ? `<div style="margin-top:4px"><span class="muted">Wants to learn:</span> ${tags(u.learn, 'orange')}</div>` : ''}
        <ul class="reasons">${m.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
        <details><summary>Why ${m.score}%?</summary><div class="bars">${Object.entries(m.breakdown).map(([k, v]) =>
          bar(BREAKDOWN_LABELS[k] || k, v)).join('')}</div></details>
      </div>
      <div style="text-align:right"><div class="score">${m.score}%</div><div class="muted">Match</div>
        <div style="margin-top:10px">${action}</div></div></div>`;
  }).join('');
}

async function peers() {
  if (S.user.role !== 'student') return '<div class="card empty">Peer matching is for students.</div>';
  S.matches = await api('/matches');
  const f = S.peerFilter;
  const slots = [...new Set(S.matches.flatMap(m => m.user.availability || []))].sort();
  return `<div class="card"><h2>Suggested peers</h2>
    <p class="muted">Scores combine complementary skills, a skill exchange (what you can teach each other), subjects, interests, availability and team roles.</p>
    <div class="filters">
      <input id="fq" placeholder="Search name, skill, subject..." value="${esc(f.q)}" oninput="A.filterPeers()">
      <select id="favail" onchange="A.filterPeers()"><option value="">Any availability</option>${slots.map(a =>
        `<option ${f.avail === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
      <select id="fmin" onchange="A.filterPeers()">${[0, 40, 50, 60, 70].map(n =>
        `<option value="${n}" ${f.min === n ? 'selected' : ''}>${n ? 'Match ≥ ' + n + '%' : 'Any match'}</option>`).join('')}</select>
    </div>
    <div id="peerList">${peerListHtml()}</div></div>`;
}

/* ---------- connections ---------- */
async function connections() {
  if (S.user.role !== 'student') return '<div class="card empty">Connections are for students.</div>';
  const c = await api('/connections');
  const person = (x, buttons) => `<div class="item"><div><strong>${esc(x.user.name)}</strong>
    <div class="muted">${esc(x.user.dept || '')} · ${esc(x.user.level || '')}</div>${tags(x.user.skills)}</div>
    <div class="actions" style="margin:0">${buttons}</div></div>`;
  return `<div class="grid">
    <div class="card wide"><h2>Requests for you (${c.incoming.length})</h2>
      ${c.incoming.map(x => person(x, `<button class="small" data-id="${esc(x.id)}" onclick="A.respond(this.dataset.id,true)">Accept</button>
        <button class="small danger" data-id="${esc(x.id)}" onclick="A.respond(this.dataset.id,false)">Decline</button>`)).join('')
        || '<div class="empty">No pending requests.</div>'}</div>
    <div class="card wide"><h2>Sent by you (${c.outgoing.length})</h2>
      ${c.outgoing.map(x => person(x, `<button class="small secondary" data-id="${esc(x.id)}" onclick="A.removeConn(this.dataset.id)">Cancel</button>`)).join('')
        || '<div class="empty">No requests sent.</div>'}</div></div>
    <div class="card section"><h2>My connections (${c.connected.length})</h2>
      ${c.connected.map(x => person(x, `<button class="small danger" data-id="${esc(x.id)}" onclick="A.removeConn(this.dataset.id)">Remove</button>`)).join('')
        || '<div class="empty">Connect with peers from the Find Peers page.</div>'}</div>`;
}

/* ---------- groups ---------- */
function groupCard(g) {
  const staff = isStaff();
  const pct = g.taskTotal ? Math.round((100 * g.taskDone) / g.taskTotal) : 0;
  return `<div class="card"><div class="item"><div><strong>${esc(g.name)}</strong>
      <div class="muted">${esc(g.subject || 'General')} · ${g.memberInfo.length} members${g.avgScore ? ' · avg match ' + g.avgScore + '%' : ''}</div></div>
      <span class="tag ${g.status === 'Approved' ? 'green' : 'orange'}">${esc(g.status)}</span></div>
    <p>${g.memberInfo.map(m => `<span class="tag">${esc(m.name)}</span>`).join('')}</p>
    ${g.lowMatch ? '<p><span class="tag red">Low match score — review members</span></p>' : ''}
    <p class="muted">${esc(g.project || 'Project not assigned')}</p>
    ${(g.skillCoverage || []).length ? `<div class="muted">Team skills:</div>${tags(g.skillCoverage, 'green')}` : ''}
    <div class="progress" title="${pct}% of tasks done"><i style="width:${pct}%"></i></div>
    <div class="actions">
      <button class="secondary small" data-id="${esc(g.id)}" onclick="A.openGroup(this.dataset.id,'Group Chat')">Chat</button>
      <button class="secondary small" data-id="${esc(g.id)}" onclick="A.openGroup(this.dataset.id,'Project Board')">Board</button>
      ${staff && g.status !== 'Approved' ? `<button class="small" data-id="${esc(g.id)}" onclick="A.approveGroup(this.dataset.id)">Approve</button>` : ''}
      ${staff ? `<button class="secondary small" data-id="${esc(g.id)}" onclick="A.editGroup(this.dataset.id)">Edit</button>
        <button class="danger small" data-id="${esc(g.id)}" onclick="A.deleteGroup(this.dataset.id)">Delete</button>` : ''}
    </div></div>`;
}

async function groupsPage() {
  const groups = await api('/groups');
  S.groups = groups;
  return `<div class="grid">${groups.map(groupCard).join('')
    || `<div class="card empty three">${isStaff() ? 'No groups. Use Group Formation to generate groups.' : 'No groups yet. Your teacher will create groups from Group Formation.'}</div>`}</div>`;
}

/* ---------- chat ---------- */
const bubbles = msgs => msgs.map(m => `<div class="bubble ${m.user === S.user.id ? 'mine' : ''}">
  <strong>${esc(m.name)}</strong>: ${esc(m.text)}<small>${fmtTime(m.time)}</small></div>`).join('')
  || '<div class="empty">Start your group discussion!</div>';

async function chat() {
  const groups = await api('/groups');
  const g = pickGroup(groups);
  if (!g) return '<div class="card empty">No group chat available. Join a group first.</div>';
  const msgs = await api(`/groups/${g.id}/messages`);
  S.chatSig = msgs.length + ':' + (msgs.length ? msgs[msgs.length - 1].id : '');
  return `<div class="card"><div class="item"><div><strong>${esc(g.name)} chat</strong>
      <div class="muted">${g.memberInfo.length} group members · updates every few seconds</div></div>${groupSelect(groups, g)}</div>
    <div class="chatbox" style="margin-top:12px"><div class="chatmessages" id="chatMessages">${bubbles(msgs)}</div>
      <div class="chatinput"><input id="chatText" placeholder="Type a message..." maxlength="1000" onkeydown="if(event.key==='Enter')A.sendChat()">
      <button onclick="A.sendChat()">Send</button></div></div></div>`;
}

/** Called by the timer in router.js: updates only the message list. */
export async function refreshChat() {
  const box = document.getElementById('chatMessages');
  if (!box || S.page !== 'Group Chat' || !S.groupId) return;
  const msgs = await api(`/groups/${S.groupId}/messages`);
  const sig = msgs.length + ':' + (msgs.length ? msgs[msgs.length - 1].id : '');
  if (sig === S.chatSig) return;
  S.chatSig = sig;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  box.innerHTML = bubbles(msgs);
  if (atBottom) box.scrollTop = box.scrollHeight;
}

/* ---------- project board ---------- */
async function board() {
  const groups = await api('/groups');
  const g = pickGroup(groups);
  if (!g) return '<div class="card empty">Create or join a group to use its project board.</div>';
  const tasks = await api(`/groups/${g.id}/tasks`);
  S.boardMembers = g.memberInfo;
  const cols = ['To Do', 'In Progress', 'Completed'];
  const who = id => (g.memberInfo.find(m => m.id === id) || {}).name || 'Unassigned';
  const mv = (t, to, label, cls) => `<button class="${cls} small" data-id="${esc(t.id)}" data-to="${to}" onclick="A.moveTask(this)">${label}</button>`;
  return `<div class="card"><div class="item"><div><strong>${esc(g.name)} · Project Board</strong>
      <div class="muted">${esc(g.project || '')}</div></div>${groupSelect(groups, g)}</div>
    <div class="actions"><button onclick="A.addTask()">+ Add task</button></div>
    <div class="columns section">${cols.map(c => {
      const list = tasks.filter(t => t.status === c);
      return `<div class="column"><h3>${c} (${list.length})</h3>${list.map(t => `<div class="task"><strong>${esc(t.title)}</strong>
        <p class="muted">${esc(t.desc || '')}</p>
        <span class="tag ${t.priority === 'High' ? 'red' : ''}">${esc(t.priority || 'Medium')} priority</span><span class="tag">${esc(who(t.assignee))}</span>
        <p class="muted">Due: ${esc(t.due || '—')}</p>
        <div class="actions">${t.status !== 'To Do' ? mv(t, 'To Do', 'To Do', 'secondary') : ''}${t.status !== 'In Progress' ? mv(t, 'In Progress', 'Working', 'secondary') : ''}${t.status !== 'Completed' ? mv(t, 'Completed', 'Done', '') : ''}
        <button class="danger small" data-id="${esc(t.id)}" onclick="A.deleteTask(this.dataset.id)">Delete</button></div></div>`).join('')}</div>`;
    }).join('')}</div></div>`;
}

/* ---------- planner ---------- */
async function planner() {
  const tasks = await api('/tasks/mine');
  const row = t => `<div class="item"><div><strong>${esc(t.title)}</strong>
    <div class="muted">${esc(t.groupName)} · ${esc(t.status)} · Due ${esc(t.due || '—')}</div></div>
    ${t.done ? `<button class="secondary small" data-id="${esc(t.id)}" data-to="To Do" onclick="A.moveTask(this)">Reopen</button>`
      : `<button class="small" data-id="${esc(t.id)}" data-to="Completed" onclick="A.moveTask(this)">Complete</button>`}</div>`;
  const open = tasks.filter(t => !t.done), done = tasks.filter(t => t.done);
  return `<div class="card"><h2>My study planner</h2>
    ${open.map(row).join('') || '<div class="empty">No open tasks. Check your group Project Board.</div>'}</div>
    ${done.length ? `<div class="card section"><h2>Completed (${done.length})</h2>${done.map(row).join('')}</div>` : ''}`;
}

/* ---------- resources ---------- */
async function resources() {
  const [list, groups] = await Promise.all([api('/resources'), api('/groups')]);
  return `<div class="card"><h2>Shared resources</h2>
    <p class="muted">Share links and notes with everyone or with one of your groups.</p>
    <div class="field"><label>Resource link or notes</label><textarea id="resourceText" placeholder="Paste a link or resource description"></textarea></div>
    <div class="field" style="margin-top:10px"><label>Share with</label><select id="resourceGroup"><option value="">Everyone</option>${groups.map(g =>
      `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></div>
    <div class="actions"><button onclick="A.saveResource()">Save resource</button></div>
    <div class="section">${list.map(r => `<div class="item"><div>${linkify(r.text)}
      <div class="muted">${esc(r.by)} · ${r.groupName ? esc(r.groupName) : 'Everyone'} · ${fmtTime(r.time)}</div></div>
      ${r.byId === S.user.id || isStaff() ? `<button class="danger small" data-id="${esc(r.id)}" onclick="A.deleteResource(this.dataset.id)">Delete</button>` : ''}</div>`).join('')
      || '<div class="empty">No resources yet.</div>'}</div></div>`;
}

/* ---------- notifications & announcements ---------- */
async function notifications() {
  const rows = await api('/notifications');
  api('/notifications/read', { method: 'POST', body: {} }).then(() => { S.unread = 0; }).catch(() => {});
  return `<div class="card"><h2>Notifications</h2>${rows.map(n => `<div class="item ${n.read ? '' : 'unread'}">
    <div>${esc(n.text)}</div><span class="muted">${fmtTime(n.time)}</span></div>`).join('')
    || '<div class="empty">No notifications</div>'}</div>`;
}

async function announcements() {
  const list = await api('/announcements');
  return `<div class="card"><h2>Announcements</h2>${list.map(a => `<div class="item"><div>${esc(a.text)}
    <div class="muted">${esc(a.by)} · ${fmtTime(a.time)}</div></div>
    ${isStaff() ? `<button class="danger small" data-id="${esc(a.id)}" onclick="A.deleteAnnouncement(this.dataset.id)">Delete</button>` : ''}</div>`).join('')
      || '<div class="empty">No announcements</div>'}
    ${isStaff() ? `<div class="field section"><label>Post announcement</label><textarea id="annText" placeholder="Write announcement..."></textarea></div>
      <button onclick="A.postAnnouncement()">Publish</button>` : ''}</div>`;
}

/* ---------- teacher: group formation ---------- */
async function groupFormation() {
  const [s, students] = await Promise.all([api('/settings'), api('/students')]);
  S.settings = s;
  const eligible = students.filter(x => x.dept === s.department && x.semester === s.semester
    && (s.section === 'All' || x.section === s.section));
  return `<div class="card"><h2>Group Formation Controls</h2>
    <p class="muted">Set the group size, subject and filters, then generate balanced groups. Groups start as "pending" until you approve them.</p>
    <div class="form">
      <div class="field"><label>Department</label><input id="fdept" value="${esc(s.department)}"></div>
      <div class="field"><label>Semester</label><input id="fsem" value="${esc(s.semester)}"></div>
      <div class="field"><label>Section (or All)</label><input id="fsection" value="${esc(s.section)}"></div>
      <div class="field"><label>Subject / Project theme</label><input id="fsubject" value="${esc(s.subject)}"></div>
      <div class="field"><label>Group size</label><input id="fsize" type="number" min="2" max="10" value="${s.groupSize}"></div>
      <div class="field"><label>Minimum average match score</label><input id="fmin" type="number" min="0" max="100" value="${s.minScore}"></div>
    </div>
    <div class="actions"><button class="secondary" onclick="A.saveFormation()">Save settings</button>
      <button onclick="A.generateGroups()">Generate balanced groups</button></div></div>
    <div class="card section"><h2>Eligible students (${eligible.length})</h2>${eligible.map(x => `<div class="item"><div>
      <strong>${esc(x.name)}</strong><div>${tags(x.skills)}</div></div><span class="badge">${esc(x.section || '')}</span></div>`).join('')
      || '<div class="empty">No students match these filters.</div>'}</div>`;
}

/* ---------- admin ---------- */
async function studentsAdmin() {
  const users = await api('/admin/users');
  const students = users.filter(u => u.role === 'student');
  return `<div class="card"><h2>Student accounts</h2><div class="table-wrap"><table class="table"><thead><tr>
    <th>Name</th><th>Username</th><th>Department</th><th>Skills</th><th>Role</th><th></th></tr></thead><tbody>
    ${students.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.username)}</td><td>${esc(s.dept || '')}</td>
      <td>${esc((s.skills || []).join(', '))}</td>
      <td><select data-id="${esc(s.id)}" onchange="A.setRole(this)">${['student', 'teacher', 'admin'].map(r =>
        `<option ${r === s.role ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
      <td><button class="danger small" data-id="${esc(s.id)}" onclick="A.removeUser(this.dataset.id)">Remove</button></td></tr>`).join('')}
    </tbody></table></div>
    <div class="actions"><button onclick="A.addUser('student')">+ Add student</button></div></div>`;
}

async function teachersAdmin() {
  const users = (await api('/admin/users')).filter(u => u.role === 'teacher' || u.role === 'admin');
  return `<div class="card"><h2>Teacher &amp; admin accounts</h2>${users.map(t => `<div class="item"><div>
    <strong>${esc(t.name)}</strong><div class="muted">${esc(t.username)} · ${esc(t.email || '')} · ${esc(t.role)}</div></div>
    ${t.id === S.user.id ? '<span class="badge">You</span>' : `<button class="danger small" data-id="${esc(t.id)}" onclick="A.removeUser(this.dataset.id)">Remove</button>`}</div>`).join('')}
    <div class="actions"><button onclick="A.addUser('teacher')">+ Add teacher</button></div></div>`;
}

async function projectsAdmin() {
  const groups = await api('/groups');
  return `<div class="card"><h2>Project overview</h2>${groups.map(g => {
    const pct = g.taskTotal ? Math.round((100 * g.taskDone) / g.taskTotal) : 0;
    return `<div class="item"><div style="flex:1"><strong>${esc(g.project || g.name)}</strong>
      <div class="muted">${esc(g.name)} · ${g.memberInfo.length} members · ${esc(g.status)}</div>
      <div class="progress"><i style="width:${pct}%"></i></div></div>
      <span class="tag">${g.taskDone}/${g.taskTotal} completed</span></div>`;
  }).join('') || '<div class="empty">No project groups yet.</div>'}</div>`;
}

async function insights() {
  const d = await api('/insights/skills');
  const max = Math.max(1, ...d.have.map(x => x.count), ...d.want.map(x => x.count));
  return `<div class="grid">
    <div class="card wide"><h2>Skills the class has</h2>${d.have.length
      ? `<div class="bars">${d.have.map(x => bar(x.skill, x.count, max)).join('')}</div>` : '<div class="empty">No skills added yet.</div>'}</div>
    <div class="card wide"><h2>Skills students want to learn</h2>${d.want.length
      ? `<div class="bars">${d.want.map(x => bar(x.skill, x.count, max, 'orange')).join('')}</div>` : '<div class="empty">No learning goals yet.</div>'}</div></div>
    <div class="card section"><h2>Skill gaps</h2><p class="muted">Skills more people want than can currently teach — good topics for workshops or peer-teaching sessions.</p>
      ${d.gaps.map(g => `<div class="item"><strong>${esc(g.skill)}</strong>
        <span><span class="tag orange">${g.wanted} want</span><span class="tag green">${g.offered} can teach</span></span></div>`).join('')
        || '<div class="empty">No gaps right now.</div>'}</div>`;
}

async function settingsPage() {
  const s = await api('/settings');
  const total = Object.values(s.weights).reduce((a, b) => a + b, 0);
  return `<div class="card"><h2>Matching weights</h2>
    <p class="muted">Controls how much each factor counts in the match score (they are normalised, so they do not need to add up to 100). Current total: ${total}.</p>
    <div class="form">${Object.entries(s.weights).map(([k, v]) => `<div class="field"><label>${esc(BREAKDOWN_LABELS[k] || k)}</label>
      <input type="number" min="0" max="100" data-weight="${esc(k)}" value="${v}"></div>`).join('')}</div>
    <div class="actions"><button onclick="A.saveWeights()">Save weights</button></div></div>
    <div class="card section"><h2>Data</h2>
      <p class="muted">Database in use: <b>${S.cfg.mode === 'firebase' ? 'Firebase Firestore' : 'local demo file (backend/data/demo_db.json)'}</b></p>
      <div class="actions"><button class="secondary" onclick="A.exportData()">Export backup JSON</button>
      ${S.cfg.mode === 'demo' ? '<button class="danger" onclick="A.resetDemo()">Reset demo data</button>' : ''}</div></div>`;
}

export const PAGES = {
  'Dashboard': dashboard, 'My Profile': profile, 'Find Peers': peers, 'Connections': connections,
  'My Groups': groupsPage, 'Groups': groupsPage, 'Group Chat': chat, 'Project Board': board,
  'Study Planner': planner, 'Resources': resources, 'Notifications': notifications,
  'Announcements': announcements, 'Group Formation': groupFormation, 'Students': studentsAdmin,
  'Teachers': teachersAdmin, 'Projects': projectsAdmin, 'Skill Insights': insights, 'Settings': settingsPage,
};
