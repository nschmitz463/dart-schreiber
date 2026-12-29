const test = require('node:test');
const assert = require('node:assert/strict');
const { Engine: E, Bot } = require('./load.js');

const CFG = { start: 501, in: 'S', out: 'D', format: 'first', legs: 3, sets: 0 };
const game = (cfg = {}, n = 1, mode = 'x01', players) =>
  E.newGame({ id: 'g', at: 0, mode, cfg: { ...CFG, ...cfg }, players: players || Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })) });
const sum = (g, ...list) => list.forEach(s => E.push(g, { k: 'v', v: typeof s === 'number' ? { s } : s }));
const darts = (g, ...list) => list.forEach(c => E.push(g, { k: 'd', c }));
const at = (rest, cfg) => game({ start: rest, ...cfg });

/* ---------- Abnahmetest ---------- */

test('501 mit 180, 180, 141: Leg mit 9 Darts, Average 167,00', () => {
  const g = game();
  sum(g, 180, 180, { s: 141, n: 3, d: 1 });
  const S = E.replay(g), t = E.stats(S)[0];
  assert.equal(S.p[0].legs, 1);
  assert.equal(t.darts, 9);
  assert.equal(E.average(t).toFixed(2), '167.00');
  assert.deepEqual(t.best, { darts: 9, start: 501 });
  assert.equal(t.hf, 141);
  assert.equal(t.c180, 2);
  assert.equal(E.checkRate(t), 100);
});

test('Rest 32, Aufnahme 31 bei Double Out: Bust, Rest bleibt 32', () => {
  const g = at(32);
  sum(g, 31);
  const S = E.replay(g);
  assert.equal(S.rows[0].bust, true);
  assert.equal(S.p[0].rest, 32);
  assert.equal(S.rows[0].scored, 0);
  assert.equal(S.p[0].darts, 3);
});

test('Rest 40, Einzeldart 20, dann D10: gewonnen', () => {
  const g = at(40, { legs: 1 });
  darts(g, 'S20', 'D10');
  const S = E.replay(g);
  assert.equal(S.over, true);
  assert.equal(S.winner, 0);
  assert.equal(S.rows[0].n, 2);
});

test('Rest 20, Einzeldart 20 bei Double Out: Bust', () => {
  const g = at(20);
  darts(g, 'S20');
  const S = E.replay(g);
  assert.equal(S.rows[0].bust, true);
  assert.equal(S.p[0].rest, 20);
});

test('Rest 169: kein Finish, dafür Stellwurf', () => {
  assert.equal(E.canFinish(169, 3, 'D'), false);
  const s = E.suggest(169, 3, 'D');
  assert.equal(s.kind, 'setup');
  assert.deepEqual(s.route, ['T20', 'T20', 'S9']);
  assert.equal(s.leaves, 40);
});

test('Undo nach gewonnenem Leg stellt Rest, Legs, Startspieler und Statistik wieder her', () => {
  const g = game({}, 2);
  sum(g, 180, 60, 180, 60);
  const before = E.replay(g), stat = JSON.stringify(E.stats(before));
  sum(g, { s: 141, n: 3, d: 1 });
  let S = E.replay(g);
  assert.equal(S.p[0].legs, 1);
  assert.equal(S.starter, 1);
  assert.equal(S.active, 1);
  assert.equal(S.p[0].rest, 501);
  sum(g, 100);
  E.undo(g); E.undo(g);
  S = E.replay(g);
  assert.deepEqual(S, before);
  assert.equal(JSON.stringify(E.stats(S)), stat);
  E.redo(g); E.redo(g);
  assert.equal(E.replay(g).p[1].rest, 401);
  assert.equal(E.redo(g), false);
});

test('Speichern und Laden ergibt exakt denselben Stand', () => {
  const g = game({}, 2);
  sum(g, 60, 100); darts(g, 'T20', 'S5');
  const copy = JSON.parse(JSON.stringify(g));
  assert.deepEqual(E.replay(copy), E.replay(g));
  assert.deepEqual(copy.partial, ['T20', 'S5']);
  E.undo(copy); E.undo(copy); E.undo(copy);
  assert.equal(copy.visits.length, 1);
});

/* ---------- X01-Regeln ---------- */

test('Nicht checkbar bei Double Out: genau 169, 168, 166, 165, 163, 162, 159 unter 170', () => {
  const no = []; for (let r = 2; r <= 170; r++) if (!E.canFinish(r, 3, 'D')) no.push(r);
  assert.deepEqual(no, [159, 162, 163, 165, 166, 168, 169]);
  assert.equal(E.canFinish(171, 3, 'D'), false);
  assert.equal(E.canFinish(1, 3, 'D'), false);
});

test('Bust-Regeln je Check-out', () => {
  assert.equal(E.judgeX01(20, true, { out: 'S' }, { s: 19 }).bust, false);
  assert.equal(E.judgeX01(20, true, { out: 'M' }, { s: 19 }).bust, true);
  assert.equal(E.judgeX01(20, true, { out: 'S' }, { x: ['S20'] }).check, true);
  assert.equal(E.judgeX01(60, true, { out: 'M' }, { x: ['T20'] }).check, true);
  assert.equal(E.judgeX01(60, true, { out: 'D' }, { x: ['T20'] }).bust, true);
  assert.equal(E.judgeX01(50, true, { out: 'D' }, { x: ['D25'] }).check, true);
  assert.equal(E.judgeX01(25, true, { out: 'D' }, { x: ['S25'] }).bust, true);
  assert.equal(E.judgeX01(40, true, { out: 'D' }, { x: ['T20'] }).bust, true);
});

test('Double In: erst das Doppel öffnet', () => {
  const c = { in: 'D', out: 'D' };
  const j = E.judgeX01(501, false, c, { x: ['T20', 'D20', 'S20'] });
  assert.equal(j.after, 441); assert.equal(j.isIn, true);
  assert.equal(E.judgeX01(501, false, c, { x: ['T20', 'S20', 'M'] }).after, 501);
  assert.equal(E.judgeX01(501, false, c, { s: 0 }).isIn, false);
});

test('Antworten beim Auschecken: nur mögliche', () => {
  assert.deepEqual(E.checkOptions(40, 'D'), [{ n: 1, max: 1 }, { n: 2, max: 2 }, { n: 3, max: 3 }]);
  assert.deepEqual(E.checkOptions(100, 'D'), [{ n: 2, max: 1 }, { n: 3, max: 2 }]);
  assert.deepEqual(E.checkOptions(141, 'D'), [{ n: 3, max: 1 }]);
  assert.deepEqual(E.checkOptions(170, 'D'), [{ n: 3, max: 1 }]);
  assert.deepEqual(E.checkOptions(3, 'D').map(o => o.n), [2, 3]);
});

test('Darts auf Doppel bei verpassten Checks', () => {
  assert.equal(E.maxAttempts(40, 3, 'D', true, 'miss', 20), 3);
  assert.equal(E.maxAttempts(100, 3, 'D', true, 'miss', 60), 2);
  assert.equal(E.maxAttempts(170, 3, 'D', true, 'miss', 120), 1);
  assert.equal(E.maxAttempts(100, 3, 'D', true, 'miss', 26), 0);
  assert.equal(E.maxAttempts(32, 3, 'D', true, 'bust'), 3);
  assert.equal(E.maxAttempts(50, 3, 'D', true, 'miss', 0), 3);
  for (const [r, s] of [[101, 60], [141, 100], [121, 60], [180, 100], [100, 26]]) assert.ok(E.maxAttempts(r, 3, 'D', true, 'miss', s) <= 0, r + '/' + s);
  for (let r = 2; r <= 181; r++) assert.ok(E.maxAttempts(r, 3, 'D', true, 'bust') >= 0, 'Bust möglich bei ' + r);
  assert.equal(E.maxAttempts(182, 3, 'D', true, 'bust'), -1);
  const g = at(40, { legs: 1 });
  sum(g, { s: 0, d: 3 }, { s: 20, d: 1 }, { s: 20, n: 1, d: 1 });
  const t = E.stats(E.replay(g))[0];
  assert.equal(E.checkRate(t), 20);
  assert.equal(t.darts, 7);
});

test('Nicht erfasste Doppel verfälschen die Checkquote nicht', () => {
  const g = at(40, { legs: 1 });
  sum(g, 0, { s: 40, n: 1, d: 1 });
  assert.equal(E.checkRate(E.stats(E.replay(g))[0]), null);
});

test('Best of, Sets und Wechsel des Startspielers', () => {
  const g = game({ start: 40, format: 'best', legs: 3, sets: 3 }, 2);
  const win = { s: 40, n: 1, d: 1 };
  const starters = [];
  for (let i = 0; i < 4; i++) {
    const S = E.replay(g); starters.push(S.starter);
    if (S.active === 1) sum(g, 0);
    sum(g, win);
  }
  const S = E.replay(g);
  assert.deepEqual(starters, [0, 1, 0, 1]);
  assert.equal(S.over, true); assert.equal(S.winner, 0);
  assert.equal(S.p[0].sets, 2); assert.equal(S.p[0].allLegs, 4);
});

test('Handicap: eigener Startwert', () => {
  const g = game({}, 0, 'x01', [{ id: 'a', name: 'A', start: 301 }, { id: 'b', name: 'B' }]);
  sum(g, 60, 60);
  assert.deepEqual(E.replay(g).p.map(q => q.rest), [241, 441]);
});

test('Average zählt Bust-Darts mit null Punkten', () => {
  const g = at(100);
  sum(g, 60, { b: 1 }); darts(g, 'S20', 'S20');
  const t = E.stats(E.replay(g))[0];
  assert.equal(t.points, 60); assert.equal(t.darts, 8);
  assert.equal(E.average(t), 22.5);
});

/* ---------- Korrektur ---------- */

test('Korrektur berechnet spätere Aufnahmen neu und ist rücknehmbar', () => {
  const g = game({}, 2);
  sum(g, 60, 45, 100, 26);
  const before = JSON.stringify(g.visits);
  const plan = E.planEdit(g, 0, { s: 180 });
  assert.equal(plan.cut, 0);
  E.push(g, plan.op);
  assert.equal(E.replay(g).p[0].rest, 221);
  E.undo(g);
  assert.equal(JSON.stringify(g.visits), before);
  E.redo(g);
  assert.equal(E.replay(g).p[0].rest, 221);
});

test('Korrektur, die das Leg-Ende verschiebt, meldet betroffene Aufnahmen', () => {
  const g = game({ start: 100 }, 2);
  sum(g, 60, 45, { s: 40, n: 1, d: 1 }, 26, 26);
  assert.equal(E.replay(g).p[0].legs, 1);
  const plan = E.planEdit(g, 2, { s: 20, d: 0 });
  assert.equal(plan.cut, 2);
  E.push(g, plan.op);
  assert.equal(E.replay(g).p[0].rest, 20);
  assert.equal(g.visits.length, 3);
  E.undo(g);
  assert.equal(g.visits.length, 5);
});

/* ---------- Checkout-Hilfe ---------- */

test('Tabelle der Checkout-Wege: Summe stimmt, letzter Dart ist Doppel, alle Finishes abgedeckt', () => {
  for (let r = 2; r <= 170; r++) {
    if (!E.canFinish(r, 3, 'D')) { assert.equal(E.STANDARD[r], undefined); continue; }
    const w = E.STANDARD[r];
    assert.ok(w, 'fehlt ' + r);
    assert.equal(w.reduce((t, c) => t + E.DART[c].v, 0), r, String(r));
    assert.equal(E.DART[w[w.length - 1]].m, 2);
  }
  assert.deepEqual(E.suggest(170, 3, 'D').route, ['T20', 'T20', 'D25']);
  assert.deepEqual(E.suggest(40, 3, 'D').route, ['D20']);
});

test('Vorschläge sind für jede Regel und Dartzahl gültig', () => {
  for (const out of ['S', 'D', 'M']) for (let n = 1; n <= 3; n++) for (const fav of [0, 16, 7]) for (let r = 2; r <= 180; r++) {
    const s = E.suggest(r, n, out, fav);
    if (r > E.maxFinish(out)) { assert.equal(s, null); continue; }
    const j = E.judgeX01(r, true, { out }, { x: s.route });
    assert.ok(s.route.length <= n);
    if (E.canFinish(r, n, out)) { assert.equal(s.kind, 'finish'); assert.ok(j.check, [out, n, fav, r, s.route].join()); }
    else { assert.equal(s.kind, 'setup'); assert.equal(j.live, s.leaves); assert.equal(j.bust, false); }
  }
});

test('Lieblingsdoppel und verbleibende Darts', () => {
  assert.equal(E.suggest(52, 3, 'D', 20).route.at(-1), 'D20');
  assert.equal(E.suggest(110, 3, 'D', 16).route.at(-1), 'D16');
  assert.deepEqual(E.suggest(110, 2, 'D').route, ['T20', 'D25']);
  assert.deepEqual(E.suggest(50, 1, 'D').route, ['D25']);
  assert.deepEqual(E.suggest(60, 3, 'M').route, ['T20']);
});

/* ---------- Cricket ---------- */

const cricket = (variant, n = 2) => game({ variant, legs: 1 }, n, 'cricket');
const visit = (g, ...x) => E.push(g, { k: 'v', v: { x } });

test('Cricket Standard: schließen, punkten, gewinnen', () => {
  const g = cricket('std');
  visit(g, 'T20', 'T20', 'M');
  let S = E.replay(g);
  assert.equal(S.p[0].marks[20], 3); assert.equal(S.p[0].pts, 60); assert.equal(S.rows[0].count, 6);
  visit(g, 'T20', 'T20', 'S20');
  S = E.replay(g);
  assert.equal(S.p[1].pts, 0); assert.equal(S.rows[1].count, 3);
  visit(g, 'T19', 'T18', 'T17'); visit(g, 'M', 'M', 'M');
  visit(g, 'T16', 'T15', 'D25'); visit(g, 'M', 'M', 'M');
  assert.equal(E.replay(g).over, false);
  visit(g, 'S25');
  S = E.replay(g);
  assert.equal(S.over, true); assert.equal(S.winner, 0);
});

test('Cricket Standard: alles zu, aber hinten = noch kein Sieg', () => {
  const g = cricket('std');
  visit(g, 'T20', 'T19', 'T18'); visit(g, 'T17', 'T17', 'M');
  visit(g, 'T17', 'T16', 'T15'); visit(g, 'M', 'M', 'M');
  visit(g, 'D25', 'S25', 'M');
  let S = E.replay(g);
  assert.equal(S.p[1].pts, 51); assert.equal(S.over, false);
  visit(g, 'M', 'M', 'M'); visit(g, 'T20');
  S = E.replay(g);
  assert.equal(S.over, true); assert.equal(S.p[0].pts, 60);
});

test('Cut-Throat: Punkte gehen an Gegner mit offenem Feld, niedrigster Stand gewinnt', () => {
  const g = cricket('cut', 3);
  visit(g, 'T20', 'T20', 'M');
  const S = E.replay(g);
  assert.deepEqual(S.p.map(q => q.pts), [0, 60, 60]);
});

/* ---------- Training ---------- */

test('Around the Clock: 1 bis 20, dann Bull', () => {
  const g = game({}, 1, 'atc');
  for (let i = 1; i <= 18; i += 3) visit(g, 'S' + i, 'D' + (i + 1), 'T' + (i + 2));
  visit(g, 'S19', 'M', 'S20');
  assert.equal(E.replay(g).over, false);
  visit(g, 'S25');
  const S = E.replay(g);
  assert.equal(S.over, true); assert.equal(S.p[0].darts, 22);
});

test("Bob's 27: Treffer addieren, ohne Treffer einmal abziehen, Ende bei 0 oder weniger", () => {
  const g = game({}, 1, 'bobs');
  sum(g, { h: 2 }, { h: 0 });
  assert.equal(E.replay(g).p[0].score, 27 + 4 - 4);
  const z = game({}, 1, 'bobs');
  for (let i = 0; i < 5; i++) sum(z, { h: 0 });
  const S = E.replay(z);
  assert.equal(S.p[0].score, -3); assert.equal(S.over, true);
  const v = game({}, 1, 'bobs');
  for (let i = 0; i < 21; i++) sum(v, { h: 3 });
  assert.equal(E.replay(v).p[0].score, 1437);
  assert.equal(E.replay(v).over, true);
});

test('Checkout-Training: Aufgaben reproduzierbar, im Bereich und checkbar', () => {
  const g = game({ min: 60, max: 170, rounds: 10, seed: 7 }, 1, 'checkout');
  const S = E.replay(g);
  assert.equal(S.targets.length, 10);
  assert.ok(S.targets.every(r => r >= 60 && r <= 170 && E.canFinish(r, 3, 'D')));
  assert.deepEqual(E.replay(g).targets, S.targets);
  for (let i = 0; i < 10; i++) sum(g, i % 2 ? { c: 0 } : { c: 1, n: 3 });
  const Z = E.replay(g);
  assert.equal(Z.over, true); assert.equal(Z.p[0].score, 5);
});

test('Score-Training: zehn Aufnahmen', () => {
  const g = game({ rounds: 10 }, 1, 'score');
  for (let i = 0; i < 10; i++) sum(g, 60);
  const S = E.replay(g);
  assert.equal(S.over, true); assert.equal(E.average(E.stats(S)[0]), 60);
});

/* ---------- Computer ---------- */

const seeded = seed => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

test('Geometrie: Zielpunkt liegt im Zielfeld', () => {
  for (const c of Object.keys(E.DART)) {
    if (c === 'M' || c === 'S25') continue;
    const p = Bot.aim(c);
    assert.equal(Bot.fieldAt(p.x, p.y), c);
  }
  assert.equal(Bot.fieldAt(0, 171), 'M');
  assert.equal(Bot.fieldAt(0, 10), 'S25');
});

test('Stufen treffen ihren Average, schwache Stufen checken selten', () => {
  const rand = seeded(4711), out = [];
  for (let level = 1; level <= 10; level++) {
    const g = game({ legs: 400 }, 0, 'x01', [{ id: 'b', name: 'B', bot: level }]);
    let t = E.blank();
    for (let leg = 0; leg < 250; leg++) {
      const one = { ...g, cfg: { ...CFG, legs: 1 }, visits: [] };
      t = E.combine([t, E.stats(Bot.playOut(one, rand))[0]]);
    }
    out.push([E.average(t), E.checkRate(t)]);
    assert.ok(Math.abs(E.average(t) - Bot.levelAverage(level)) < 5, 'Stufe ' + level + ': ' + E.average(t));
  }
  assert.ok(out[0][1] < 6 && out[1][1] < 11, 'Checkquote schwacher Bots: ' + out[0][1] + ', ' + out[1][1]);
  for (let i = 1; i < 10; i++) assert.ok(out[i][1] > out[i - 1][1]);
});

test('Computer spielt jeden Modus zu Ende', () => {
  const rand = seeded(99), players = [{ id: 'a', name: 'A', bot: 6 }, { id: 'b', name: 'B', bot: 4 }];
  for (const [mode, cfg] of [['cricket', { variant: 'std' }], ['cricket', { variant: 'cut' }], ['atc', {}], ['bobs', {}], ['checkout', { min: 40, max: 120, rounds: 5, seed: 1 }], ['score', { rounds: 10 }], ['x01', { in: 'D', out: 'M' }]])
    assert.equal(Bot.playOut(game({ legs: 1, ...cfg }, 0, mode, players), rand).over, true, mode);
});

test('Undo überspringt Würfe des Computers', () => {
  const g = game({}, 2);
  sum(g, 60); E.push(g, { k: 'v', v: { x: ['S20', 'S5', 'S1'] }, bot: 1 });
  E.undo(g);
  assert.equal(g.visits.length, 0);
  E.redo(g);
  assert.equal(g.visits.length, 2);
  const h = game({}, 2);
  E.push(h, { k: 'v', v: { x: ['S20', 'S5', 'S1'] }, bot: 1 });
  assert.equal(E.undo(h), false);
});

/* ---------- Turnier ---------- */

test('K.-o.: Freilose, Aufstieg, Sieger für 3 bis 16 Spieler', () => {
  for (let n = 3; n <= 16; n++) {
    const t = { type: 'ko', players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })), results: {} };
    let B = E.tournament(t), played = 0;
    while (!B.done) {
      const m = B.rounds.flatMap(r => r.matches).find(m => m.ready && !m.res);
      assert.ok(m, 'offene Partie bei ' + n);
      t.results[m.id] = { w: m.a < m.b ? 0 : 1, a: 3, b: 1 }; played++;
      B = E.tournament(t);
    }
    assert.equal(played, n - 1); assert.equal(B.champion, 0);
    assert.equal(B.rounds.at(-1).name, 'Finale');
  }
});

test('Jeder gegen Jeden: jede Paarung genau einmal, Tabelle stimmt', () => {
  for (let n = 3; n <= 16; n++) {
    const t = { type: 'rr', players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })), results: {} };
    let B = E.tournament(t);
    const all = B.rounds.flatMap(r => r.matches);
    assert.equal(new Set(all.map(m => m.id)).size, n * (n - 1) / 2);
    B.rounds.forEach(r => { const s = r.matches.flatMap(m => [m.a, m.b]); assert.equal(new Set(s).size, s.length); });
    all.forEach(m => { t.results[m.id] = { w: m.a < m.b ? 0 : 1, a: m.a < m.b ? 3 : 0, b: m.a < m.b ? 0 : 3 }; });
    B = E.tournament(t);
    assert.equal(B.done, true); assert.equal(B.champion, 0);
    assert.deepEqual(B.table.map(r => r.won), Array.from({ length: n }, (_, i) => n - 1 - i));
  }
});

/* ---------- Partyspiele ---------- */

const party = (mode, cfg, n, visits = []) => E.replay({ mode, cfg, players: [...Array(n)].map((_, i) => ({ id: 'p' + i, name: 'P' + i })), visits: visits.map(x => ({ x })) });

test('Killer: Zahlen sind verschieden und bleiben bei gleicher Saat gleich', () => {
  for (let seed = 1; seed < 40; seed++) {
    const a = E.killerNumbers(seed, 8);
    assert.equal(new Set(a).size, 8); assert.ok(a.every(n => n >= 1 && n <= 20));
    assert.deepEqual(a, E.killerNumbers(seed, 8));
  }
});

test('Killer nur Doppel: erst eigenes Doppel, dann Leben nehmen, Eigentreffer kostet, Letzter gewinnt', () => {
  const cfg = { seed: 5, lives: 3, hit: 'D' }, [a, b, c] = E.killerNumbers(5, 3), d = n => 'D' + n, s = n => 'S' + n;
  let S = party('killer', cfg, 3, [[d(b), s(a), 'T' + a]]);
  assert.equal(S.p[0].killer, false); assert.deepEqual(S.p.map(q => q.lives), [3, 3, 3]);
  S = party('killer', cfg, 3, [[d(a), d(b), d(b)]]);
  assert.equal(S.p[0].killer, true); assert.deepEqual(S.p.map(q => q.lives), [3, 1, 3]); assert.equal(S.active, 1);
  S = party('killer', cfg, 3, [[d(a), d(b), d(a)]]);
  assert.deepEqual(S.p.map(q => q.lives), [2, 2, 3]);
  // B scheidet aus und wird übersprungen
  S = party('killer', cfg, 3, [[d(a), d(b), d(b)], ['M', 'M', 'M'], ['M', 'M', 'M'], [d(b), d(c), 'M']]);
  assert.deepEqual(S.p.map(q => q.lives), [3, 0, 2]); assert.equal(S.p[0].kills, 1); assert.equal(S.active, 2); assert.equal(S.over, false);
  S = party('killer', cfg, 3, [[d(a), d(b), d(b)], ['M', 'M', 'M'], ['M', 'M', 'M'], [d(b), d(c), 'M'], ['M', 'M', 'M'], [d(c), d(c)]]);
  assert.equal(S.over, true); assert.equal(S.winner, 0); assert.equal(E.stats(S)[0].kills, 2);
});

test('Killer alle Felder: Doppel nimmt zwei, Triple drei Leben, wer sich selbst trifft, kann ausscheiden', () => {
  const cfg = { seed: 9, lives: 3, hit: 'A' }, [a, b] = E.killerNumbers(9, 2);
  let S = party('killer', cfg, 2, [['S' + a, 'D' + b, 'M']]);
  assert.deepEqual(S.p.map(q => q.lives), [3, 1]);
  S = party('killer', cfg, 2, [['S' + a, 'T' + a]]);
  assert.equal(S.over, true); assert.equal(S.winner, 1); assert.equal(S.rows[0].x.length, 2);
});

test('Shanghai: nur die Zahl der Runde zählt, Einfach, Doppel und Triple gewinnen sofort', () => {
  const cfg = { rounds: 7 };
  let S = party('shanghai', cfg, 2, [['S1', 'T1', 'S20'], ['M', 'M', 'M'], ['D2', 'S1', 'S2']]);
  assert.deepEqual(S.p.map(q => q.score), [4 + 6, 0]);
  S = party('shanghai', cfg, 2, [['M', 'M', 'M'], ['T1', 'S1', 'D1']]);
  assert.equal(S.over, true); assert.equal(S.winner, 1);
  const all = []; for (let r = 1; r <= 7; r++) all.push(['S' + r, 'M', 'M'], ['D' + r, 'M', 'M']);
  S = party('shanghai', cfg, 2, all);
  assert.equal(S.over, true); assert.equal(S.winner, 1); assert.deepEqual(S.p.map(q => q.score), [28, 56]);
});

test('Halve-It: Punkte je Ziel, ohne Treffer halbieren und aufrunden', () => {
  const cfg = { start: 40 };
  let S = party('halve', cfg, 1, [['S15', 'T15', 'S16']]); assert.equal(S.p[0].score, 100);
  S = party('halve', cfg, 1, [['S15', 'M', 'M'], ['M', 'S15', 'M']]); assert.equal(S.p[0].score, 28);      // 55 halbiert
  S = party('halve', cfg, 1, [['S15', 'M', 'M'], ['S16', 'M', 'M'], ['S20', 'D3', 'D25']]); assert.equal(S.p[0].score, 71 + 56);
  assert.equal(E.HALVE.length, 9);
  S = party('halve', cfg, 2, [...Array(18)].map((_, i) => (i % 2 ? ['M', 'M', 'M'] : ['S15', 'S16', 'S17'])));
  assert.equal(S.over, true); assert.equal(S.winner, 0);
});

/* ---------- Teams, Doppel-Statistik, Rivale ---------- */

const duo = (a, b) => ({ id: 't-' + a, name: a + ' & ' + b, members: [{ id: a, name: a }, { id: b, name: b }] });

test('Teams: gemeinsamer Rest, Mitglieder wechseln sich ab, Werte je Person', () => {
  const g = { mode: 'x01', cfg: { ...CFG, start: 301, legs: 1 }, players: [duo('A', 'B'), duo('C', 'D')], visits: [['T20', 'T20', 'T20'], ['S1', 'M', 'M'], ['S20', 'S20', 'S20'], ['S5', 'M', 'M']].map(x => ({ x })) };
  let S = E.replay(g);
  assert.deepEqual(S.rows.map(r => E.personOf(S, r).id), ['A', 'C', 'B', 'D']);
  assert.equal(S.p[0].rest, 61); assert.equal(E.person(S).id, 'A');
  assert.equal(E.statOf(S, 0, 0).c180, 1); assert.equal(E.average(E.statOf(S, 0, 1)), 60); assert.equal(E.stats(S)[0].darts, 6);
  assert.deepEqual(E.seatOf(g.players, 'D'), { p: 1, m: 1 }); assert.equal(E.seatOf(g.players, 'X'), null);
  g.visits.push({ x: ['T15', 'D8'] }); S = E.replay(g);
  assert.equal(S.winner, 0); assert.equal(E.statOf(S, 0, 1).won, 1); assert.equal(E.stats(S)[0].best, null);
});

test('Doppel-Statistik: Ziel ist das Doppel, das genau checkt, auch bei Bobs 27', () => {
  const g = (visits, start = 40) => ({ mode: 'x01', cfg: { ...CFG, start, legs: 1 }, players: [{ id: 'a' }], visits: visits.map(x => ({ x })) });
  let t = E.stats(E.replay(g([['M', 'S20', 'M'], ['D10']])))[0];
  assert.deepEqual(t.dbl, { 20: [2, 0], 10: [2, 1] });
  t = E.stats(E.replay(g([['S10', 'M', 'D25']], 60)))[0];
  assert.deepEqual(t.dbl, { 25: [1, 1] });                                   // Rest 50 zählt erst mit dem letzten Dart
  t = E.stats(E.replay({ mode: 'bobs', cfg: {}, players: [{ id: 'a' }], visits: [{ x: ['D1', 'M', 'D1'] }, { h: 2 }] }))[0];
  assert.deepEqual(t.dbl, { 1: [3, 2] });                                    // alte Eingabe ohne einzelne Darts zählt nicht
  const sum = E.combine([{ ...E.blank(), dbl: { 16: [12, 6], 20: [30, 6] } }, { ...E.blank(), dbl: { 20: [10, 2], 5: [2, 2] } }]);
  const d = E.doubles(sum);
  assert.deepEqual(d.list.map(x => [x.code, x.att, x.hit]), [['D20', 40, 8], ['D16', 12, 6], ['D5', 2, 2]]);
  assert.equal(d.best.code, 'D16'); assert.equal(d.worst.code, 'D20');
});

test('Neun-Darter wird gezählt', () => {
  const S = E.replay({ mode: 'x01', cfg: { ...CFG, legs: 1 }, players: [{ id: 'a' }], visits: [['T20', 'T20', 'T20'], ['T20', 'T20', 'T20'], ['T20', 'T19', 'D12']].map(x => ({ x })) });
  assert.equal(E.stats(S)[0].nine, 1);
});

test('Rivale: startet beim bisherigen Average und folgt dem aktuellen Spiel', () => {
  const game = visits => E.replay({ mode: 'x01', cfg: { ...CFG, start: 1001 }, players: [{ id: 'a' }, { id: 'r', bot: 'auto', prior: 50 }], visits: visits.map(x => ({ x })) });
  assert.ok(Math.abs(Bot.rivalAverage(game([]), 50) - 50) < .01);
  const hot = [], cold = []; for (let i = 0; i < 5; i++) { hot.push(['T20', 'T20', 'S20'], ['M', 'M', 'M']); cold.push(['S5', 'M', 'M'], ['T20', 'T20', 'T20']); }
  const up = Bot.rivalAverage(game(hot), 50), down = Bot.rivalAverage(game(cold), 50);
  assert.ok(up > 65 && up < 140, String(up)); assert.ok(down < 42 && down >= 20, String(down));   // Darts des Rivalen zählen nicht mit
  assert.ok(Bot.sigmaFor(4.5) < Bot.sigmaFor(4) && Bot.sigmaFor(4.5) > Bot.sigmaFor(5)); assert.equal(Bot.sigmaFor(3), Bot.SIGMA[2]);
  let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let pts = 0, darts = 0;
  for (let i = 0; i < 60; i++) { const g = { mode: 'x01', cfg: { ...CFG, legs: 1 }, players: [{ id: 'a', bot: 6 }, { id: 'r', bot: 'auto', prior: 60 }], visits: [] }; const t = E.stats(Bot.playOut(g, rand))[1]; pts += t.points; darts += t.darts; }
  const avg = pts / darts * 3; assert.ok(avg > 52 && avg < 68, 'Average des Rivalen ' + avg);
});

test('Computer spielt alle Partyspiele bis zum Ende', () => {
  let seed = 3; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const [mode, cfg] of [['killer', { seed: 1, lives: 3, hit: 'D' }], ['killer', { seed: 2, lives: 5, hit: 'A' }], ['shanghai', { rounds: 7 }], ['halve', { start: 40 }]])
    for (let i = 0; i < 5; i++) assert.equal(Bot.playOut({ mode, cfg: { ...cfg, seed: i }, players: [7, 6, 8, 'auto'].map((bot, k) => ({ id: 'b' + k, bot, prior: 70 })), visits: [] }, rand).over, true, mode);
});

/* ---------- Mickey Mouse, Tic-Tac-Toe ---------- */

test('Mickey Mouse: Zahl zuerst, dann Doppel und Triple, ohne Punkte gewinnt, wer zuerst alles zu hat', () => {
  const cfg = { low: 12, points: false };
  assert.deepEqual(E.mickeyFields(cfg), [20, 19, 18, 17, 16, 15, 14, 13, 12, 'D', 'T', 25]);
  let S = party('mickey', cfg, 2, [['T20', 'D20', 'T5']]);
  assert.deepEqual([S.p[0].marks[20], S.p[0].marks.D, S.p[0].marks.T, S.p[0].pts], [3, 1, 1, 0]);
  S = party('mickey', cfg, 2, [['D19', 'D19', 'S3']]);                     // zweites Doppel schließt die 19, der Rest verfällt
  assert.deepEqual([S.p[0].marks[19], S.p[0].marks.D], [3, 0]);
  const m = ['M', 'M', 'M'], close = [['T20', 'T19', 'T18'], m, ['T17', 'T16', 'T15'], m, ['T14', 'T13', 'T12'], m, ['D1', 'D2', 'D3'], m, ['T1', 'T2', 'T3'], m, ['D25', 'S25']];
  S = party('mickey', cfg, 2, close);
  assert.equal(S.over, true); assert.equal(S.winner, 0); assert.equal(S.p[0].darts, 17); assert.equal(E.stats(S)[0].marks, 36);
});

test('Mickey Mouse mit Punkten: geschlossene Felder bringen Punkte, Sieg erst bei Punktgleichstand oder Führung', () => {
  const cfg = { low: 15, points: true };
  let S = party('mickey', cfg, 2, [['T20', 'S20', 'M']]); assert.equal(S.p[0].pts, 20);
  S = party('mickey', cfg, 2, [['T20', 'M', 'M'], ['T20', 'M', 'M'], ['S20', 'M', 'M']]); assert.equal(S.p[0].pts, 0);          // alle zu
  S = party('mickey', cfg, 2, [['D1', 'D1', 'D1'], ['M', 'M', 'M'], ['D7', 'M', 'M']]); assert.equal(S.p[0].pts, 14);           // Doppel zu: zählt seinen Wert
  const m = ['M', 'M', 'M'];
  S = party('mickey', cfg, 2, [m, ['T20', 'S20', 'M'], ['T20', 'T19', 'T18'], m, ['T17', 'T16', 'T15'], m, ['D1', 'D2', 'D3'], m, ['T1', 'T2', 'T3'], m, ['D25', 'S25', 'M']]);
  assert.equal(S.over, false);                                             // alles zu, aber 20 Punkte zurück
});

test('Tic-Tac-Toe: Feld gehört dem, der es zuerst schafft, drei in einer Reihe gewinnen', () => {
  const cfg = { seed: 4, need: 3, hit: 'A' }, g = E.tttGrid(4), t = i => 'T' + g[i], s = i => 'S' + g[i];
  assert.equal(new Set(g).size, 9); assert.equal(g[4], 25); assert.deepEqual(g, E.tttGrid(4));
  let S = party('ttt', cfg, 2, [[s(0), s(0), t(1)], [t(0), 'D' + g[2], 'M'], [s(0), 'M', 'M']]);
  assert.deepEqual(S.own, [1, 0, null, null, null, null, null, null, null]); assert.equal(S.p[0].marks[0], 2); assert.equal(S.p[1].marks[2], 2);
  S = party('ttt', cfg, 2, [[t(0), t(1), t(2)]]);
  assert.equal(S.over, true); assert.equal(S.winner, 0); assert.deepEqual(S.line, [0, 1, 2]);
  S = party('ttt', { ...cfg, need: 2 }, 2, [['D25', 'M', 'M']]); assert.equal(S.own[4], 0);
  S = party('ttt', { seed: 4, need: 1, hit: 'D' }, 2, [[t(0), s(1), 'D' + g[2]]]); assert.deepEqual(S.own.map(x => x === 0), [false, false, true, false, false, false, false, false, false]);
  // 0 1 0 / 0 1 1 / 1 0 0: keine Reihe, fünf Felder gegen vier
  S = party('ttt', { ...cfg, need: 1 }, 2, [[s(0), s(2), s(3)], [s(1), 'S25', s(5)], [s(7), s(8), 'M'], [s(6)]]);
  assert.equal(S.over, true); assert.equal(S.line, null); assert.equal(S.winner, 0);
});

test('Computer spielt Mickey Mouse und Tic-Tac-Toe zu Ende', () => {
  let seed = 11; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const [mode, cfg, n] of [['mickey', { low: 12, points: false }, 3], ['mickey', { low: 15, points: true }, 2], ['ttt', { need: 3, hit: 'A' }, 2], ['ttt', { need: 1, hit: 'D' }, 2]])
    for (let i = 1; i < 6; i++) assert.equal(Bot.playOut({ mode, cfg: { ...cfg, seed: i }, players: [7, 6, 8].slice(0, n).map((bot, k) => ({ id: 'b' + k, bot })), visits: [] }, rand).over, true, mode);
});

/* ---------- Wurfpositionen, Trefferbild ---------- */

test('Wurfpositionen: gespeichert, durch Undo, Redo und Korrektur mitgeführt, ältere Spielstände bleiben lesbar', () => {
  const g = E.newGame({ id: 'g', at: 0, mode: 'x01', cfg: CFG, players: [{ id: 'a' }] });
  E.push(g, { k: 'd', c: 'S20', pos: [3, 120] }); E.push(g, { k: 'd', c: 'T20' }); assert.deepEqual(g.spots, [[3, 120], null]);
  E.push(g, { k: 'd', c: 'S5', pos: [-30, 110] });
  assert.deepEqual(g.visits, [{ x: ['S20', 'T20', 'S5'], at: [[3, 120], null, [-30, 110]] }]); assert.deepEqual(g.spots, []);
  E.undo(g); assert.deepEqual([g.partial, g.spots], [['S20', 'T20'], [[3, 120], null]]);
  E.redo(g); assert.equal(g.visits[0].at[2][0], -30);
  E.push(g, E.planEdit(g, 0, { x: ['S1', 'S1', 'S1'], at: [[1, 1], [2, 2], [3, 3]] }).op); assert.equal(g.visits[0].at[0][0], 1);
  E.undo(g); assert.equal(g.visits[0].at[0][0], 3);
  E.push(g, { k: 'd', c: 'S1' }); E.push(g, { k: 'd', c: 'S1' }); E.push(g, { k: 'd', c: 'S1' }); assert.deepEqual(g.visits[1], { x: ['S1', 'S1', 'S1'] });
  const old = { ...E.newGame({ id: 'o', at: 0, mode: 'x01', cfg: CFG, players: [{ id: 'a' }] }), partial: ['S20'], undo: [{ k: 'd', c: 'S20' }] }; delete old.spots;
  E.push(old, { k: 'd', c: 'S5', pos: [1, 2] }); assert.deepEqual(old.spots, [null, [1, 2]]);
  E.undo(old); E.undo(old); assert.deepEqual([old.partial, old.visits], [[], []]);
});

test('Trefferbild: Ziele und mittlere Abweichung', () => {
  const at = (x, y) => [x, y], S = E.replay({ mode: 'x01', cfg: { ...CFG, legs: 1 }, players: [{ id: 'a' }], visits: [
    { x: ['S5', 'T20', 'S1'], at: [at(-30, 100), at(-10, 103), at(28, 97)] }, { x: ['S3', 'S11', 'T20'], at: [at(-10, -100), at(-130, 0), null] }] });
  const list = E.spots(S, 0);
  assert.deepEqual(list.map(q => q.aim), ['T20', 'T20', 'T20', 'T19', null]);
  const d = E.drift(list.filter(q => q.aim === 'T20'));
  assert.equal(d.n, 3); assert.equal(d.hits, 1); assert.equal(d.x, -4); assert.equal(d.y, -3);
  // Doppel in der eigenen Richtung: D11 liegt links, "außen" heißt also weiter links
  const c = E.replay({ mode: 'x01', cfg: { ...CFG, start: 22, legs: 1 }, players: [{ id: 'a' }], visits: [{ x: ['M', 'M', 'D11'], at: [at(-176, 0), at(-166, 20), at(-166, 0)] }] });
  const q = E.drift(E.spots(c, 0)); assert.equal(q.hits, 1); assert.ok(Math.abs(q.y - 10 / 3) < 1e-9 && Math.abs(q.x - 20 / 3) < 1e-9, JSON.stringify(q));
});

/* ---------- Dartabend ---------- */

test('Plätze: Sieger zuerst, Gleichstand teilt sich den Platz, Killer nach Ausscheiden', () => {
  const x = (n, visits, cfg = {}) => E.replay({ mode: 'x01', cfg: { ...CFG, start: 101, legs: 1, ...cfg }, players: [...Array(n)].map((_, i) => ({ id: 'p' + i, name: 'P' + i })), visits: visits.map(v => ({ x: v })) });
  assert.deepEqual(E.places(x(4, [['T20', 'S1', 'M'], ['S20', 'M', 'M'], ['T20', 'M', 'M'], ['S20', 'M', 'M'], ['D20']])), [1, 3, 2, 3]);
  const num = E.killerNumbers(5, 3).map(n => 'D' + n), m = ['M', 'M', 'M'];
  assert.deepEqual(E.places(party('killer', { seed: 5, lives: 1, hit: 'D' }, 3, [[num[0], num[2], 'M'], m, [num[1]]])), [1, 2, 3]);
  assert.deepEqual(E.places(party('score', { rounds: 1 }, 3, [['S20', 'M', 'M'], ['S20', 'M', 'M'], ['S5', 'M', 'M']])), [1, 1, 3]);
});

test('Abendtabelle: 3 Punkte je Sieg, 1 für Platz zwei ab drei Seiten, Teams, Computer und Auszeichnungen', () => {
  const P = n => ({ id: n, name: n, color: '#fff' }), x01 = (players, visits, cfg = {}) => E.replay({ mode: 'x01', cfg: { ...CFG, start: 170, legs: 1, ...cfg }, players, visits: visits.map(v => ({ x: v })) }), m = ['M', 'M', 'M'];
  const list = [
    x01([P('A'), P('B')], [['T20', 'T20', 'D25']]),                                                   // A gewinnt
    x01([P('A'), P('B'), P('C')], [m, ['T20', 'T20', 'D25']]),                                        // B gewinnt, A und C gleichauf Zweite
    x01([{ id: 't1', name: 'A & C', members: [P('A'), P('C')] }, { id: 't2', name: 'B & D', members: [P('B'), P('D')] }], [m, m, ['T20', 'T20', 'D25']]),
    x01([P('B'), { id: 'bot5', name: 'Computer', bot: 5 }], [['T20', 'T20', 'D25']]),                 // nur gegen den Computer: keine Punkte
    E.replay({ mode: 'score', cfg: { rounds: 1 }, players: [P('D'), P('C')], visits: [{ x: ['T20', 'T20', 'T20'] }, { x: ['T20', 'T20', 'T20'] }] }),
    x01([P('A'), P('B')], [m])                                                                         // nicht beendet
  ];
  const { rows, awards } = E.evening(list);
  assert.deepEqual(rows.map(r => [r.name, r.points, r.won, r.games]), [['A', 7, 2, 3], ['C', 5, 1, 3], ['B', 3, 1, 3], ['D', 1, 0, 2]]);
  assert.deepEqual(rows.map(r => r.place), [1, 2, 3, 4]);
  assert.equal(awards.finish.value, 170); assert.deepEqual(awards.finish.who.map(r => r.name), ['A', 'C', 'B']);
  assert.equal(awards.max.value, 1); assert.deepEqual(awards.max.who.map(r => r.name), ['C', 'D']); assert.equal(awards.wins.who[0].name, 'A'); assert.equal(awards.average, null);
  assert.deepEqual(E.evening([]).rows, []);
});

/* ---------- Bingo ---------- */

test('Bingo: eigene Karte je Spieler, gleich aufgebaut, bei gleicher Saat immer dieselbe', () => {
  for (const size of [3, 4, 5]) for (const mix of [false, true]) {
    const kinds = new Set(), seen = new Set();
    for (let seed = 1; seed < 30; seed++) for (let i = 0; i < 8; i++) {
      const c = E.bingoCard(seed, i, { size, mix }); assert.deepEqual(c, E.bingoCard(seed, i, { size, mix }));
      assert.equal(c.length, size * size); assert.equal(new Set(c).size, size * size, 'kein Feld doppelt: ' + c);
      assert.equal(c.filter(f => f === '25').length, 1); assert.equal(c.includes('*'), size === 5);
      if (size === 5) assert.equal(c[12], '*'); if (size === 3) assert.equal(c[4], '25');
      kinds.add([c.filter(f => f[0] === 'D').length, c.filter(f => f[0] === 'T').length].join()); seen.add(c.join());
    }
    assert.deepEqual([...kinds], [{ 3: ['0,0', '2,1'], 4: ['0,0', '3,2'], 5: ['3,0', '6,3'] }[size][+mix]]);   // für alle gleich schwer
    assert.equal(seen.size, 29 * 8);
  }
});

test('Bingo: jeder Treffer stempelt nur die eigene Karte, Reihe, Spalte oder Diagonale gewinnt', () => {
  const cfg = { seed: 3, size: 3, goal: 'line', mix: false }, [a, b] = [0, 1].map(i => E.bingoCard(3, i, cfg)), m = ['M', 'M', 'M'];
  let S = party('bingo', cfg, 2, [['T' + a[0], 'S' + a[0], 'M']]);
  assert.deepEqual([S.p[0].score, S.p[0].left, S.p[1].score, S.active], [1, 2, 0, 1]);
  S = party('bingo', cfg, 2, [['S' + a[0], 'S25', 'D' + a[8]]]);
  assert.equal(S.over, true); assert.equal(S.winner, 0); assert.deepEqual(S.p[0].line, [0, 4, 8]); assert.equal(E.stats(S)[0].best.darts, 3);
  S = party('bingo', cfg, 2, [m, ['S' + b[2], 'S' + b[5], 'M'], m, ['S' + b[8]]]);
  assert.equal(S.winner, 1); assert.equal(S.rows.at(-1).x.length, 1); assert.deepEqual(E.places(S), [2, 1]);
  S = party('bingo', { ...cfg, goal: 'full' }, 1, [a.slice(0, 3), a.slice(3, 6), a.slice(6)].map(r => r.map(f => 'S' + f)));
  assert.equal(S.over, true); assert.equal(S.rows.length, 3); assert.equal(S.p[0].line, null);
});

test('Bingo mit Doppel und Triple: genau das Feld zählt, 5 × 5 hat eine freie Mitte', () => {
  const cfg = { seed: 8, size: 5, goal: 'line', mix: true }, c = E.bingoCard(8, 0, cfg), d = c.find(f => f[0] === 'D'), t = c.find(f => f[0] === 'T');
  let S = party('bingo', cfg, 1); assert.equal(S.p[0].score, 1); assert.equal(S.p[0].left, 4);
  S = party('bingo', cfg, 1, [['S' + t.slice(1), 'M', 'M']]); assert.equal(S.p[0].hit[c.indexOf(t)], false);
  S = party('bingo', cfg, 1, [[d, t, 'M']]); assert.deepEqual([S.p[0].hit[c.indexOf(d)], S.p[0].hit[c.indexOf(t)]], [true, true]);
});

test('Computer spielt Bingo zu Ende', () => {
  let seed = 21; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, darts = {};
  for (const size of [3, 4, 5]) for (const goal of ['line', 'full']) for (const mix of [false, true]) for (let i = 1; i < 4; i++) {
    const S = Bot.playOut({ mode: 'bingo', cfg: { size, goal, mix, seed: i }, players: [6, 5].map((bot, k) => ({ id: 'b' + k, bot })), visits: [] }, rand);
    assert.equal(S.over, true); (darts[[size, goal, mix]] ||= []).push(S.rows.length / 2);
  }
  for (const k in darts) assert.ok(Math.max(...darts[k]) < 80, k + ' dauert zu lange: ' + darts[k]);
});

/* ---------- Schnapszahl ---------- */

test('Schnapszahl: 11 bis 99 und 111, 111 zählt doppelt, der letzte Dart muss treffen', () => {
  const S = (goal, ...v) => party('schnaps', { goal }, 2, v), m = ['S1', 'M', 'S1'];
  let s = S(3, ['S20', 'S5', 'S8']); assert.deepEqual([s.p[0].score, s.p[0].hits, s.rows[0].lucky, s.active], [1, 1, true, 1]);
  assert.equal(S(3, ['S11', 'M', 'M']).p[0].score, 0); assert.equal(S(3, ['M', 'M', 'S11']).p[0].score, 1); assert.equal(S(3, ['M', 'M', 'M']).p[0].score, 0);
  s = S(3, ['T20', 'T17', 'M'], ['T20', 'S20', 'S20']); assert.deepEqual(s.p.map(q => q.score), [0, 0]);
  s = S(3, ['T20', 'S11', 'D20'], m, ['S20', 'S1', 'S1']); assert.deepEqual([s.p[0].score, s.over, s.winner], [3, true, 0]); assert.deepEqual(E.places(s), [1, 2]);
  // Vorschläge für den letzten Dart ergeben immer eine Schnapszahl, einfache Felder zuerst
  assert.deepEqual(E.schnapsAims(25), [['S8', 33], ['S19', 44], ['D15', 55]]); assert.deepEqual(E.schnapsAims(120), []);
  for (let sum = 0; sum <= 110; sum++) { const a = E.schnapsAims(sum); assert.ok(a.length, 'Summe ' + sum); a.forEach(([c, goal]) => { assert.equal(sum + E.DART[c].v, goal); assert.ok(E.REPDIGIT.includes(goal)); }); }
});

test('Schnapszahl: Aufgaben hängen an der Aufnahme, Undo und Redo nehmen sie mit', () => {
  const g = game({ goal: 5 }, 3, 'schnaps'), gift = { to: 2, task: 'Erzähl einen Witz' };
  darts(g, 'S20', 'S5', 'S8'); E.push(g, { k: 'g', i: 0, gift, bot: 1 });
  let S = E.replay(g); assert.deepEqual([S.p[2].got, S.rows[0].gift, S.active], [1, gift, 1]); assert.equal(E.stats(S)[2].got, 1);
  E.undo(g); S = E.replay(g); assert.equal(S.rows.length, 0); assert.deepEqual(g.partial, ['S20', 'S5']); assert.equal(S.p[2].got, 0);
  E.redo(g); S = E.replay(g); assert.deepEqual([S.p[2].got, S.p[0].score], [1, 1]);
  assert.deepEqual(E.replay(JSON.parse(JSON.stringify(g))).rows[0].gift, gift);
});

test('Computer spielt Schnapszahl in vernünftiger Zeit zu Ende', () => {
  let seed = 5; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const bot of [1, 5, 10]) for (let i = 0; i < 6; i++) { const S = Bot.playOut({ mode: 'schnaps', cfg: { goal: 5 }, players: [{ id: 'a', bot }, { id: 'b', bot }], visits: [] }, rand); assert.ok(S.over && S.rows.length < 160, `Stufe ${bot}: ${S.rows.length} Aufnahmen`); }
});

/* ---------- Trainingsplan ---------- */

test('Trainingsplan: schwache Doppel zuerst, Umfang nach Dauer, gleiche Angaben ergeben denselben Plan', () => {
  const dbl = { 20: [100, 20], 16: [80, 3], 8: [60, 14], 10: [50, 2], 18: [40, 9], 12: [40, 8], 4: [40, 9] }, f = p => p.blocks.filter(b => b.k === 'dbl').map(b => b.f);
  const p = E.planFor({ dbl, average: 45, seed: 7 }); assert.deepEqual(p, E.planFor({ dbl, average: 45, seed: 7 }));
  assert.deepEqual(f(p).slice(0, 2).sort((a, b) => a - b), [10, 16]); assert.equal(p.why.find(w => w.f === 16).weak, true);
  for (const [min, visits] of [[5, 12], [10, 24], [20, 48]]) { const t = E.planTasks(E.planFor({ dbl, minutes: min, seed: 3 })); assert.equal(t.length, visits); assert.equal(t[0].k, 'score'); assert.equal(t.at(-1).k, 'out'); }
  assert.equal(new Set(f(p)).size, 3);
  // Was gestern dran war, rückt nach hinten, ein sehr schwaches Doppel darf trotzdem bleiben
  const next = E.planFor({ dbl, average: 45, seed: 8, recent: [{ f: f(p), made: 2, tries: 6 }] }); assert.notDeepEqual(f(next).sort(), f(p).sort()); assert.ok(f(next).some(x => [10, 16].includes(x)));
  // Ohne Daten die wichtigsten Doppel
  assert.deepEqual(f(E.planFor({ seed: 1 })), [20, 16, 8]); assert.equal(E.planFor({}).usual, null);
});

test('Trainingsplan: Checkouts sind machbar, enden auf den Doppeln des Tages und passen sich an', () => {
  const outs = p => p.blocks.at(-1).list;
  for (const average of [null, 20, 40, 60, 75, 95]) for (let seed = 1; seed < 40; seed++) {
    const p = E.planFor({ average, seed, minutes: [5, 10, 20][seed % 3] }), list = outs(p), days = p.blocks.filter(b => b.k === 'dbl').map(b => b.f);
    assert.equal(list.length, p.blocks.at(-1).n); assert.equal(new Set(list.map(x => x[0])).size, list.length, 'keine Zahl doppelt');
    for (const [r, f] of list) { assert.ok(E.canFinish(r, 3, 'D'), String(r)); assert.ok(days.includes(f)); }
    assert.ok(list.filter(([r, f]) => E.suggest(r, 3, 'D', f).route.at(-1) === 'D' + f).length >= list.length * .6, `${average} ${seed} ${JSON.stringify(list)}`);
  }
  const level = (average, made, tries) => E.planFor({ average, recent: [{ f: [], made, tries }] }).level;
  assert.deepEqual([level(45, 2, 12), level(45, 7, 12), level(45, 0, 12), level(45, 3, 3), level(20, 0, 12), level(95, 12, 12)], [1, 2, 0, 1, 0, 4]);
  assert.ok(outs(E.planFor({ average: 20 })).every(x => x[0] <= 40)); assert.ok(outs(E.planFor({ average: 95 })).every(x => x[0] >= 81));
});

test('Trainingsplan: Ablauf, Werte je Teil, Doppelstatistik und Trefferbild', () => {
  const cfg = { min: 5, blocks: [{ k: 'score', f: 20, n: 1 }, { k: 'dbl', f: 16, n: 2 }, { k: 'out', n: 2, list: [[32, 16], [60, 20]] }] }, v = [['T20', 'S20', 'S5'], ['D16', 'S16', 'D16'], ['M', 'M', 'D8'], ['S16', 'D8'], ['S20', 'S20', 'D10']];
  const g = game({}, 1, 'plan'); g.cfg = cfg;
  v.slice(0, 4).forEach(x => darts(g, ...x)); let S = E.replay(g); assert.equal(S.over, false); assert.equal(S.tasks[S.p[0].round].rest, 60); assert.equal(S.rows.length, 4, 'ein Check beendet die Aufnahme');
  darts(g, ...v[4]); S = E.replay(g); assert.equal(S.over, true); assert.equal(S.winner, 0);
  const t = E.stats(S)[0]; assert.deepEqual([t.sp, t.sn, t.hits, t.dd, t.made, t.tries, t.hf, t.score], [85, 1, 2, 6, 2, 2, 60, 4]);
  assert.deepEqual(t.dbl[16], [7, 2]); assert.deepEqual(t.dbl[8], [1, 1]); assert.deepEqual(t.dbl[10], [1, 1]);
  assert.deepEqual(E.planResult(S).map(b => [b.k, b.visits, b.darts, b.hits, b.points]), [['score', 1, 3, 0, 85], ['dbl', 2, 6, 2, 0], ['out', 2, 5, 2, 92]]);
  const pos = (code, x, y) => ({ k: 'd', c: code, pos: [x, y] }), h = game({}, 1, 'plan'); h.cfg = cfg; ['T20', 'S20', 'S20'].forEach(c => E.push(h, pos(c, 4, 100))); E.push(h, pos('S16', 50, -120));
  assert.deepEqual(E.spots(E.replay(h), 0).map(q => q.aim), ['T20', 'T20', 'T20']);
  E.push(h, pos('M', 0, 0)); E.push(h, pos('M', 0, 0)); assert.equal(E.spots(E.replay(h), 0)[3].aim, 'D16');
});
