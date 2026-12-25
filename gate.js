// The door. The app lies next to this file, encrypted (app.lock). The password is never sent anywhere and isn't in here:
// it is turned into the key that opens the file, and a wrong one simply doesn't open it.
const $ = (id) => document.getElementById(id), bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const box = fetch('app.lock', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('missing'); return r.json(); }); box.catch(() => {});

const shelf = () => new Promise((yes, no) => { const r = indexedDB.open('story-shorts-door', 1); r.onupgradeneeded = () => r.result.createObjectStore('key'); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
const kept = async (mode, act) => { const t = (await shelf()).transaction('key', mode), r = act(t.objectStore('key')); return new Promise((yes, no) => { t.oncomplete = () => yes(r.result); t.onerror = () => no(t.error); }); };

async function keyFrom(password, lock) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(lock.salt), iterations: lock.rounds }, raw, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}
async function unpack(key, lock) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(lock.iv) }, key, bytes(lock.data));
  return JSON.parse(await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
/** Puts the app's page in place of the door and starts it. Its files only exist in memory. */
async function enter(files) {
  globalThis.STORYSHORTS = { online: true };
  const made = {}, url = (name) => {
    if (!(name in files)) return new URL(name, document.baseURI).href;   // the open video library
    return (made[name] ??= URL.createObjectURL(new Blob([files[name].replace(/(from\s+|import\(\s*)'\.\/([\w./-]+)'/g, (_, how, other) => `${how}'${url(other)}'`)], { type: 'text/javascript' })));
  };
  const page = new DOMParser().parseFromString(files['index.html'], 'text/html'); page.querySelectorAll('script').forEach((s) => s.remove());
  document.head.append(Object.assign(document.createElement('style'), { textContent: files['style.css'] })); document.querySelector('link[href="gate.css"]').remove();
  document.body.className = ''; document.body.replaceChildren(...page.body.childNodes);
  await import(url('app.js'));
}

$('gate').onsubmit = async (e) => {
  e.preventDefault(); const button = $('open'), password = $('password').value; if (button.disabled) return; $('says').textContent = '';
  if (!password) { $('says').textContent = 'Type the password first.'; return; }
  button.disabled = true; button.classList.add('busy'); button.textContent = 'Opening';
  const back = (text) => { $('says').textContent = text; button.disabled = false; button.classList.remove('busy'); button.textContent = 'Open'; $('password').select(); };
  let lock; try { lock = await box; } catch { return back("The app couldn't be loaded. Check your internet connection and reload the page."); }
  let key, files; try { key = await keyFrom(password, lock); files = await unpack(key, lock); } catch { return back("That password isn't right. Capitals and spaces count."); }
  if ($('keep').checked) await kept('readwrite', (s) => s.put(key, 'key')).catch(() => {});
  await enter(files);
};
// Remembered on this device: the key, not the password. After a new password it no longer fits, and the door asks again.
try { const key = await kept('readonly', (s) => s.get('key')); if (key) { const files = await unpack(key, await box).catch(() => null); if (files) await enter(files); else await kept('readwrite', (s) => s.delete('key')); } } catch { /* nothing remembered */ }
