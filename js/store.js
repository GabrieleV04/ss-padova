// "Backend" nel browser: stesse chiamate api() di prima, ma i dati sono cifrati su GitHub.
// Il ruolo dipende dalla password usata. Chi non ha la password del furiere non ha il token, quindi non può scrivere.
let ST = null, LOCK = Promise.resolve();                       // ST = sessione: ruolo, chiave, token, vault, dati
const cp = o => JSON.parse(JSON.stringify(o)), need = () => { if (!ST) throw new Error('Accesso richiesto'); };
const adm = () => { need(); if (ST.role != 'admin') throw new Error('Permesso negato: solo il furiere può modificare'); };
// Salva su GitHub in coda (un salvataggio alla volta, altrimenti GitHub rifiuta i commit sovrapposti)
const persist = () => { const p = LOCK.catch(() => {}).then(async () => { ST.vault.data = await seal(ST.K, ST.db); ST.sha = await ghPut(ST.token, ST.vault, ST.sha); }); LOCK = p; return p; };
const audit = (type, kind, old, nw) => ST.db.history.push({ ts: new Date().toISOString(), user: 'furiere', type, kind, old, new: nw });

async function api(m, u, b) {
  const k = m + ' ' + u, T = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (k == 'POST login') {                                     // sblocca i dati con la password
    const r = await fetch('data/vault.json?t=' + Date.now()); if (!r.ok) throw new Error('Dati non trovati: esegui prima setup.html');
    let v = await r.json(); const x = await unlock(v, String(b.password || '')); if (!x) throw new Error('Password errata');
    ST = { role: x.role, token: x.token, K: await impK(x.k), vault: v };
    if (x.role == 'admin') { const g = await ghGet(x.token); ST.vault = g.vault; ST.sha = g.sha; }   // il furiere parte sempre dall'ultima versione
    ST.db = await unseal(ST.K, ST.vault.data); ST.db.extra = ST.db.extra || { insp: [], abs: [], notes: {}, minRest: 11 }; ST.db.extra.staff = ST.db.extra.staff || []; return { ok: 1 };
  }
  if (k == 'POST logout') { ST = null; return { ok: 1 }; }
  need(); const d = ST.db, pub = d.schedule.published;
  if (k == 'GET state') { const a = ST.role == 'admin';        // il lettore non riceve mai la bozza
    return { me: { username: a ? 'Furiere' : 'Lettore', role: a ? 'admin' : 'viewer' }, teams: cp(d.teams), shifts: cp(d.shifts), cal: gen(pub, d).out, pubName: pub && pub.name, draft: a ? cp(d.schedule.draft) : undefined, extra: cp(d.extra) }; }
  adm();                                                       // da qui in poi solo il furiere
  const x = d.extra, nid = l => Math.max(0, ...l.map(i => i.id)) + 1, now = () => new Date().toISOString(), hh = ms => new Date(ms).toISOString().slice(11, 16);
  const shiftOf = (date, team) => gen(pub, d).out.find(o => o.date == date && o.team == team && o.status == 'Lavoro');
  if (k == 'PUT note') {                                       // una nota per turno (data + muta); testo vuoto = cancella
    const sh = shiftOf(b.date, b.team), key = b.date + '|' + b.team, tx = String(b.text || '').trim().slice(0, 500);
    if (!sh) throw new Error('Turno non trovato nella turnazione pubblicata');
    const old = x.notes[key] || null; if (tx) x.notes[key] = { date: b.date, team: b.team, time: hh(sh.s) + '–' + hh(sh.e), text: tx, user: 'furiere', ts: now() }; else delete x.notes[key];
    audit(tx ? 'Nota salvata' : 'Nota cancellata', 'extra', old, x.notes[key] || null); await persist(); return { ok: 1 };
  }
  if (k == 'POST insp') {                                      // aggiunge o modifica un'ispezione
    if (!/^\d{4}-\d\d-\d\d$/.test(b.date || '') || !T.test(b.time || '')) throw new Error('Data o orario dell\'ispezione non validi');
    const it = { id: b.id || nid(x.insp), date: b.date, time: b.time, st: b.st === '' || b.st == null ? null : +b.st, team: b.team ? +b.team : null, people: String(b.people || '').slice(0, 200), detail: String(b.detail || '').slice(0, 500), on: b.on !== false, user: 'furiere', ts: now() };
    const i = x.insp.findIndex(y => y.id == it.id); audit(i < 0 ? 'Ispezione aggiunta' : 'Ispezione modificata', 'extra', i < 0 ? null : x.insp[i], it);
    if (i < 0) x.insp.push(it); else x.insp[i] = it; await persist(); return { ok: 1 };
  }
  if (k == 'POST insp/del') { const i = x.insp.findIndex(y => y.id == b.id); if (i < 0) throw new Error('Ispezione non trovata'); audit('Ispezione eliminata', 'extra', x.insp[i], null); x.insp.splice(i, 1); await persist(); return { ok: 1 }; }
  if (k == 'POST absence') {                                   // segnala l'assenza di un componente nel turno di quella data
    const t = d.teams.find(y => y.id == b.team); if (!shiftOf(b.date, b.team)) throw new Error('La muta non lavora in quella data');
    if (!t || !t.members.includes(b.person)) throw new Error('Persona non trovata nella muta');
    if (x.abs.some(a => a.date == b.date && a.person == b.person)) throw new Error('Assenza già segnalata');
    const a = { id: nid(x.abs), date: b.date, team: b.team, person: b.person, sub: null, user: 'furiere', ts: now() }; x.abs.push(a); audit('Assenza segnalata', 'extra', null, a); await persist(); return { ok: 1 };
  }
  const ab = ['POST absence/del', 'POST sub', 'POST sub/undo'].includes(k) ? x.abs.find(y => y.id == b.id) : null;
  if (['POST absence/del', 'POST sub', 'POST sub/undo'].includes(k) && !ab) throw new Error('Assenza non trovata');
  if (k == 'POST absence/del') { if (ab.sub) throw new Error('Annulla prima la sostituzione'); audit('Assenza rimossa', 'extra', ab, null); x.abs = x.abs.filter(y => y !== ab); await persist(); return { ok: 1 }; }
  if (k == 'POST sub') {                                       // conferma del furiere: il server ricontrolla la compatibilità, mai sostituzioni forzate
    if (ab.sub) throw new Error('Sostituzione già presente: annullala prima');
    const c = candidates(gen(pub, d).out, d.teams, x, ab).find(y => y.name == b.name && y.team.id == b.team);
    if (!c) throw new Error('Candidato non trovato'); if (!c.ok) throw new Error('Sostituzione non consentita: ' + c.why.join(', '));
    const old = cp(ab); ab.sub = { name: c.name, team: c.team.id }; audit('Sostituzione confermata', 'extra', old, cp(ab)); await persist(); return { ok: 1 };
  }
  if (k == 'POST sub/undo') { if (!ab.sub) throw new Error('Nessuna sostituzione da annullare'); const old = cp(ab); ab.sub = null; audit('Sostituzione annullata', 'extra', old, cp(ab)); await persist(); return { ok: 1 }; }
  if (k == 'PUT staff') {                                      // personale di ufficio e comando: non è nelle mute e non ha turni
    if (!Array.isArray(b) || b.length > 100) throw new Error('Elenco del personale non valido');
    const n = b.map(p => ({ name: String(p.name || '').trim().slice(0, 60), role: String(p.role || '').trim().slice(0, 60), kind: p.kind == 'Comando' ? 'Comando' : 'Ufficio' })).filter(p => p.name);
    audit('Modifica personale ufficio e comando', 'extra', x.staff, n); x.staff = n; await persist(); return { ok: 1 };
  }
  if (k == 'POST minrest') { const h = +b.h; if (!(h >= 0 && h <= 48)) throw new Error('Riposo minimo non valido (0-48 ore)'); x.minRest = h; await persist(); return { ok: 1 }; }
  if (k == 'PUT teams') {
    if (!Array.isArray(b) || b.length != d.teams.length) throw new Error('Dati mute non validi');
    const n = b.map((t, i) => ({ id: d.teams[i].id, name: String(t.name || '').trim().slice(0, 30) || d.teams[i].name, members: [0, 1, 2].map(j => String((t.members || [])[j] || '').trim().slice(0, 60)) }));
    audit('Modifica mute', 'teams', d.teams, n); d.teams = n; await persist(); return { ok: 1 };
  }
  if (k == 'PUT shifts') {
    if (!b || !Array.isArray(b.stations) || !b.stations.length || b.stations.some(x => !String(x).trim()) || !Array.isArray(b.slots) || b.slots.some(x => !Number.isInteger(x.id) || !T.test(x.start) || !T.test(x.end) || x.start == x.end))
      throw new Error('Postazioni o orari non validi (entrata e uscita devono essere diverse)');
    const n = { stations: b.stations.map(String), slots: b.slots.map(x => ({ id: x.id, name: String(x.name || 'Turno'), start: x.start, end: x.end })) };
    audit('Modifica postazioni/orari', 'shifts', d.shifts, n); d.shifts = n; await persist(); return { ok: 1 };
  }
  if (k == 'POST preview') { const g = gen(b, d); return { issues: g.issues, out: g.out }; }   // verifica senza salvare
  if (k == 'PUT draft') { if (!b || !b.teams) throw new Error('Turnazione non valida'); audit('Bozza salvata', 'plan', d.schedule.draft, b); d.schedule.draft = b; await persist(); return { ok: 1 }; }
  if (k == 'POST publish') {                                   // pubblica solo senza conflitti
    const g = gen(d.schedule.draft, d); if (g.issues.length) throw new Error('Impossibile pubblicare: ' + g.issues.join(' | '));
    audit('Turnazione pubblicata', 'plan', pub, d.schedule.draft); d.schedule.published = d.schedule.draft; await persist(); return { ok: 1 };
  }
  if (k == 'POST unpublish') {                                 // la turnazione resta nello storico
    if (!pub) throw new Error('Nessuna turnazione pubblicata');
    audit('Turnazione rimossa dalla pubblicazione', 'plan', pub, null); d.schedule.published = null; await persist(); return { ok: 1 };
  }
  if (k == 'GET history') return d.history.map((h, i) => ({ i, ts: h.ts, user: h.user, type: h.type, kind: h.kind, name: h.kind == 'plan' ? ((h.new || h.old) || {}).name || '' : '', canRestore: h.kind == 'plan' && !!h.new })).reverse();
  const rs = u.match(/^history\/(\d+)\/restore$/);
  if (m == 'POST' && rs) {
    const h = d.history[+rs[1]]; if (!h || h.kind != 'plan' || !h.new) throw new Error('Versione non ripristinabile');
    const n = cp(h.new); audit('Ripristino in bozza', 'plan', d.schedule.draft, n); d.schedule.draft = n; await persist(); return { ok: 1 };
  }
  throw new Error('Operazione non supportata');
}

// Esporta il calendario pubblicato in CSV (si apre in Excel)
function exportCsv(list = S.cal, file = 'turni.csv') {   // di default tutto il calendario; con list solo quelle righe
  const q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const rows = [['Data', 'Giorno', 'Muta', 'Componenti', 'Postazione', 'Entrata', 'Uscita', 'Ispezione', 'Sostituzioni', 'Note', 'Stato']].concat(list.map(x => { const t = tm(x.team), w = x.status == 'Lavoro';
    return [fd(x.date), dn(x.date), t.name, t.members.filter(Boolean).join(', '), w ? S.shifts.stations[x.st] : '-', w ? fd(ds(x.s)) + ' ' + hm(x.s) : '-', w ? fd(ds(x.e)) + ' ' + hm(x.e) : '-', XI(x), XS(x), XN(x), x.status + (x.pr ? ' (prontezza operativa)' : '')]; }));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(l => l.map(q).join(';')).join('\r\n')], { type: 'text/csv' })); a.download = file; a.click();
}
