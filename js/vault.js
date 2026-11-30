// Cifratura e accesso a GitHub. I dati stanno in data/vault.json, cifrati con AES-GCM:
// la password dei lettori e quella del furiere sbloccano la stessa chiave dei dati; solo la seconda contiene anche il token di scrittura.
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = b => { let s = ''; new Uint8Array(b).forEach(x => s += String.fromCharCode(x)); return btoa(s); };
const ub = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// Chiave derivata dalla password (PBKDF2, 600.000 iterazioni: rallenta chi prova a indovinarla)
const kdf = async (pw, salt) => crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 6e5, hash: 'SHA-256' },
  await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const impK = k => crypto.subtle.importKey('raw', ub(k), 'AES-GCM', false, ['encrypt', 'decrypt']);
const seal = async (key, obj) => { const iv = crypto.getRandomValues(new Uint8Array(12));          // cifra un oggetto
  return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)))) }; };
const unseal = async (key, o) => JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub(o.iv) }, key, ub(o.ct))));  // lancia errore se la chiave è sbagliata

// Dati iniziali: 8 mute A-H, 3 postazioni, 6 turni, nessuna turnazione
const initialDb = () => ({ teams: [...'ABCDEFGH'].map((l, i) => ({ id: i + 1, name: l, members: ['', '', ''] })),
  shifts: { stations: ['Dinamica Centro (PD01)', 'Turrini (PD04)', 'Ghetto Ebraico (PD03)'], slots: [['19:00', '01:00'], ['19:00', '01:00'], ['13:00', '19:00'], ['07:00', '13:00'], ['01:00', '07:00'], ['01:00', '07:00']].map((x, i) => ({ id: i + 1, name: 'Turno ' + (i + 1), start: x[0], end: x[1] })) },
  schedule: { draft: null, published: null }, history: [] });

// Crea il file vault: chiave dati casuale, protetta da due password diverse (lettori / furiere + token)
async function makeVault(viewerPw, adminPw, token, db) {
  const K = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']), k = b64(await crypto.subtle.exportKey('raw', K));
  const mk = async (pw, o) => { const s = crypto.getRandomValues(new Uint8Array(16)); return { salt: b64(s), ...await seal(await kdf(pw, s), o) }; };
  return { v: 1, viewer: await mk(viewerPw, { k }), admin: await mk(adminPw, { k, token }), data: await seal(K, db) };
}
// Prova la password sui due ruoli: restituisce { role, k, token } oppure null
async function unlock(vault, pw) {
  for (const role of ['admin', 'viewer']) { try { const o = await unseal(await kdf(pw, ub(vault[role].salt)), vault[role]); return { role, ...o }; } catch {} }
  return null;
}

// GitHub: il repository si ricava dall'indirizzo del sito (utente.github.io/repository/)
const REPO = () => { const h = location.hostname.split('.')[0], p = location.pathname.split('/')[1]; return h + '/' + (p && !p.includes('.') ? p : h + '.github.io'); };
const gh = (tok, m, body) => fetch(`https://api.github.com/repos/${REPO()}/contents/data/vault.json`, { method: m, headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' }, body: body && JSON.stringify(body) });
async function ghGet(tok) {                                   // legge il vault e il suo "sha" (serve per aggiornarlo)
  const r = await gh(tok, 'GET'); if (r.status == 404) return null;
  if (!r.ok) throw new Error(r.status == 401 ? 'Token GitHub non valido o scaduto' : 'Lettura da GitHub non riuscita (' + r.status + ')');
  const j = await r.json(); return { vault: JSON.parse(atob(j.content.replace(/\n/g, ''))), sha: j.sha };
}
async function ghPut(tok, vault, sha) {                        // salva con un commit; fallisce se qualcun altro ha modificato nel frattempo
  const r = await gh(tok, 'PUT', { message: 'Aggiornamento dati', content: btoa(JSON.stringify(vault)), sha });
  if (!r.ok) throw new Error(r.status == 409 || r.status == 422 ? 'I dati sono stati modificati altrove: ricarica la pagina' : [401, 403, 404].includes(r.status) ? 'Token GitHub non valido, scaduto o senza permesso di scrittura' : 'Salvataggio su GitHub non riuscito (' + r.status + ')');
  return (await r.json()).content.sha;
}
