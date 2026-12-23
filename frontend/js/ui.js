// Small helpers for building HTML safely.

export function esc(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const tags = (arr, cls = '') =>
  (arr || []).map(x => `<span class="tag ${cls}">${esc(x)}</span>`).join('');

export const fmtTime = iso => (iso ? new Date(iso).toLocaleString() : '');

/** Escapes text, then turns http(s) links into clickable links. */
export function linkify(text) {
  return esc(text).replace(/(https?:\/\/[^\s<]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
}

export function bar(label, value, max = 100, cls = '') {
  const pct = max ? Math.round((100 * value) / max) : 0;
  return `<div>${esc(label)}</div><div class="bar ${cls}"><i style="width:${pct}%"></i></div><div class="muted">${value}</div>`;
}

let toastTimer;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.style.display = 'none'), 2600);
}

function fieldHtml(f) {
  const id = 'mf_' + f.id;
  let input;
  if (f.type === 'textarea') {
    input = `<textarea name="${f.id}" id="${id}">${esc(f.value || '')}</textarea>`;
  } else if (f.type === 'select') {
    input = `<select name="${f.id}" id="${id}">${f.options.map(o =>
      `<option value="${esc(o.value)}" ${o.value === f.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  } else if (f.type === 'checks') {
    input = `<div class="checks">${f.options.map(o =>
      `<label class="check"><input type="checkbox" name="${f.id}" value="${esc(o.value)}" ${o.checked ? 'checked' : ''}> ${esc(o.label)}</label>`).join('')}</div>`;
  } else {
    input = `<input name="${f.id}" id="${id}" type="${f.type || 'text'}" value="${esc(f.value || '')}" ${f.required ? 'required' : ''} placeholder="${esc(f.placeholder || '')}">`;
  }
  return `<div class="field ${f.full === false ? '' : 'full'}"><label>${esc(f.label)}</label>${input}</div>`;
}

/** Pop-up form. Resolves with {fieldId: value} or null if cancelled. */
export function formModal(title, fields, submitLabel = 'Save') {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-back';
    wrap.innerHTML = `<form class="modal card"><h2>${esc(title)}</h2>
      <div class="form">${fields.map(fieldHtml).join('')}</div>
      <div class="actions"><button type="submit">${esc(submitLabel)}</button>
      <button type="button" class="secondary" data-cancel>Cancel</button></div></form>`;
    document.body.appendChild(wrap);
    const form = wrap.querySelector('form');
    const close = v => { wrap.remove(); resolve(v); };
    wrap.querySelector('[data-cancel]').onclick = () => close(null);
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(null); });
    form.onsubmit = e => {
      e.preventDefault();
      const out = {};
      for (const f of fields) {
        out[f.id] = f.type === 'checks'
          ? [...form.querySelectorAll(`input[name="${f.id}"]:checked`)].map(x => x.value)
          : form.elements[f.id].value;
      }
      close(out);
    };
    const first = form.querySelector('input,select,textarea');
    if (first) first.focus();
  });
}
