// Start-up: ask the server which mode it runs in, then restore a session if there is one.
import { S } from './state.js';
import { API_BASE } from './config.js';
import { api } from './api.js';
import * as auth from './auth.js';
import { enterApp } from './router.js';
import A, { startFirebaseSession } from './actions.js';

const $ = id => document.getElementById(id);

function fatal(html) {
  $('loginView').innerHTML = `<div class="fatal">${html}</div>`;
}

async function boot() {
  try {
    S.cfg = await (await fetch(API_BASE + '/api/config')).json();
  } catch {
    return fatal(`<b>Cannot reach the SkillSync server.</b><br>Open a terminal in the <code>backend</code> folder and run:<br>
      <code>uvicorn app.main:app --reload</code><br>then open <code>http://localhost:8000</code>.`);
  }

  const firebase = S.cfg.mode === 'firebase';
  $('serverMode').textContent = firebase ? 'Mode: Firebase' : 'Mode: Demo (local data)';
  $(firebase ? 'fbLogin' : 'demoLogin').classList.remove('hidden');

  try {
    await auth.initAuth();
  } catch (e) {
    return fatal(`<b>Firebase is not configured.</b><br>${e.message}`);
  }

  // Restore an existing session after a page refresh.
  try {
    if (firebase) {
      if (await auth.waitForFirebaseUser()) await startFirebaseSession();
    } else if (await auth.getToken()) {
      S.user = await api('/me');
      enterApp();
    }
  } catch {
    auth.clearDemoToken();
  }
}

boot();
