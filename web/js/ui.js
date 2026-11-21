// Small DOM helpers. Text is always inserted with textContent, never innerHTML, to prevent XSS.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}

export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

let toastBox;
export function toast(message, kind = 'info', ms = 4500) {
  if (!toastBox) { toastBox = h('div', { class: 'toasts', 'aria-live': 'polite', role: 'status' }); document.body.append(toastBox); }
  const t = h('div', { class: `toast ${kind}`, text: message });
  toastBox.append(t);
  setTimeout(() => t.remove(), ms);
}

/** Promise-based confirmation dialog (used before every destructive or high-impact action). */
export function confirmDialog({ title, body, confirmText = 'Confirm', cancelText = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { 'aria-labelledby': 'dlg-title' },
      h('h3', { id: 'dlg-title', text: title }),
      h('p', { text: body }),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost', type: 'button', text: cancelText, onclick: () => dlg.close('cancel') }),
        h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, type: 'button', text: confirmText, onclick: () => dlg.close('ok') })
      ));
    dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'ok'); dlg.remove(); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

export function setBusy(button, busy, busyText = 'Working...') {
  if (busy) { button.dataset.label = button.textContent; button.textContent = busyText; button.disabled = true; }
  else { button.textContent = button.dataset.label || button.textContent; button.disabled = false; }
}

export function timeAgo(date) {
  if (!date) return 'never';
  const s = Math.max(0, Math.round((Date.now() - new Date(date).getTime()) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export const formatDateTime = (date) => (date ? new Date(date).toLocaleString() : '-');

export function showFormError(form, message) {
  let box = form.querySelector('.form-error');
  if (!message) { if (box) box.remove(); return; }
  if (!box) { box = h('div', { class: 'form-error', role: 'alert' }); form.prepend(box); }
  box.textContent = message;
}

export function showFieldErrors(form, details) {
  form.querySelectorAll('.field .error').forEach((e) => e.remove());
  for (const [name, msg] of Object.entries(details || {})) {
    const input = form.elements[name];
    if (input && input.closest) input.closest('.field')?.append(h('div', { class: 'error', text: `${name} ${msg}` }));
  }
}

export function statusBadges(device) {
  return [
    h('span', { class: `badge ${device.online ? 'online' : 'offline'}`, text: device.online ? 'Online' : 'Offline' }),
    h('span', { class: 'badge', text: device.platform === 'pwa' ? 'Website phone' : 'Android app' }),
    device.lost ? h('span', { class: 'badge lost', text: 'Lost Mode' }) : null,
  ];
}

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

export function getSelectedDeviceId(devices) {
  const q = new URLSearchParams(location.search).get('device');
  const saved = (() => { try { return localStorage.getItem('mfp_device'); } catch { return null; } })();
  const pick = [q, saved].find((id) => id && devices.some((d) => d.id === id));
  return pick || (devices[0] && devices[0].id) || null;
}
export function rememberDevice(id) { try { localStorage.setItem('mfp_device', id); } catch { /* ignore */ } }

export function deviceSelect(devices, selectedId, onChange) {
  const sel = h('select', { id: 'device-select', 'aria-label': 'Choose phone' }, devices.map((d) => h('option', { value: d.id, text: d.name, selected: d.id === selectedId })));
  sel.addEventListener('change', () => { rememberDevice(sel.value); onChange(sel.value); });
  return sel;
}
