// Bedient die App wie ein Mensch in Chromium. Start: npm run e2e
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const URL = 'file://' + path.join(__dirname, '..', 'index.html');
let browser;
test.before(async () => { browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}); });
test.after(async () => { await browser.close(); });

async function open(width = 360, height = 640) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'de-DE', hasTouch: width < 700 });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  page.problems = [];
  page.on('pageerror', e => page.problems.push(e.message));
  page.on('console', m => m.type() === 'error' && page.problems.push(m.text()));
  page.on('dialog', d => { page.problems.push('Browser-Popup: ' + d.message()); d.dismiss(); });
  page.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) page.problems.push('Netzwerkzugriff: ' + r.url()); });
  await page.goto(URL);
  page.key = async (...labels) => { for (const l of labels) await page.click(`#pad .key:text-is("${l}")`); };
  page.ask = n => page.click(`#pad.ask .key:text-is("${n}")`);
  page.big = i => page.textContent(`.slab[data-p="${i}"] .big span`);
  page.start = (players, cfg = {}, mode = 'x01') => page.evaluate(([players, cfg, mode]) => startGame({ mode, cfg: { ...MODE[mode].cfg, ...cfg },
    players: players.map((n, i) => (typeof n === 'number' ? botPlayer(n) : { id: 'p' + (i + 1), name: n, color: COLORS[i][0], fav: 0 })) }), [players, cfg, mode]);
  page.done = async () => { assert.deepEqual(page.problems, []); await context.close(); };
  return page;
}

test('Oberfläche', { concurrency: 4 }, async t => {
  const run = (name, fn) => t.test(name, { timeout: 30000 }, fn);
  const all = [];
  const add = (name, fn) => all.push(run(name, fn));

  add('501 mit 180, 180, 141: 9 Darts, Average 167,00', async () => {
    const p = await open();
    await p.click('a.tile:has-text("501")');
    await p.click('[aria-label="Spieler 2 entfernen"]');
    await p.click('[data-k="Legs-"]'); await p.click('[data-k="Legs-"]');
    await p.click('text=Spiel starten');
    await p.key('180', '180');
    assert.equal(await p.big(0), '141');
    assert.equal((await p.locator('.way').textContent()).replace(/\s/g, ''), 'T20T19D12');
    await p.key('1', '4', '1', 'Eintragen');
    await p.waitForSelector('.result');
    const text = await p.textContent('.page');
    assert.match(text, /Average167,00/); assert.match(text, /Bestes Leg9 Darts \(501\)/); assert.match(text, /Checkquote100,0/);
    await p.done();
  });

  add('Bust: Rest 32, Aufnahme 31', async () => {
    const p = await open();
    await p.start(['Max', 'Lea'], { start: 32 });
    await p.key('3', '1');
    assert.match(await p.textContent('#strip'), /Bust/);
    await p.key('Eintragen'); await p.ask(0);
    assert.equal(await p.big(0), '32');
    assert.match(await p.textContent('#strip'), /Bust\. Max bleibt bei 32/);
    await p.done();
  });

  add('Rest 40: Einzeldart 20, dann D10 gewinnt. Rest 20: Einzeldart 20 ist Bust', async () => {
    const p = await open();
    await p.start(['Max'], { start: 40, legs: 1 });
    await p.click('[aria-label="Einzeldart"]');
    await p.key('20');
    assert.equal(await p.big(0), '20');
    assert.equal(await p.textContent('.way'), 'D10');
    await p.key('Double', '10');
    await p.waitForSelector('.result');
    await p.evaluate(() => { location.hash = '#/'; });
    await p.start(['Max'], { start: 20 });
    await p.key('20');
    assert.equal(await p.big(0), '20');
    assert.match(await p.textContent('#strip'), /Bust/);
    await p.done();
  });

  add('Aufnahme 179 wird am Eingabefeld abgelehnt, Rest 169 zeigt Kein Finish', async () => {
    const p = await open();
    await p.start(['Max', 'Lea'], { start: 169 });
    assert.match(await p.textContent('.way'), /Kein Finish.*T20.*auf 40/);
    await p.key('1', '7', '9', 'Eintragen');
    assert.match(await p.textContent('#strip [role=alert]'), /179 ist mit drei Darts nicht möglich/);
    assert.equal(await p.big(0), '169');
    await p.key('6', '0', 'Eintragen');
    assert.equal(await p.big(0), '109');
    await p.done();
  });

  add('Undo nach gewonnenem Leg, Redo, Undo nach Spielende', async () => {
    const p = await open();
    await p.start(['Max', 'Lea'], { start: 101, legs: 2 });
    await p.key('60', '60');
    const before = await p.innerHTML('.slabs');
    await p.key('41'); await p.ask(2);
    assert.match(await p.textContent('#gtitle'), /Leg 2/);
    assert.equal(await p.getAttribute('.slab.on', 'data-p'), '1');
    await p.click('.gtop [aria-label="Rückgängig"]');
    assert.equal(await p.innerHTML('.slabs'), before);
    await p.click('.gtop [aria-label="Wiederholen"]');
    assert.match(await p.textContent('#gtitle'), /Leg 2/);
    await p.key('60', '60', '0', 'Eintragen');
    await p.key('41'); await p.ask(2);
    await p.waitForSelector('.result');
    assert.equal(await p.evaluate(() => db.history.length), 1);
    await p.click('text=Letzte Eingabe zurücknehmen');
    assert.equal(await p.evaluate(() => db.history.length), 0);
    assert.equal(await p.big(0), '41');
    await p.done();
  });

  add('Neu laden mitten in der Aufnahme: exakt gleicher Stand', async () => {
    const p = await open();
    await p.start(['Max', 'Lea']);
    await p.key('100', '85');
    await p.click('[aria-label="Einzeldart"]');
    await p.key('Triple', '19', '7');
    const slabs = await p.innerHTML('.slabs'), slots = await p.innerHTML('.slots');
    await p.reload();
    await p.click('text=Spiel fortsetzen');
    await p.waitForSelector('.slots');
    assert.equal(await p.innerHTML('.slabs'), slabs);
    assert.equal(await p.innerHTML('.slots'), slots);
    await p.click('.gtop [aria-label="Rückgängig"]');
    assert.equal(await p.big(0), '344');
    await p.done();
  });

  add('Tastatur: Ziffern, Enter, Backspace, Strg+Z, Strg+Y', async () => {
    const p = await open(1280, 760);
    await p.start(['Max', 'Lea']);
    await p.key('60');
    await p.keyboard.type('1005'.slice(0, 3)); await p.keyboard.press('Backspace'); await p.keyboard.type('0'); await p.keyboard.press('Enter');
    assert.equal(await p.big(1), '401');
    await p.keyboard.press('Enter');                       // leere Eingabe darf nichts auslösen
    assert.equal(await p.big(0), '441');
    await p.keyboard.press('Control+z'); assert.equal(await p.big(1), '501');
    await p.keyboard.press('Control+z'); assert.equal(await p.big(0), '501');
    await p.keyboard.press('Control+y'); await p.keyboard.press('Control+y');
    assert.deepEqual([await p.big(0), await p.big(1)], ['441', '401']);
    await p.click('[aria-label="Einzeldart"]');
    await p.keyboard.type('t20'); await p.keyboard.press('Enter');
    await p.keyboard.type('25'); await p.keyboard.press('Enter');
    await p.keyboard.type('0'); await p.keyboard.press('Enter');
    assert.equal(await p.big(0), '356');
    await p.done();
  });

  add('Rest eingeben und frühere Aufnahme korrigieren', async () => {
    const p = await open();
    await p.start(['Max', 'Lea']);
    await p.key('Rest eingeben', '4', '4', '1', 'Eintragen');
    assert.equal(await p.big(0), '441');
    await p.key('45');
    await p.click('[aria-label="Verlauf und Korrektur"]');
    await p.click('dialog .hit:has-text("Max")');
    assert.match(await p.textContent('#fixbar'), /Korrektur: Max, bisher 60/);
    await p.key('100');
    assert.equal(await p.big(0), '401'); assert.equal(await p.big(1), '456');
    await p.click('.gtop [aria-label="Rückgängig"]');
    assert.equal(await p.big(0), '441');
    await p.done();
  });

  add('Checkfragen bieten nur mögliche Antworten', async () => {
    const p = await open();
    await p.start(['Max'], { start: 100, legs: 1 });
    await p.key('100');
    assert.deepEqual(await p.locator('#pad .key').allTextContents(), ['2', '3']);
    await p.ask(3);
    assert.deepEqual(await p.locator('#pad .key').allTextContents(), ['1', '2']);
    await p.ask(2);
    await p.waitForSelector('.result');
    assert.match(await p.textContent('.page'), /Darts auf Doppel1\/2/);
    await p.done();
  });

  add('Dartscheibe: Tippen trifft das richtige Feld und wird markiert', async () => {
    const p = await open();
    await p.start(['Max', 'Lea']);
    await p.click('[aria-label="Dartscheibe"]');
    const tap = async code => {
      const q = await p.evaluate(c => { const m = document.querySelector('#pad > svg').getScreenCTM(), o = centerOf(c), r = new DOMPoint(o.x, o.y).matrixTransform(m); return [r.x, r.y]; }, code);
      await p.mouse.click(...q);
    };
    await tap('T20'); await tap('D3');
    assert.equal(await p.locator('.b-mark').count(), 2);
    assert.equal(await p.big(0), '435');
    await tap('M');
    assert.deepEqual(await p.evaluate(() => db.active.visits[0].x), ['T20', 'D3', 'M']);
    await p.done();
  });

  add('Computer wirft selbst, Undo springt zur eigenen Aufnahme', async () => {
    const p = await open();
    await p.evaluate(() => { db.settings.tempo = 'fast'; });
    await p.start(['Max', 8]);
    await p.key('60');
    await p.waitForSelector('#pad.watch');
    await p.waitForSelector('#pad.sum');
    assert.equal(await p.evaluate(() => db.active.visits[1].x.length), 3);
    await p.click('.gtop [aria-label="Rückgängig"]');
    assert.equal(await p.evaluate(() => db.active.visits.length), 0);
    assert.equal(await p.big(1), '501');
    await p.done();
  });

  add('Cricket komplett über die Oberfläche', async () => {
    const p = await open();
    await p.click('a.tile:has-text("Cut-Throat")'); await p.click('text=Spiel starten');
    await p.waitForSelector('.crick');
    assert.equal(await p.evaluate(() => db.active.cfg.variant), 'cut');
    await p.start(['Max', 'Lea'], {}, 'cricket');
    await p.key('T20', 'T19', 'T18', 'Miss', 'Rest daneben', 'T17', 'T16', 'T15', 'Rest daneben', '25', 'Bull');
    await p.waitForSelector('.result');
    assert.match(await p.textContent('.page'), /Max gewinnt/);
    await p.done();
  });

  add('Trainingsmodi laufen bis zum Ende', async () => {
    const p = await open();
    await p.start(['Max'], {}, 'atc');
    for (let i = 0; i < 21; i++) await p.key('Treffer');
    await p.waitForSelector('.result');
    await p.start(['Max'], {}, 'bobs'); await p.waitForSelector('#pad.four');
    for (let i = 0; i < 5; i++) await p.click('#pad [data-kbd="0"]');
    await p.waitForSelector('.result'); assert.match(await p.textContent('.result'), /Ausgeschieden.*-3|Ausgeschieden.*−3/);
    await p.start(['Max'], { rounds: 5 }, 'checkout'); await p.waitForSelector('#pad.three');
    for (let i = 0; i < 5; i++) await (i % 2 ? p.key('Nicht geschafft') : p.click('#pad [data-kbd="3"]'));
    await p.waitForSelector('.result'); assert.match(await p.textContent('.page'), /Geschafft3 von 5/);
    await p.start(['Max'], {}, 'score'); await p.waitForSelector('#pad.sum');
    for (let i = 0; i < 10; i++) await p.key('100');
    await p.waitForSelector('.result'); assert.match(await p.textContent('.result'), /1000/);
    await p.done();
  });

  add('Turnier: Partie starten, Ergebnis übernehmen, Undo nimmt es zurück', async () => {
    const p = await open();
    await p.evaluate(() => { db.players.push({ id: 'p3', name: 'Tom', color: '#e9c031', fav: 0 }); save('players'); location.hash = '#/turnier/neu'; });
    await p.click('text=Turnier starten');
    assert.equal(await p.locator('text=Freilos').count(), 1);
    await p.evaluate(() => { db.tours[0].cfg.start = 40; db.tours[0].cfg.legs = 1; });
    await p.click('.match .btn:has-text("Starten")');
    await p.waitForSelector('#pad.sum');
    await p.key('4', '0', 'Eintragen'); await p.ask(1);
    await p.waitForSelector('.result');
    assert.equal(await p.evaluate(() => Object.keys(db.tours[0].results).length), 1);
    await p.click('text=Letzte Eingabe zurücknehmen');
    assert.equal(await p.evaluate(() => Object.keys(db.tours[0].results).length), 0);
    await p.key('4', '0', 'Eintragen'); await p.ask(1);
    await p.click('text=Weiter im Turnier');
    await p.click('.match .btn:has-text("Starten")');
    await p.waitForSelector('#pad.sum');
    await p.key('4', '0', 'Eintragen'); await p.ask(1);
    await p.click('text=Weiter im Turnier');
    await p.waitForSelector('text=gewinnt das Turnier');
    await p.done();
  });

  add('Revanche, Löschen mit Rückfrage, Export und Import', async () => {
    const p = await open();
    await p.start(['Max', 'Lea'], { start: 40, legs: 1 });
    await p.key('4', '0', 'Eintragen'); await p.ask(1);
    await p.click('text=Revanche');
    await p.waitForSelector('.slab.on');
    assert.equal(await p.getAttribute('.slab.on', 'data-p'), '1');
    await p.evaluate(() => { location.hash = '#/einstellungen'; });
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=Alles exportieren')]);
    const file = await dl.path(), before = await p.evaluate(() => JSON.stringify([db.players, db.history, db.active]));
    await p.click('text=Alle Daten löschen'); await p.click('dialog button:text-is("Abbrechen")');
    assert.equal(await p.evaluate(() => db.history.length), 1);
    await p.click('text=Alle Daten löschen'); await p.click('dialog >> text=Alles löschen');
    await p.waitForFunction(() => db.history.length === 0);
    await p.evaluate(() => { location.hash = '#/einstellungen'; });
    await p.setInputFiles('input[type=file]', file); await p.click('dialog button:text-is("Ersetzen")');
    await p.waitForSelector('text=Import fertig.');
    assert.equal(await p.evaluate(() => JSON.stringify([db.players, db.history, db.active])), before);
    await p.setInputFiles('input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await p.waitForSelector('text=keine Exportdatei');
    await p.done();
  });

  add('Statistik, Vergleich und Historie', async () => {
    const p = await open();
    await p.evaluate(() => {
      for (let i = 1; i <= 6; i++) {
        const g = Engine.newGame({ id: 'g' + i, at: Date.now() - i * 864e5, mode: 'x01', cfg: { ...MODE.x01.cfg, legs: 1 }, players: db.players.map((q, k) => ({ ...q, bot: 6 + k })) });
        Bot.playOut(g); g.players.forEach(q => delete q.bot); g.end = g.at; db.history.push(g);
      }
      save('history'); location.hash = '#/statistik';
    });
    await p.waitForSelector('.chart circle');
    await p.selectOption('[data-k="f-versus"]', { label: 'Spieler 2' });
    assert.match(await p.textContent('.page'), /6 gemeinsame Spiele/);
    assert.equal(await p.locator('.chart path').count(), 2);
    await p.selectOption('[data-k="f-days"]', '7');
    await p.selectOption('[data-k="f-mode"]', 'cricket');
    assert.match(await p.textContent('.page'), /noch keine beendeten Spiele/);
    await p.selectOption('[data-k="f-mode"]', 'x01');
    await p.click('.games a >> nth=0');
    await p.click('summary >> nth=0');
    assert.ok(await p.locator('details tbody tr').count() > 4);
    await p.done();
  });

  add('360 px: kein horizontales Scrollen, Tasten ab 56 px, Spiel ohne Scrollen', async () => {
    const p = await open();
    const over = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    for (const hash of ['', 'neu/x01/501', 'neu/cricket/cut', 'neu/atc', 'neu/bobs', 'neu/checkout', 'neu/score', 'statistik', 'spieler', 'turnier', 'turnier/neu', 'einstellungen']) {
      await p.evaluate(h => { location.hash = '#/' + h; }, hash);
      await p.waitForTimeout(30);
      assert.equal(await over(), 0, hash);
    }
    await p.start(['Maximilian der Große', 'Lea']);
    for (const m of ['Aufnahme', 'Einzeldart', 'Dartscheibe']) {
      await p.click(`[aria-label="${m}"]`);
      const r = await p.evaluate(() => ({
        x: document.documentElement.scrollWidth - innerWidth, y: document.documentElement.scrollHeight - innerHeight,
        bottom: Math.round(document.querySelector('#pad').getBoundingClientRect().bottom - innerHeight),
        low: [...document.querySelectorAll('#pad .key')].filter(k => k.getBoundingClientRect().height < 56).length,
        cut: [...document.querySelectorAll('.slab .big span')].filter(s => s.getBoundingClientRect().width > s.closest('.slab').clientWidth).length
      }));
      assert.deepEqual(r, { x: 0, y: 0, bottom: 0, low: 0, cut: 0 }, m);
    }
    await p.done();
  });

  add('Start in höchstens drei Klicks, Schnellstart in einem', async () => {
    const p = await open();
    await p.click('text=Schnellstart');
    await p.waitForSelector('#pad.sum');
    await p.click('[aria-label^="Zum Start"]');
    await p.click('a.tile:has-text("301")'); await p.click('text=Spiel starten');
    await p.waitForSelector('#pad.sum');
    assert.equal(await p.big(0), '301');
    await p.done();
  });

  add('TV-Modus und Handicap mit acht Spielern', async () => {
    const p = await open(1280, 760);
    await p.start(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    await p.key('60');
    assert.equal(await p.locator('.slab').count(), 8);
    await p.click('[aria-label="TV-Modus"]');
    assert.equal(await p.isVisible('#pad'), false);
    await p.keyboard.type('100'); await p.keyboard.press('Enter');
    assert.equal(await p.big(1), '401');
    await p.keyboard.press('Escape');
    await p.waitForSelector('#pad', { state: 'visible' });
    await p.done();
  });

  await Promise.all(all);
});
