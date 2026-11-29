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
    if (d >= 6) { out.push({ date: iso(t), team: p.team, status: 'Riposo' }); continue; }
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
if (typeof module !== "undefined") module.exports = { gen };   // funziona sia nel browser sia in Node
