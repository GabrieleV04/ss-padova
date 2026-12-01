// Generatore del calendario: trasforma una turnazione in assegnazioni giornaliere e verifica i vincoli.
const DAY = 864e5;
const utc = s => Date.parse(s + 'T00:00:00Z');            // 'AAAA-MM-GG' -> millisecondi (UTC, niente fusi orari)
const iso = t => new Date(t).toISOString().slice(0, 10);   // millisecondi -> 'AAAA-MM-GG'
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);    // 'HH:MM' -> minuti

/* plan = { name, start, end, teams:[{ team, cycleStart, pattern:[6 x {st, sl}] }] }
   Ritorna { out: assegnazioni, issues: problemi }. Se un dato manca segnala l'errore, non inventa nulla. */
function gen(plan, { teams, shifts }) {
  const out = [], I = new Set(), tn = id => (teams.find(t => t.id == id) || { name: '?' }).name;
  if (!plan) return { out, issues: ['Nessuna turnazione'] };

  // 1) Controllo date e mute
  const a = utc(plan.start), b = utc(plan.end), ok = a <= b;
  if (!ok) I.add('Date non valide: controlla data di inizio e di fine');
  else if ((b - a) / DAY > 400) I.add('Periodo troppo lungo (massimo 400 giorni)');
  const seen = new Set();
  const tl = (plan.teams || []).filter(p => {
    if (seen.has(p.team)) { I.add(`Muta ${tn(p.team)} inserita due volte`); return false; }
    seen.add(p.team);
    if (isNaN(utc(p.cycleStart))) { I.add(`Muta ${tn(p.team)}: data di inizio ciclo non valida`); return false; }
    return true;
  });

  // 2) Ciclo 6 giorni di lavoro + 2 di riposo, calcolato dalla data di inizio ciclo di ogni muta
  if (ok && !I.size) for (let t = a; t <= b; t += DAY) for (const p of tl) {
    const d = (((t - utc(p.cycleStart)) / DAY) % 8 + 8) % 8;          // posizione nel ciclo: 0-5 lavoro, 6-7 riposo
    if (d >= 6) { out.push({ date: iso(t), team: p.team, status: 'Riposo', pr: d == 6 }); continue; }   // d==6: primo riposo = prontezza operativa
    const x = (p.pattern || [])[d], sl = x && shifts.slots.find(s => s.id == x.sl);
    if (!sl || !shifts.stations[x.st]) { I.add(`Muta ${tn(p.team)}: il giorno ${d + 1} del ciclo non ha postazione e turno validi`); continue; }
    const s = t + mins(sl.start) * 6e4; let e = t + mins(sl.end) * 6e4;
    if (e <= s) e += DAY;                                              // turno notturno: finisce il giorno dopo
    out.push({ date: iso(t), team: p.team, status: 'Lavoro', st: x.st, sl: sl.id, s, e });
  }

  // 3) Sovrapposizioni: stessa postazione usata da due mute, o stessa muta con due turni insieme
  const check = (key, msg) => {
    const g = {}; out.filter(x => x.status == 'Lavoro').forEach(x => (g[key(x)] ??= []).push(x));
    for (const k in g) {
      const l = g[k].sort((p, q) => p.s - q.s); let m = l[0];
      for (const x of l.slice(1)) { if (x.s < m.e) I.add(msg(m, x)); if (x.e > m.e) m = x; }
    }
  };
  check(x => 's' + x.st, (m, x) => `Sovrapposizione in ${shifts.stations[x.st]}: Muta ${tn(m.team)} e Muta ${tn(x.team)} il ${iso(x.s)}`);
  check(x => 't' + x.team, (m, x) => `Muta ${tn(x.team)}: turni sovrapposti il ${iso(x.s)}`);

  out.sort((p, q) => p.date < q.date ? -1 : p.date > q.date ? 1 : p.team - q.team);
  const all = [...I];
  return { out, issues: all.length > 20 ? all.slice(0, 20).concat(`...e altri ${all.length - 20} problemi`) : all };
}
// Prospetto "6 montanti + 2 riposi" (dalla foto): siti, turni e percorso di ogni muta
const PRESET = {
  shifts: { stations: ['Dinamica Centro (PD01)', 'Turrini (PD04)', 'Ghetto Ebraico (PD03)'],
    slots: [['19:00', '01:00'], ['19:00', '01:00'], ['13:00', '19:00'], ['07:00', '13:00'], ['01:00', '07:00'], ['01:00', '07:00']].map((x, i) => ({ id: i + 1, name: 'Turno ' + (i + 1), start: x[0], end: x[1] })) },
  // Righe del prospetto: 1 Dinamica Centro 19-01, 2 Turrini 19-01, 3 Ghetto 13-19, 4 Ghetto 07-13, 5 Dinamica Centro 01-07, 6 Ghetto 01-07
  pattern: [{ st: 0, sl: 1 }, { st: 1, sl: 2 }, { st: 2, sl: 3 }, { st: 2, sl: 4 }, { st: 0, sl: 5 }, { st: 2, sl: 6 }]
};
// Giorno 1: D alla riga 1, E alla 2, F alla 3, G alla 4, H alla 5, A alla 6, B prima a riposo (prontezza operativa), C seconda a riposo
function presetPlan(day1, teams) {
  return { name: 'Turnazione dal ' + day1.split('-').reverse().join('/'), start: day1, end: iso(utc(day1) + 55 * DAY),
    teams: teams.map(t => ({ team: t.id, cycleStart: iso(utc(day1) - ((t.id + 4) % 8) * DAY), pattern: PRESET.pattern })) };
}

// Candidati alla sostituzione di un'assenza ab={id,date,team,person}. Esclude chi è assente, ha già una sostituzione, ha turni sovrapposti
// o non rispetta il riposo minimo (ex.minRest ore). Ordine: compatibili prima; poi prontezza operativa, riposo, altri turni compatibili.
function candidates(cal, teams, ex, ab) {
  const x = cal.find(o => o.date == ab.date && o.team == ab.team && o.status == 'Lavoro'); if (!x) return [];
  const rest = (ex.minRest ?? 11) * 36e5, hh = ms => new Date(ms).toISOString().slice(11, 16), res = [];
  const subs = n => ex.abs.filter(a => a.sub && a.sub.name == n && a.id != ab.id);          // sostituzioni già assunte da n
  for (const t of teams) { if (t.id == ab.team) continue;                                   // la stessa muta sta lavorando quel turno
    const mine = cal.filter(o => o.team == t.id), own = mine.find(o => o.date == ab.date);
    for (const name of t.members.filter(Boolean)) {
      const busy = mine.filter(o => o.status == 'Lavoro').map(o => [o.s, o.e]).concat(subs(name).map(a => cal.find(o => o.date == a.date && o.team == a.team && o.status == 'Lavoro')).filter(Boolean).map(o => [o.s, o.e])), why = [];
      if (ex.abs.some(a => a.date == ab.date && a.person == name)) why.push('assente in questa data');
      if (subs(name).some(a => a.date == ab.date)) why.push("già impegnato in un'altra sostituzione");
      if (busy.some(([s, e]) => s < x.e && e > x.s)) why.push('turno sovrapposto');
      else if (busy.some(([s, e]) => (e <= x.s && x.s - e < rest) || (s >= x.e && s - x.e < rest))) why.push('riposo minimo non rispettato');
      const w = own && own.status == 'Lavoro';
      res.push({ name, team: t, own, ok: !why.length, why, pri: !own ? 3 : w ? 2 : own.pr ? 0 : 1,
        status: !own ? 'Non in turnazione' : w ? 'Lavora ' + hh(own.s) + '–' + hh(own.e) : own.pr ? 'Riposo (prontezza operativa)' : 'Riposo' });
    }
  }
  return res.sort((a, b) => b.ok - a.ok || a.pri - b.pri || a.name.localeCompare(b.name, 'it'));
}
if (typeof module !== "undefined") module.exports = { gen, presetPlan, PRESET, candidates };
