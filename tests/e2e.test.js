// Bedient die App wie ein Mensch in Chromium. Start: npm run e2e
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const URL = 'file://' + path.join(__dirname, '..', 'index.html');
let browser;
test.before(async () => { browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}); });
test.after(async () => { await browser.close(); });

async function open(width = 360, height = 640, motion = 'reduce') {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'de-DE', reducedMotion: motion, hasTouch: width < 700 });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  page.problems = [];
  page.on('pageerror', e => page.problems.push(e.message));
  page.on('console', m => m.type() === 'error' && page.problems.push(m.text()));
  page.on('dialog', d => { page.problems.push('Browser-Popup: ' + d.message()); d.dismiss(); });
  page.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) page.problems.push('Netzwerkzugriff: ' + r.url()); });
  await page.goto(URL);
  await page.evaluate(() => { db.settings.walkon = false; save('settings'); });   // der Walk-on hat einen eigenen Test
  // Darts wie auf der App: 'T20' heißt erst Triple, dann 20. Cricket hat eigene Tasten je Feld.
  page.throw = async (...darts) => {
    await page.waitForSelector('#pad .key');
    for (const d of darts) {
      const m = /^([DT])(\d+)$/.exec(d), mul = m && await page.$(`#pad [data-mul="${m[1] === 'D' ? 2 : 3}"]`);
      if (mul) await mul.click();
      await page.click(`#pad .key:text-is("${d}")`);
    }
  };
  page.board = () => page.click('.regler [aria-label="Dartscheibe"]');
  page.at = code => page.evaluate(c => { const m = document.querySelector('#pad > svg').getScreenCTM(), o = centerOf(c), r = new DOMPoint(o.x, o.y).matrixTransform(m); return [r.x, r.y]; }, code);
  page.tap = async code => page.mouse.click(...await page.at(code));
  page.darts = () => page.$$eval('#darts .dart', l => l.map(e => (e.classList.contains('hit') ? '' : e.classList.contains('aim') ? '>' : '_') + (e.querySelector('b')?.textContent || '')));
  page.big = i => page.getAttribute(`.slab[data-p="${i}"] .big span`, 'data-v');   // der Endwert, auch während die Zahl noch läuft
  page.start = (players, cfg = {}, mode = 'x01') => page.evaluate(([players, cfg, mode]) => startGame({ mode, cfg: { ...MODE[mode].cfg, ...cfg },
    players: players.map((n, i) => (typeof n === 'number' ? botPlayer(n) : { id: 'p' + (i + 1), name: n, color: COLORS[i][0], fav: 0 })) }), [players, cfg, mode]).then(() => page.waitForFunction(() => inGame() && db.active));   // die Seite wechselt erst einen Moment später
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
    await p.throw('T20', 'T20', 'T20', 'T20', 'T20', 'T20');
    assert.equal(await p.big(0), '141');
    assert.deepEqual(await p.darts(), ['>T20', '>T19', '>D12']);
    await p.throw('T20');
    assert.deepEqual(await p.darts(), ['T20', '>T19', '>D12']);
    assert.match(await p.textContent('.tally'), /Summe60/);
    await p.throw('T19', 'D12');
    await p.waitForSelector('.result');
    const text = await p.textContent('.page');
    assert.match(text, /Average167,00/); assert.match(text, /Bestes Leg9 Darts \(501\)/); assert.match(text, /Checkquote100,0/);
    await p.done();
  });

  add('Bust: Rest 32, dann 20 und 11', async () => {
    const p = await open();
    await p.start(['Max', 'Lea'], { start: 32 });
    await p.throw('20', '11');
    assert.equal(await p.big(0), '32');
    assert.match(await p.textContent('.toast'), /Bust\. Max bleibt bei 32/);
    assert.equal(await p.getAttribute('.slab.on', 'data-p'), '1');
    await p.done();
  });

  add('Rest 40: 20, dann D10 gewinnt. Rest 20: 20 ist Bust', async () => {
    const p = await open();
    await p.start(['Max'], { start: 40, legs: 1 });
    await p.throw('20');
    assert.equal(await p.big(0), '20');
    assert.deepEqual(await p.darts(), ['20', '>D10', '_']);
    await p.throw('D10');
    await p.waitForSelector('.result');
    await p.evaluate(() => { location.hash = '#/'; });
    await p.start(['Max'], { start: 20 });
    await p.throw('20');
    assert.equal(await p.big(0), '20');
    assert.match(await p.textContent('.toast'), /Bust/);
    await p.done();
  });

  add('Rest 169 zeigt Kein Finish und stellt auf 40. Falsche Zahl meldet sich im Dart-Feld', async () => {
    const p = await open(1280, 760);
    await p.start(['Max', 'Lea'], { start: 169 });
    assert.match(await p.textContent('.tally'), /Kein Finish/);
    assert.match(await p.textContent('#darts'), /T20.*Rest 40/);
    await p.keyboard.type('34'); await p.keyboard.press('Enter');
    assert.match(await p.textContent('#darts [role=alert]'), /34 gibt es auf der Scheibe nicht/);
    assert.equal(await p.big(0), '169');
    await p.keyboard.type('t25'); await p.keyboard.press('Enter');
    assert.match(await p.textContent('#darts [role=alert]'), /T25 gibt es auf der Scheibe nicht/);
    await p.throw('T20');
    assert.equal(await p.big(0), '109');
    await p.done();
  });

  add('Regler: umlegen mitten in der Aufnahme, bleibt gespeichert, gilt für alle Spiele', async () => {
    const p = await open();
    await p.click('a.tile:has-text("301")');
    await p.click('.field .regler [aria-label="Dartscheibe"]');
    await p.click('text=Spiel starten');
    await p.waitForSelector('#pad.board');
    await p.tap('T20');
    await p.click('.regler [aria-label="Zahlen"]');
    await p.waitForSelector('#pad.keys');
    assert.deepEqual(await p.darts(), ['T20', '_', '_']);
    await p.throw('D5');
    await p.board(); await p.tap('S1');
    assert.deepEqual(await p.evaluate(() => db.active.visits[0].x), ['T20', 'D5', 'S1']);
    await p.reload();
    await p.start(['Max'], {}, 'cricket');
    await p.waitForSelector('#pad.board');
    assert.equal(await p.getAttribute('.regler [aria-label="Dartscheibe"]', 'aria-pressed'), 'true');
    await p.done();
  });

  add('Doppel und Triple gelten für einen Dart und lassen sich abwählen', async () => {
    const p = await open();
    await p.start(['Max', 'Lea']);
    await p.click('#pad [data-mul="3"]');
    assert.equal(await p.locator('#pad .key:text-is("T20")').count(), 1);
    assert.equal(await p.isDisabled('#pad .key:text-is("T25")'), true);
    await p.click('#pad [data-mul="3"]');
    assert.equal(await p.locator('#pad .key:text-is("20")').count(), 1);
    await p.throw('D16', '16', 'Bull');
    assert.deepEqual(await p.evaluate(() => db.active.visits[0].x), ['D16', 'S16', 'D25']);
    await p.done();
  });

  add('Undo nach gewonnenem Leg, Redo, Undo nach Spielende', async () => {
    const p = await open();
    await p.start(['Max', 'Lea'], { start: 41, legs: 2 });
    await p.throw('1', 'Daneben', 'Daneben', '1', '20', 'Daneben');
    const before = await p.innerHTML('.slabs');
    await p.throw('D20');
    assert.match(await p.textContent('#gtitle'), /Leg 2/);
    assert.equal(await p.getAttribute('.slab.on', 'data-p'), '1');
    await p.click('.gtop [aria-label="Rückgängig"]');
    assert.equal(await p.innerHTML('.slabs'), before);
    await p.click('.gtop [aria-label="Wiederholen"]');
    assert.match(await p.textContent('#gtitle'), /Leg 2/);
    await p.throw('Daneben', 'Daneben', 'Daneben', '1', 'D20');
    await p.waitForSelector('.result');
    assert.equal(await p.evaluate(() => db.history.length), 1);
    await p.click('text=Letzte Eingabe zurücknehmen');
    assert.equal(await p.evaluate(() => db.history.length), 0);
    assert.equal(await p.big(0), '40');
    await p.done();
  });

  add('Neu laden mitten in der Aufnahme: exakt gleicher Stand', async () => {
    const p = await open();
    await p.start(['Max', 'Lea']);
    await p.throw('T20', '20', '20', 'T20', '20', '5', 'T19', '7');
    const slabs = await p.innerHTML('.slabs'), darts = await p.darts();
    await p.reload();
    await p.click('text=Spiel fortsetzen');
    await p.waitForSelector('#darts .hit');
    assert.equal(await p.innerHTML('.slabs'), slabs);
    assert.deepEqual(await p.darts(), darts);
    await p.click('.gtop [aria-label="Rückgängig"]');
    assert.equal(await p.big(0), '344');
    await p.done();
  });

  add('Spielstand der ersten Fassung mit Summen läuft weiter', async () => {
    const p = await open();
    await p.start(['Max', 'Lea']);
    await p.evaluate(() => {
      Engine.push(db.active, { k: 'v', v: { s: 100 } }); Engine.push(db.active, { k: 'v', v: { s: 85 } }); save('active');
      localStorage.setItem('schreiber.settings', JSON.stringify({ theme: 'dark', askMiss: true, input: { x01: 'board' } }));
    });
    await p.reload();
    await p.click('text=Spiel fortsetzen');
    await p.waitForSelector('#pad.board');                 // Eingabeart wird übernommen
    assert.deepEqual([await p.big(0), await p.big(1)], ['401', '416']);
    await p.tap('T20');
    assert.equal(await p.big(0), '341');
    await p.click('.gtop [aria-label="Rückgängig"]'); await p.click('.gtop [aria-label="Rückgängig"]');
    assert.equal(await p.big(1), '501');
    await p.done();
  });

  add('Tastatur: Zahl, D, T, B, M, Enter, Backspace, Strg+Z, Strg+Y', async () => {
    const p = await open(1280, 760);
    await p.start(['Max', 'Lea']);
    await p.keyboard.type('t2'); await p.keyboard.type('5'); await p.keyboard.press('Backspace'); await p.keyboard.type('0'); await p.keyboard.press('Enter');
    assert.equal(await p.big(0), '441');
    await p.keyboard.press('Enter');                       // leere Eingabe darf nichts auslösen
    await p.keyboard.type('d16'); await p.keyboard.press('Enter');
    await p.keyboard.press('b');
    assert.equal(await p.big(0), '359');
    assert.equal(await p.getAttribute('.slab.on', 'data-p'), '1');
    await p.keyboard.press('Control+z'); assert.equal(await p.big(0), '409');
    await p.keyboard.press('Backspace'); assert.equal(await p.big(0), '441');
    await p.keyboard.press('Control+y'); await p.keyboard.press('Control+y');
    assert.equal(await p.big(0), '359');
    await p.keyboard.press('m'); await p.keyboard.type('0'); await p.keyboard.press('Enter'); await p.keyboard.type('25'); await p.keyboard.press('Enter');
    assert.equal(await p.big(1), '476');
    await p.done();
  });

  add('Frühere Aufnahme Dart für Dart korrigieren', async () => {
    const p = await open();
    await p.start(['Max', 'Lea']);
    await p.throw('20', '20', '20', '20', '20', '5');
    await p.click('[aria-label="Verlauf und Korrektur"]');
    await p.click('dialog .hit:has-text("Max")');
    assert.match(await p.textContent('#fixbar'), /Korrektur: Max, bisher 60 \(20 20 20\)/);
    await p.throw('T20', '20', '20');
    assert.equal(await p.big(0), '401'); assert.equal(await p.big(1), '456');
    await p.click('.gtop [aria-label="Rückgängig"]');
    assert.equal(await p.big(0), '441');
    await p.done();
  });

  add('Dartscheibe: Tippen trifft jedes Feld und wird markiert', async () => {
    const p = await open();
    await p.start(['Max', 'Lea'], { start: 1001 });
    await p.board();
    const wrong = await p.evaluate(() => Object.keys(Engine.DART).filter(c => { const q = centerOf(c); return codeAt(q.x, q.y) !== c; }));
    assert.deepEqual(wrong, []);
    await p.tap('T20'); await p.tap('D3');
    assert.equal(await p.locator('.b-mark').count(), 2);
    assert.equal(await p.big(0), '935');
    await p.tap('M');
    assert.deepEqual(await p.evaluate(() => db.active.visits[0].x), ['T20', 'D3', 'M']);
    await p.done();
  });

  add('Dartscheibe mit dem Finger: Halten zeigt die Lupe, Verschieben korrigiert, daneben loslassen bricht ab', async () => {
    const p = await open(), touch = await p.context().newCDPSession(p);
    const send = (type, at) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
    await p.start(['Max', 'Lea']);
    await p.board();
    await send('touchStart', await p.at('S20')); await send('touchEnd');
    assert.deepEqual(await p.evaluate(() => db.active.partial), ['S20']);
    await send('touchStart', await p.at('S1'));
    await p.waitForSelector('.lens');
    await send('touchMove', await p.at('T20'));
    assert.equal(await p.textContent('.lens b'), 'T20');
    await send('touchEnd');
    assert.deepEqual(await p.evaluate(() => db.active.partial), ['S20', 'T20']);
    assert.equal(await p.locator('.lens').count(), 0);
    await send('touchStart', await p.at('T19')); await send('touchMove', [180, 80]); await send('touchEnd');
    assert.deepEqual(await p.evaluate(() => db.active.partial), ['S20', 'T20']);
    await p.done();
  });

  add('Computer wirft selbst, Undo springt zur eigenen Aufnahme', async () => {
    const p = await open();
    await p.evaluate(() => { db.settings.tempo = 'fast'; });
    await p.start(['Max', 8]);
    await p.throw('20', '20', '20');
    await p.waitForSelector('#pad.watch');
    await p.waitForSelector('#pad.keys');
    assert.equal(await p.evaluate(() => db.active.visits[1].x.length), 3);
    await p.click('.gtop [aria-label="Rückgängig"]');
    assert.equal(await p.evaluate(() => db.active.visits.length), 0);
    assert.deepEqual(await p.darts(), ['20', '20', '_']);
    assert.equal(await p.big(1), '501');
    await p.done();
  });

  add('Cricket komplett über die Oberfläche', async () => {
    const p = await open();
    await p.click('a.item:has-text("Cut-Throat")'); await p.click('text=Spiel starten');
    await p.waitForSelector('.crick');
    assert.equal(await p.evaluate(() => db.active.cfg.variant), 'cut');
    await p.start(['Max', 'Lea'], {}, 'cricket');
    await p.throw('T20', 'T19', 'T18', 'Daneben', 'Rest daneben', 'T17', 'T16', 'T15', 'Rest daneben', '25', 'Bull');
    await p.waitForSelector('.result');
    assert.match(await p.textContent('.page'), /Max gewinnt/);
    await p.done();
  });

  add('Trainingsmodi laufen bis zum Ende, jeder Dart einzeln', async () => {
    const p = await open();
    await p.start(['Max'], {}, 'atc');
    for (let i = 0; i < 21; i++) await p.throw('Treffer');
    await p.waitForSelector('.result');
    await p.start(['Max'], {}, 'bobs'); await p.waitForSelector('#pad.two');
    assert.deepEqual(await p.darts(), ['>D1', '>D1', '>D1']);
    await p.throw('Treffer', 'Daneben', 'Treffer');
    assert.equal(await p.big(0), '31');
    for (let i = 0; i < 6 && !await p.$('.result'); i++) await p.throw('Rest daneben');
    await p.waitForSelector('.result'); assert.match(await p.textContent('.result'), /Ausgeschieden/);
    await p.start(['Max'], { rounds: 5, min: 40, max: 40 }, 'checkout'); await p.waitForSelector('#pad.keys');
    for (let i = 0; i < 5; i++) await (i % 2 ? p.throw('Daneben', '1', '1') : p.throw('D20'));
    await p.waitForSelector('.result'); assert.match(await p.textContent('.page'), /Geschafft3 von 5/);
    await p.start(['Max'], {}, 'score'); await p.waitForSelector('#pad.keys');
    for (let i = 0; i < 30; i++) await p.throw('20');
    await p.waitForSelector('.result'); assert.match(await p.textContent('.result'), /600/);
    await p.done();
  });

  add('Turnier: Partie starten, Ergebnis übernehmen, Undo nimmt es zurück', async () => {
    const p = await open();
    await p.evaluate(() => { db.players.push({ id: 'p3', name: 'Tom', color: '#e9c031', fav: 0 }); save('players'); location.hash = '#/turnier/neu'; });
    await p.click('text=Turnier starten');
    assert.equal(await p.locator('text=Freilos').count(), 1);
    await p.evaluate(() => { db.tours[0].cfg.start = 40; db.tours[0].cfg.legs = 1; });
    await p.click('.match .btn:has-text("Starten")');
    await p.waitForSelector('#pad.keys');
    await p.throw('D20');
    await p.waitForSelector('.result');
    assert.equal(await p.evaluate(() => Object.keys(db.tours[0].results).length), 1);
    await p.click('text=Letzte Eingabe zurücknehmen');
    assert.equal(await p.evaluate(() => Object.keys(db.tours[0].results).length), 0);
    await p.throw('D20');
    await p.click('text=Weiter im Turnier');
    await p.click('.match .btn:has-text("Starten")');
    await p.waitForSelector('#pad.keys');
    await p.throw('D20');
    await p.click('text=Weiter im Turnier');
    await p.waitForSelector('text=gewinnt das Turnier');
    await p.done();
  });

  add('Revanche, Löschen mit Rückfrage, Export und Import', async () => {
    const p = await open();
    await p.start(['Max', 'Lea'], { start: 40, legs: 1 });
    await p.throw('D20');
    await p.click('text=Revanche');
    await p.waitForSelector('.slab.on');
    assert.equal(await p.getAttribute('.slab.on', 'data-p'), '1');
    await p.evaluate(() => { location.hash = '#/einstellungen'; });
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=Alles exportieren')]);
    assert.match(dl.suggestedFilename(), /^dart-scorer-\d{4}-\d\d-\d\d\.json$/);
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
    await p.waitForSelector('text=keine Exportdatei von Dart-Scorer');
    assert.equal(await p.title(), 'Einstellungen | Dart-Scorer');
    assert.equal(await p.evaluate(() => document.documentElement.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '').includes('Schreiber')), false);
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
    await p.waitForSelector('.result');
    await p.click('summary >> nth=0');
    const rounds = await p.evaluate(() => { const g = db.history.find(x => x.id === location.hash.split('/')[2]); return Math.ceil(g.visits.length / 2); });
    assert.equal(await p.locator('details tbody tr').count(), rounds);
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
    for (const m of ['Zahlen', 'Dartscheibe']) {
      await p.click(`.regler [aria-label="${m}"]`);
      const r = await p.evaluate(() => ({
        x: document.documentElement.scrollWidth - innerWidth, y: document.documentElement.scrollHeight - innerHeight,
        over: Math.max(0, Math.round(document.querySelector('#pad').getBoundingClientRect().bottom - innerHeight)),
        low: [...document.querySelectorAll('#pad .key')].filter(k => k.getBoundingClientRect().height < 56).length,
        cut: [...document.querySelectorAll('.slab .big span')].filter(s => s.getBoundingClientRect().width > s.closest('.slab').clientWidth).length
      }));
      assert.deepEqual(r, { x: 0, y: 0, over: 0, low: 0, cut: 0 }, m);
    }
    await p.done();
  });

  add('Designs: in den Einstellungen wählbar, sofort sichtbar, bleiben gespeichert', async () => {
    const p = await open();
    const design = () => p.evaluate(() => [document.documentElement.dataset.design, db.settings.design, getComputedStyle(document.body).fontFamily.split(',')[0]]);
    await p.click('.nav a:has-text("Optionen")');
    await p.waitForSelector('.skin');
    assert.deepEqual(await p.locator('.skin').allTextContents().then(l => l.map(t => t.replace(/^[\d\sMaxLe]+/, ''))), ['Klassisch', 'Duell', 'Übertragung', 'Gerät']);
    assert.equal(await p.locator('text=Helligkeit').count(), 1);
    for (const [name, id, font] of [['Duell', 'duell', 'Gab'], ['Übertragung', 'tv', 'Tv'], ['Gerät', 'geraet', 'Albert']]) {
      await p.click(`.skin:has-text("${name}")`);
      assert.deepEqual(await design(), [id, id, font]);
      assert.equal(await p.getAttribute(`.skin:has-text("${name}")`, 'aria-pressed'), 'true');
      assert.equal(await p.locator('text=Helligkeit').count(), 0);
      await p.reload();
      assert.deepEqual(await design(), [id, id, font]);
    }
    await p.click('.skin:has-text("Klassisch")');
    await p.click('button:text-is("Hell")');
    assert.equal(await p.getAttribute('html', 'data-theme'), 'light');
    await p.evaluate(() => localStorage.setItem('schreiber.settings', JSON.stringify({ design: 'gibtsnicht' })));
    await p.reload();
    assert.deepEqual(await design(), ['klassisch', 'klassisch', 'Text']);
    await p.done();
  });

  add('Farben des klassischen Designs: wählbar in Dunkel und Hell, gespeichert, nur dort sichtbar', async () => {
    const p = await open();
    await p.evaluate(() => { location.hash = '#/einstellungen'; });
    const now = () => p.evaluate(() => { const s = getComputedStyle(document.documentElement), m = document.querySelector('meta[name="theme-color"]').content; return [s.getPropertyValue('--green'), s.getPropertyValue('--bg') === m]; });
    const main = { Dunkel: { Bernstein: '#ffb52b', Polar: '#5fd8ff', Kreide: '#f7f5ee', 'Grün': '#2ade6b' }, Hell: { Bernstein: '#ffb52b', Polar: '#5fd8ff', Kreide: '#2a2c2d', 'Grün': '#2ade6b' } };
    const seen = new Set();
    for (const mode of ['Dunkel', 'Hell']) {
      await p.click(`button:text-is("${mode}")`);
      for (const [name, color] of Object.entries(main[mode])) {
        await p.click(`.pals .pal:has-text("${name}")`);
        assert.deepEqual(await now(), [color, true], `${name} ${mode}`);
        assert.equal(await p.getAttribute(`.pals .pal:has-text("${name}")`, 'aria-pressed'), 'true');
        seen.add(await p.getAttribute('meta[name="theme-color"]', 'content'));
      }
    }
    assert.equal(seen.size, 8);
    await p.click('.pals .pal:has-text("Kreide")'); await p.reload();
    assert.deepEqual(await now(), ['#2a2c2d', true]);
    await p.click('.skin:has-text("Duell")');
    assert.equal(await p.locator('.pals').count(), 0);
    assert.deepEqual(await now(), ['#ffd23f', true]);
    await p.click('.skin:has-text("Klassisch")');
    assert.deepEqual(await now(), ['#2a2c2d', true]);
    await p.done();
  });

  add('180: Show im Takt, Antippen beendet sie ohne Wurf, läuft sonst von selbst aus', async () => {
    const p = await open(390, 844, 'no-preference');
    await p.start(['Nico', 'Lea'], { start: 1001 });
    await p.throw('T20', 'T20', 'T20');
    await p.waitForSelector('.fest');
    assert.equal(await p.getAttribute('.fest', 'aria-label'), 'Nico wirft 180');
    assert.equal((await p.textContent('.fest-num')), '180');
    await p.waitForFunction(() => /^ONE HUNDRED ANDE?I*G?H?T?Y*!?$/.test(document.querySelector('.fest-word')?.textContent) && document.querySelector('.fest-word b').textContent.startsWith('EI'));
    assert.equal(await p.evaluate(() => { const r = document.querySelector('.fest-word b').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }), true);
    await p.mouse.click(195, 700);
    assert.equal(await p.locator('.fest').count(), 0);
    assert.deepEqual(await p.evaluate(() => [db.active.visits.length, db.active.partial.length]), [1, 0]);
    await p.throw('T20', 'T20', 'T20'); await p.waitForSelector('.fest');
    await p.keyboard.press('Control+z');
    assert.equal(await p.locator('.fest').count(), 0);
    assert.equal(await p.big(1), '881');
    await p.throw('T20'); await p.waitForSelector('.fest');
    await p.waitForSelector('.fest', { state: 'detached', timeout: 8000 });
    await p.evaluate(() => { db.settings.fx = false; });
    await p.throw('T20', 'T20', 'T20');
    assert.equal(await p.locator('.fest').count(), 0);
    await p.done();
  });

  add('Caller: richtige Ansagen, für jede mögliche Punktzahl gibt es einen Clip', async () => {
    const p = await open();
    await p.evaluate(() => { window.calls = []; Sound.play = l => { calls.push(l.filter(x => typeof x === 'string').join(' ')); }; Sound.say = t => { calls.push('Gerät: ' + t); }; });
    const heard = () => p.evaluate(() => calls.splice(0));
    await p.start(['Nico', 'Lea'], { start: 501, legs: 1 });
    await p.evaluate(() => { db.active.players[0].start = 161; gameState = null; paint(); });
    await p.throw('20', '1', '20', 'T20', 'T20', 'T20');
    assert.deepEqual(await heard(), ['41', 'v180']);
    await p.click('.fest');
    assert.deepEqual(await heard(), ['require 120']);                               // der Rest kommt nach der Show
    await p.throw('T20', 'T20');
    assert.deepEqual(await heard(), ['bust']);
    await p.throw('20', '20', '20');
    assert.deepEqual(await heard(), ['60 require 120']);
    await p.throw('T20', '20', 'D20'); await p.waitForSelector('.result');
    await p.waitForSelector('.fest-win');                                           // vorher läuft die Show für das hohe Finish
    assert.deepEqual(await heard(), ['120', 'match']);
    await p.evaluate(() => { db.settings.voice = 'de'; });
    await p.start(['Nico', 'Lea'], { start: 170 });
    await p.throw('20', '20', '20');
    assert.deepEqual(await heard(), ['Gerät: 60. Lea, Rest 170']);
    const check = await p.evaluate(async () => {
      const all = Object.values(Engine.DART).map(d => d.v), sums = new Set(all.flatMap(a => all.flatMap(b => all.map(c => a + b + c))));
      Sound.unlock(); const one = await Sound.clip('140'), big = await Sound.clip('v180'), crowd = await Sound.clip('menge');
      return { missing: [...sums].filter(n => n !== 180 && !Sound.clips[n]).concat(['bust', 'shot', 'match', 'require', 'done'].filter(n => !Sound.clips[n])), long: [one, big, crowd].map(b => b.duration > 1), stretched: big.duration > 3.8 };
    });
    assert.deepEqual(check, { missing: [], long: [true, true, true], stretched: true });
    await p.evaluate(() => { localStorage.setItem('schreiber.settings', JSON.stringify({ caller: true, lang: 'de' })); location.hash = '#/einstellungen'; });
    await p.reload();
    assert.deepEqual(await p.evaluate(() => [db.settings.voice, 'lang' in db.settings]), ['caller', false]);
    await p.click('[data-k="try-180"]'); await p.waitForSelector('.fest.still');
    await p.done();
  });

  /** Kurze Tondatei (WAV), ab Sekunde 30 laut */
  const wav = seconds => {
    const r = 8000, n = r * seconds, b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(r, 24); b.writeUInt32LE(r * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 6) * (i > r * 30 ? 20000 : 900)), 44 + i * 2);
    return b;
  };

  add('Walk-on: Name, Spitzname, eigenes Lied, weiter per Tippen oder Taste, abschaltbar', async () => {
    const p = await open(390, 844);
    await p.evaluate(() => { db.settings.walkon = true; save('settings'); location.hash = '#/spieler'; });
    await p.click('.seat >> nth=0');
    await p.fill('[data-k="nick"]', 'The Machine'); await p.keyboard.press('Tab');
    await p.setInputFiles('[data-k="song-file"]', { name: 'Mein Lied.wav', mimeType: 'audio/wav', buffer: wav(70) });
    await p.waitForSelector('.song-on:has-text("Mein Lied")');
    const song = await p.evaluate(async () => { const q = db.players[0], r = await Songs.get(q.id); return [q.nick, q.song.name, Math.round(q.song.dur), q.song.start > 24 && q.song.start < 50, r.ch[0].length / r.rate, localStorage.getItem('schreiber.players').length < 2000]; });
    assert.deepEqual(song, ['The Machine', 'Mein Lied', 70, true, 24, true]);
    await p.locator('.song-on input[type=range]').evaluate(e => { e.value = 5; e.dispatchEvent(new Event('change')); });
    await p.waitForFunction(() => db.players[0].song.start === 5);
    await p.setInputFiles('[data-k="song-file"]', { name: 'kaputt.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('kein Ton') });
    await p.waitForSelector('text=kann dein Browser nicht abspielen');
    await p.evaluate(() => { window.played = []; const o = Sound.start.bind(Sound); Sound.start = (b, ...r) => { played.push(Math.round(b.duration)); return o(b, ...r); }; location.hash = '#/'; });
    await p.click('text=Schnellstart');
    await p.waitForSelector('.walk[aria-label="Walk-on: Spieler 1, The Machine"]');
    assert.match(await p.textContent('.walk'), /„The Machine“/);
    await p.waitForFunction(() => played.includes(24));
    await p.click('.walk .fest-name');
    await p.waitForSelector('.walk[aria-label="Walk-on: Spieler 2"]');
    await p.waitForSelector('.walk', { state: 'detached', timeout: 6000 });
    await p.throw('20'); assert.equal(await p.big(0), '481');
    // zweites Match: Taste springt weiter, Escape beendet alles
    await p.evaluate(() => { db.active.visits = []; db.active.undo = []; db.active.partial = []; gameState = null; location.hash = '#/'; });
    await p.click('text=Schnellstart'); await p.waitForSelector('.walk'); await p.keyboard.press('Enter');
    await p.waitForSelector('.walk[aria-label="Walk-on: Spieler 2"]'); await p.keyboard.press('Escape');
    assert.equal(await p.locator('.walk').count(), 0);
    await p.evaluate(() => { location.hash = '#/neu/x01/301'; });
    await p.click('.switch:has-text("Walk-on")'); await p.click('text=Spiel starten'); await p.waitForSelector('#pad.keys');
    assert.equal(await p.locator('.walk').count(), 0);
    await p.evaluate(() => { location.hash = '#/spieler'; }); await p.click('.seat >> nth=0'); await p.click('text=Entfernen');
    assert.deepEqual(await p.evaluate(async () => [db.players[0].song, (await Songs.get(db.players[0].id)) ?? null]), [null, null]);
    await p.done();
  });

  add('Computer wartet den Walk-on ab', async () => {
    const p = await open();
    await p.evaluate(() => { Object.assign(db.settings, { walkon: true, tempo: 'off' }); db.setup.x01 = { seats: [{ bot: 3 }, { id: db.players[0].id }] }; render(); });
    await p.click('text=Schnellstart'); await p.waitForSelector('.walk[aria-label="Walk-on: Spieler 1"]');
    await p.waitForTimeout(400);
    assert.equal(await p.evaluate(() => db.active.visits.length), 0);
    await p.click('text=Überspringen');
    await p.waitForFunction(() => db.active.visits.length === 1);
    await p.done();
  });

  add('Shows: Neun-Darter und Matchgewinn nacheinander, Big Fish, passende Rufe', async () => {
    const p = await open(390, 844);
    await p.evaluate(() => { window.calls = []; Sound.play = l => { calls.push(l.filter(x => typeof x === 'string').join(' ')); }; });
    const label = () => p.getAttribute('.fest', 'aria-label');
    await p.start(['Nico', 'Lea'], { legs: 1 });
    await p.evaluate(() => { db.active.players[0].nick = 'The Machine'; for (let i = 0; i < 2; i++) for (const c of ['T20', 'T20', 'T20', 'S1', 'S1', 'S1']) throwDart(c); endShow(); for (const c of ['T20', 'T19', 'D12']) throwDart(c); });
    await p.waitForSelector('.result');
    assert.equal(await label(), 'Nico wirft einen Neun-Darter');
    assert.equal(await p.locator('.nine-list span').count(), 9); assert.match(await p.textContent('.fest-nick'), /The Machine/);
    await p.click('.fest'); assert.equal(await label(), 'Nico gewinnt das Match'); assert.match(await p.textContent('.fest-score'), /1 : 0/);
    await p.click('.fest'); assert.equal(await p.locator('.fest').count(), 0);
    assert.deepEqual((await p.evaluate(() => calls)).slice(-2), ['nine', 'match']);   // jeder Ruf gehört zu seinem Bild
    assert.match(await p.textContent('.page'), /Neun-Darter1/);
    await p.start(['Nico', 'Lea'], { start: 170, legs: 2 });
    await p.throw('T20', 'T20', 'Bull');
    assert.equal(await label(), 'Nico checkt 170, Big Fish');
    assert.equal((await p.evaluate(() => calls)).at(-1), 'fish');
    await p.click('.fest'); assert.equal(await p.locator('.fest').count(), 0);
    assert.equal((await p.evaluate(() => calls)).at(-1), 'shot require 170');
    await p.throw('20', '20', '20', 'T20', 'T20', '10', 'Daneben', 'Daneben', 'Daneben', 'D20');
    await p.waitForSelector('.fest-win');
    assert.equal((await p.evaluate(() => calls)).at(-1), '40 match');               // erst die Punkte, dann das Match
    await p.done();
  });

  add('Kurze Effekte: Zahl läuft herunter, 140, Steppenläufer, Frühstück, Bust und Halbieren, ohne das Spiel aufzuhalten', async () => {
    const p = await open(390, 844, 'no-preference'), n = sel => p.locator(sel).count(), settled = (i, v) => p.waitForFunction(([i, v]) => { const s = document.querySelector(`.slab[data-p="${i}"] .big span`); return s.textContent === v && !s.classList.contains('broken'); }, [i, v]);
    await p.start(['Nico', 'Lea'], { start: 501 });
    const mid = await p.evaluate(async () => { throwDart('T20'); const s = document.querySelector('.slab .big span'), seen = new Set(); for (let i = 0; i < 40 && s.textContent !== '441'; i++) { seen.add(+s.textContent); await new Promise(requestAnimationFrame); } return [...seen]; });
    assert.ok(mid.some(v => v > 441 && v < 501), 'zählt über Zwischenwerte: ' + mid); await settled(0, '441');
    await p.throw('T20', '20'); await p.waitForSelector('.slab[data-p="0"] .pop.strong:has-text("140")'); assert.equal(await n('.tumble, .brekkie'), 0);
    await p.throw('Daneben', 'Daneben', 'Daneben'); await p.waitForSelector('.slabs > .tumble');
    await p.throw('20', '5', '1'); await p.waitForSelector('.slab[data-p="0"] .brekkie:has-text("Bed and Breakfast")');         // die nächste Aufnahme geht sofort
    await p.throw('T20', '20', '20'); await p.waitForSelector('.slab[data-p="1"] .pop:not(.strong):has-text("100")');
    await p.start(['Nico', 'Lea'], { start: 101 }); await p.throw('T20', 'T20');
    await p.waitForSelector('.slab[data-p="0"] .shards.crack'); assert.equal(await n('.shards.crack i'), 6); assert.equal(await p.big(0), '101');
    await settled(0, '101'); assert.equal(await n('.shards'), 0);
    await p.start(['Nico', 'Lea'], {}, 'halve'); await p.throw('Rest daneben');
    await p.waitForSelector('.slab[data-p="0"] .shards.cut'); assert.equal(await p.textContent('.shards.cut i >> nth=0'), '40'); await settled(0, '20');
    // Beide Schalter greifen
    await p.evaluate(() => { db.settings.fun = false; }); await p.start(['Nico', 'Lea']); await p.throw('Daneben', 'Daneben', 'Daneben', '20', '5', '1', 'T20', '20', '20');
    await p.waitForSelector('.pop'); assert.equal(await n('.tumble, .brekkie'), 0);
    await p.evaluate(() => { db.settings.fx = false; }); await p.start(['Nico', 'Lea']);
    assert.equal(await p.evaluate(() => { throwDart('T20'); return document.querySelector('.slab .big span').textContent; }), '441');
    await p.throw('T20', '20'); await p.waitForTimeout(80); assert.equal(await n('.fx'), 0);
    await p.done();
    const q = await open(); await q.start(['Nico', 'Lea']); await q.throw('T20', 'T20', '20', 'Daneben', 'Daneben', 'Daneben'); await q.waitForTimeout(80);   // Gerät ohne Animationen
    assert.equal(await q.locator('.fx').count(), 0); await q.done();
  });

  add('Matchdart: Tafel pulsiert nur, wenn der nächste Dart das Match entscheidet, Herzschlag auf Wunsch', async () => {
    const p = await open(), on = () => p.locator('.slab.heart').count();
    await p.evaluate(() => { window.beats = []; Sound.heart = on => { beats.push(!!on); }; });
    const beat = () => p.evaluate(() => beats.at(-1));
    await p.start(['Nico', 'Lea'], { start: 40, legs: 1 }); assert.equal(await on(), 1); assert.equal(await beat(), false);              // Ton ist zuerst aus
    assert.match(await p.textContent('#darts'), /Match/);
    await p.evaluate(() => { db.settings.heart = true; paint(); }); assert.equal(await beat(), true);
    await p.throw('1'); assert.equal(await on(), 0); assert.equal(await beat(), false);
    await p.throw('1'); assert.equal(await on(), 1); assert.equal(await beat(), true);
    await p.evaluate(() => { location.hash = '#/'; }); await p.waitForSelector('.nav'); assert.equal(await beat(), false);
    await p.start(['Nico', 'Lea'], { start: 40, legs: 2 }); assert.equal(await on(), 0); assert.match(await p.textContent('#darts'), /Check/);
    await p.throw('D20'); await p.waitForSelector('.fest-leg'); await p.click('.fest'); assert.equal(await on(), 0);                  // Lea beginnt und braucht noch zwei Legs
    await p.throw('Daneben', 'Daneben', 'Daneben'); assert.equal(await on(), 1);
    await p.start(['Nico'], { start: 40, legs: 1 }); assert.equal(await on(), 0);                                                      // allein gibt es kein Match
    await p.done();
  });

  add('Neue Shows: Leg, hohes Finish, Rekorde, Killer, Shanghai, mit dem richtigen Ruf', async () => {
    const p = await open(); await p.evaluate(() => { window.calls = []; Sound.unlock(); Sound.play = l => { calls.push(l.filter(x => typeof x === 'string').join(' ')); }; });
    const heard = () => p.evaluate(() => calls.splice(0)), label = () => p.getAttribute('.fest', 'aria-label'), next = () => p.click('.fest');
    await p.start(['Nico', 'Lea'], { start: 100, legs: 3 });
    await p.throw('20', '20', '20', 'Daneben', 'Daneben', 'Daneben', 'D20'); await p.waitForSelector('.fest-leg');
    assert.equal(await label(), 'Leg für Nico'); assert.equal(await p.textContent('.fest-score'), 'Legs 1 : 0'); assert.equal((await heard()).at(-1), '40 shot');
    await next(); assert.equal((await heard()).at(-1), 'require 100'); await p.waitForSelector('.toast:has-text("Leg für Nico mit 4 Darts")');
    await p.throw('T20', 'D20'); await p.waitForSelector('.fest-high'); assert.equal(await label(), 'Lea checkt 100'); assert.equal(await p.locator('.badges').count(), 0);   // ohne frühere Spiele kein Rekord
    assert.equal((await heard()).at(-1), '100'); await next(); assert.equal((await heard()).at(-1), 'shot require 100');
    // Rekorde ab drei früheren Spielen
    for (let i = 0; i < 3; i++) { await p.start(['Nico'], { start: 100, legs: 1 }); await p.throw('20', '20', '20', 'D20'); await p.waitForSelector('.result'); assert.equal(await p.locator('.fest').count(), 0); }
    await p.start(['Nico'], { start: 100, legs: 1 }); await p.throw('10', '20', '20', 'Bull'); await p.waitForSelector('.fest-record');
    assert.equal(await p.textContent('.badges'), 'Neuer RekordHöchstes Finish: 50, bisher 40'); assert.equal((await heard()).at(-1), '50 record'); await next();
    await p.start(['Nico'], { start: 100, legs: 1 }); await p.throw('T20', 'D20'); await p.waitForSelector('.fest-high');
    assert.equal(await p.textContent('.badges'), 'Neuer RekordHöchstes Finish: 100, bisher 50Neuer RekordBestes Leg: 2 Darts, bisher 4'); await next(); assert.equal(await p.locator('.fest').count(), 0);
    await p.start(['Nico', 'Lea', 'Tom'], {}, 'killer'); await p.click('#pad .key:has-text("Eigene Zahl")'); assert.equal(await p.locator('.fest').count(), 0);
    await p.throw('Rest daneben'); await p.waitForSelector('.fest-skull'); assert.equal(await label(), 'Nico ist jetzt Killer'); assert.equal((await heard()).at(-1), 'killer'); await next();
    await p.waitForSelector('.toast:has-text("Nico ist jetzt Killer")');
    await p.start(['Nico', 'Lea'], {}, 'shanghai'); await p.evaluate(() => { ['S1', 'D1', 'T1'].forEach(throwDart); }); await p.waitForSelector('.fest-shanghai');
    assert.equal(await label(), 'Nico wirft einen Shanghai'); assert.equal((await heard()).at(-1), 'shanghai'); await next(); await p.waitForSelector('.fest-win'); assert.equal((await heard()).at(-1), 'match'); await next();
    // Jede Show lässt sich in den Einstellungen ausprobieren
    await p.evaluate(() => { location.hash = '#/einstellungen'; }); await p.waitForSelector('.tries');
    const kinds = await p.evaluate(() => Object.keys(TRY)); assert.deepEqual(kinds.slice().sort(), await p.evaluate(() => Object.keys(SHOWS).sort()));
    for (const k of kinds) { await p.click(`[data-k="try-${k}"]`); await p.waitForSelector('.fest-' + (k === '180' ? 'max' : k)); await next(); }
    await p.done();
  });

  add('Shows passen auf jeden Bildschirm, auch mit langem Namen', async () => {
    const p = await open();
    for (const [w, h] of [[360, 640], [740, 360], [1280, 760], [1669, 1190]]) {
      await p.setViewportSize({ width: w, height: h });
      for (const design of ['klassisch', 'duell', 'tv', 'geraet']) for (const kind of ['180', 'fish', 'high', 'nine', 'leg', 'win', 'record', 'skull', 'shanghai', 'row', 'champ', 'bingo']) {
        const out = await p.evaluate(async ([design, kind]) => {
          db.settings.design = design; applyTheme();
          const css = getComputedStyle(document.documentElement); await Promise.all(['--num', '--txt'].map(v => document.fonts.load('800 20px ' + css.getPropertyValue(v).split(',')[0])));
          runShows([[kind, { name: 'Maximilian der Große', nick: 'Der unglaubliche Hammer' }, tintCss(TINTS['#4c9bff']), { score: '11 : 10', title: 'Leg für Maximilian der Große', value: 124, darts: ['T20', 'D16', 'D16'], records: [['Höchstes Finish', '124', '96'], ['Bestes Leg', '15 Darts', '18']], field: 20, own: [0, 1, null, 1, 0, null, null, 1, 0], grid: [20, 5, 12, 9, 25, 14, 11, 8, 16], card: Array(25).fill(true), line: [0, 1, 2, 3, 4], size: 5, others: [[2, 'Christopher Alexander', '12 Punkte'], [3, 'Lea', '9 Punkte']] }]]);
          document.querySelector('.fest').getAnimations({ subtree: true }).forEach(a => (isFinite(a.effect.getComputedTiming().endTime) ? a.finish() : a.cancel()));
          return [...document.querySelectorAll('.fest-in, .fest-in span, .fest-in b, .fest-in p, .fest-cup')].map(e => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)).map(([e, r]) => `${e.className || e.tagName} ${Math.round(r.left)}-${Math.round(r.right)} ${Math.round(r.top)}-${Math.round(r.bottom)}`);
        }, [design, kind]);
        assert.deepEqual(out, [], `${kind} ${design} ${w}×${h}`);
      }
    }
    await p.done();
  });

  add('Big Fish springt in Blickrichtung aus dem Wasser und taucht wieder ein', async () => {
    const p = await open(1280, 760, 'no-preference');
    const path = await p.evaluate(async () => {
      runShows([['fish', { name: 'Nico', nick: '' }, '']]);
      const all = document.querySelector('.fest').getAnimations({ subtree: true }), nose = document.querySelector('.fish.one .fish-spot'), tail = document.querySelector('.fish.one .fish-tail'), mid = e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
      return [2390, 2800, 3230, 3650, 4070].map(ms => { all.forEach(a => { a.pause(); a.currentTime = ms; }); const n = mid(nose), t = mid(tail); return { x: n[0], y: n[1] / innerHeight, ahead: n[0] > t[0], up: n[1] < t[1] }; });
    });
    assert.ok(path.every((q, i) => !i || q.x > path[i - 1].x), 'schwimmt nach rechts');
    assert.ok(path.every(q => q.ahead), 'Kopf voraus');
    assert.deepEqual([path[1].up, path[3].up], [true, false]);
    assert.ok(path[0].y > .85 && path[2].y < .35 && path[4].y > .85, JSON.stringify(path.map(q => q.y.toFixed(2))));
    await p.done();
  });

  add('Gerät ohne Animationen: Standbilder, in den Einstellungen lassen sich die Shows freischalten', async () => {
    const p = await open(390, 844);
    await p.evaluate(() => { location.hash = '#/einstellungen'; });
    await p.click('[data-k="try-fish"]'); await p.waitForSelector('.fest.still'); await p.click('.fest');
    await p.click('.switch:has-text("Animationen trotzdem zeigen")');
    await p.click('[data-k="try-fish"]'); await p.waitForSelector('.fest:not(.still)');
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.fish.one > div')).animationDuration), '1.7s');
    await p.click('.fest'); await p.done();
    const q = await open(390, 844, 'no-preference');
    await q.evaluate(() => { location.hash = '#/einstellungen'; }); await q.waitForSelector('.skin');
    assert.equal(await q.locator('text=Animationen trotzdem zeigen').count(), 0);
    await q.done();
  });

  add('Killer über die Oberfläche: Killer werden, Leben nehmen, Ausscheiden, Undo, Sieg', async () => {
    const p = await open();
    await p.click('a.item:has-text("Killer")'); await p.click('text=Spiel starten'); await p.waitForSelector('#pad.prey');
    await p.start(['Nico', 'Lea', 'Tom'], { lives: 3, hit: 'D' }, 'killer'); await p.waitForSelector('#pad.prey');
    const hit = i => p.evaluate(i => live().p[i].num, i).then(n => p.click(`#pad [aria-label^="D${n},"]`)), lives = () => p.evaluate(() => live().p.map(q => q.lives));
    await hit(1); await hit(0); await hit(1);
    assert.deepEqual(await lives(), [3, 2, 3]); assert.match(await p.textContent('.toast'), /Nico ist jetzt Killer/);
    await p.throw('Rest daneben'); await p.throw('Rest daneben');
    await hit(1); await hit(1);
    assert.equal(await p.locator('#pad.prey .key:not(.fn)').count(), 2);          // Lea ist raus, ihre Taste auch
    assert.equal(await p.locator('.slab.out').count(), 1);
    await p.click('.gtop [aria-label="Rückgängig"]'); assert.equal(await p.locator('.slab.out').count(), 0);
    await hit(1); await hit(2);
    assert.equal(await p.getAttribute('.slab.on', 'data-p'), '2');                // Lea wird übersprungen
    await p.throw('Rest daneben'); await hit(2); await hit(2);
    await p.waitForSelector('.result'); assert.match(await p.textContent('.result h1'), /Nico gewinnt/);
    assert.match(await p.textContent('.page'), /Ausgeschaltet2/);
    await p.start(['Nico', 'Lea'], { lives: 3, hit: 'A' }, 'killer'); await p.waitForSelector('#pad.keys');
    await p.done();
  });

  add('Shanghai und Halve-It über die Oberfläche', async () => {
    const p = await open();
    await p.start(['Nico', 'Lea'], { rounds: 7 }, 'shanghai'); await p.waitForSelector('#pad.field');
    await p.throw('Rest daneben'); await p.click('#pad [aria-label="T1"]'); await p.click('#pad [aria-label="D1"]'); await p.click('#pad [aria-label="1"]');
    await p.waitForSelector('.result'); assert.match(await p.textContent('.result h1'), /Lea gewinnt/);
    await p.start(['Nico'], { start: 40 }, 'halve'); await p.waitForSelector('#pad.field');
    await p.click('#pad [aria-label="15"]'); await p.throw('Daneben', 'Daneben'); await p.throw('Rest daneben');
    assert.equal(await p.big(0), '28'); assert.match(await p.textContent('.toast'), /fällt auf 28/);
    await p.waitForSelector('#pad.keys');
    assert.equal(await p.getAttribute('#pad [data-mul="2"]', 'aria-pressed'), 'true');   // Doppelrunde: Doppel ist vorgewählt
    await p.click('#pad .key:text-is("D16")'); await p.click('#pad .key:text-is("D8")'); await p.click('#pad .key:text-is("Daneben")');
    assert.equal(await p.big(0), '76');
    for (let i = 0; i < 6; i++) await p.evaluate(() => { for (let k = 0; k < 3; k++) throwDart('M'); });
    await p.waitForSelector('.result'); assert.match(await p.textContent('.result'), /Geschafft/);
    await p.done();
  });

  add('Tic-Tac-Toe über die Oberfläche: Feld holen, Doppel und Triple, Undo, Sieg, nur zu zweit oder 2 gegen 2', async () => {
    const p = await open();
    await p.start(['Nico', 'Lea'], { need: 3, hit: 'A' }, 'ttt'); await p.waitForSelector('#pad.grid');
    const g = await p.evaluate(() => live().grid), cell = i => p.click(`#pad .cell >> nth=${i}`), score = () => p.$$eval('.trio .tp .num', l => l.map(e => +e.textContent));
    await p.click('#pad [data-mul="3"]'); await cell(0);                                 // Triple: Feld sofort vergeben
    assert.deepEqual(await score(), [1, 0]); assert.equal(await p.isDisabled('#pad .cell >> nth=0'), true);
    await cell(1); await p.click('#pad [data-mul="2"]'); await cell(1);                  // Einfach und Doppel sind auch drei
    assert.deepEqual(await score(), [2, 0]); assert.equal(await p.getAttribute('.trio .tp >> nth=1', 'class'), 'tp on');
    await p.click('.gtop [aria-label="Rückgängig"]'); assert.deepEqual(await score(), [1, 0]);
    assert.match(await p.getAttribute('.grid9 .cell >> nth=1', 'aria-label'), new RegExp(g[1] + ': Nico 1 von 3, Lea 0 von 3'));
    await p.throw('Daneben'); await p.throw('Rest daneben');
    await p.click('#pad [data-mul="2"]'); await cell(1); await p.click('#pad [data-mul="3"]'); await cell(2);
    await p.waitForSelector('.result'); assert.match(await p.textContent('.result h1'), /Nico gewinnt/); assert.match(await p.textContent('.page'), /Wertung: Felder/);
    await p.evaluate(() => { db.players = ['A', 'B', 'C', 'D'].map((name, i) => ({ id: 'q' + i, name, color: COLORS[i][0], fav: 0 })); db.setup = {}; save('players'); location.hash = '#/neu/ttt'; });
    await p.click('.pick:has-text("C")'); await p.click('text=Spiel starten'); assert.match(await p.textContent('.err'), /zu zweit oder zu viert/);
    await p.click('.pick:has-text("D")'); await p.click('text=Spiel starten'); assert.match(await p.textContent('.err'), /Schalte Teams ein/);
    await p.click('.switch:has-text("Teams")'); await p.click('button:text-is("Nur Doppel")'); await p.click('text=Spiel starten'); await p.waitForSelector('#pad.grid.plain');
    assert.equal(await p.textContent('.trio u.now'), 'A');
    await p.done();
  });

  add('Bingo: eigene Karte je Spieler, stempeln per Karte, Zahlen und Scheibe, Undo, Hinweis, Bingo-Show, Karten am Ende', async () => {
    const p = await open(390, 844);
    await p.click('a.item:has-text("Bingo")'); assert.equal(await p.locator('text=Einer Reihe').count(), 1);
    await p.click('button:text-is("3 × 3")'); await p.click('text=Spiel starten'); await p.waitForSelector('#pad.card');
    const [a, b] = await p.evaluate(() => live().cards); assert.notDeepEqual(a, b);
    assert.deepEqual(await p.$$eval('#pad .cell', l => l.map(e => e.textContent)), a.map(f => (f === '25' ? 'Bull' : f)));        // Tasten zeigen die eigene Karte
    const cell = i => p.click(`#pad .cell >> nth=${i}`), left = () => p.$$eval('.bc header span', l => l.map(e => e.textContent));
    await cell(0); await p.click('.regler [data-v="board"]'); await p.tap('T' + a[1]);                                             // Triple zählt auch
    assert.deepEqual(await left(), ['noch 1', 'noch 3']); assert.equal(await p.locator('.bc.on .hit').count(), 2);
    await p.click('.gtop [aria-label="Rückgängig"]'); assert.deepEqual(await left(), ['noch 2', 'noch 3']);
    await p.click('.regler [data-v="keys"]'); await cell(1); await p.throw('Daneben');
    assert.match(await p.textContent('.toast'), new RegExp(`braucht nur noch die ${a[2]} zum Bingo`));
    assert.deepEqual(await p.$$eval('#pad .cell', l => l.map(e => e.textContent)), b.map(f => (f === '25' ? 'Bull' : f)));         // jetzt die Karte der zweiten Person
    await cell(4); await p.throw('Rest daneben'); assert.equal(await p.locator('.bc >> nth=1 >> .hit').count(), 1);
    await p.keyboard.type(a[2]); await p.keyboard.press('Enter');
    await p.waitForSelector('.fest-bingo'); assert.match(await p.getAttribute('.fest', 'aria-label'), /hat Bingo/); await p.click('.fest');
    await p.waitForSelector('.final-cards'); assert.equal(await p.locator('.final-cards .bc').count(), 2); assert.equal(await p.locator('.final-cards .line').count(), 3);
    assert.match(await p.textContent('.page'), /Schnellstes Bingo4 Darts/);
    await p.click('text=Revanche'); await p.waitForSelector('#pad.card'); assert.notDeepEqual(await p.evaluate(() => live().cards[0]), a);   // neue Karten
    await p.start(['Nico'], { size: 3 }, 'bingo'); for (const i of [0, 4, 8]) await cell(i); await p.waitForSelector('.result h1:text-is("Bingo!")');
    await p.done();
  });

  add('Mickey Mouse über die Oberfläche', async () => {
    const p = await open();
    await p.click('a.item:has-text("Mickey Mouse")'); await p.click('text=Spiel starten'); await p.waitForSelector('#pad.keys.mickey');
    assert.equal(await p.locator('.crick .hd').count(), 10);
    await p.throw('T20', 'D20', 'T5');
    assert.deepEqual(await p.evaluate(() => { const m = live().p[0].marks; return [m[20], m.D, m.T]; }), [3, 1, 1]);
    assert.match(await p.getAttribute('.crick .nm >> nth=0', 'aria-label'), /1 Felder geschlossen/);
    const miss = () => p.evaluate(() => { for (let i = 0; i < 3; i++) throwDart('M'); });
    await miss(); await p.throw('T19', 'T18', 'T17'); await miss(); await p.throw('T16', 'T15', 'D1'); await miss(); await p.throw('D2', 'T1', 'T2'); await miss(); await p.throw('Bull', '25');
    await p.waitForSelector('.result'); assert.match(await p.textContent('.result'), /gewinnt.*9/s);
    await p.done();
  });

  add('Trefferbild: angetippte Stellen werden gespeichert, Zahlen nicht, Undo nimmt sie mit', async () => {
    const p = await open(390, 844);
    await p.start(['Nico'], { rounds: 5 }, 'score'); await p.board();
    await p.tap('T20'); await p.tap('S5'); await p.tap('S1');
    const at = await p.evaluate(() => db.active.visits[0].at);
    assert.equal(at.length, 3); assert.ok(Math.abs(at[0][0]) <= 2 && Math.abs(at[0][1] - 103) <= 2, JSON.stringify(at)); assert.ok(at[1][0] < 0 && at[2][0] > 0);
    await p.click('.gtop [aria-label="Rückgängig"]'); assert.deepEqual(await p.evaluate(() => [db.active.visits.length, db.active.spots.length]), [0, 2]);
    await p.click('.regler [data-v="keys"]'); await p.throw('20');
    assert.equal(await p.evaluate(() => db.active.visits[0].at[2]), null);
    await p.click('.regler [data-v="board"]'); for (let i = 0; i < 12; i++) await p.tap(i % 3 ? 'S20' : 'S5');
    await p.waitForSelector('.result');
    await p.evaluate(() => { db.players[0].id = 'p1'; db.players[0].name = 'Nico'; save('players'); filter.player = 'p1'; filter.mode = 'score'; location.hash = '#/statistik'; });
    await p.waitForSelector('.spots svg');
    assert.equal(await p.locator('.spots .dots circle').count(), 14);
    assert.match(await p.textContent('.spots'), /1 von 14 getroffen \(7 %\)\. Im Schnitt \d+ mm zu weit links/); assert.doesNotMatch(await p.textContent('.spots'), /null|undefined|NaN/);
    await p.click('.spots button:text-is("Alle Darts")'); assert.match(await p.textContent('.spots'), /14 Darts mit bekannter Stelle/);
    await p.done();
  });

  add('Dartabend: Spiele zählen automatisch, Tabelle, Siegerehrung, Bild, danach alles wie vorher', async () => {
    const p = await open(390, 844);
    await p.evaluate(() => { db.players = ['Nico', 'Lea', 'Tom'].map((name, i) => ({ id: 'q' + i, name, color: COLORS[i][0], fav: 0 })); save('players'); db.setup = { killer: { cfg: { lives: 5 }, seats: [{ id: 'q2' }, { bot: 4 }] } }; save('setup'); render(); });
    await p.click('text=Mehrere Spiele, eine Tabelle'); await p.fill('[data-k="night-name"]', 'Silvester'); await p.click('text=Abend starten');
    await p.waitForSelector('.night-table'); assert.equal(await p.textContent('h1'), 'Silvester'); assert.equal(await p.locator('.night-table tbody tr').count(), 3);
    const throws = l => p.evaluate(l => l.forEach(c => throwDart(c)), l), M = ['M', 'M', 'M'];
    await p.click('.tile:has-text("Killer")'); await p.waitForSelector('.seat'); assert.equal(await p.locator('.seat').count(), 3); await p.click('text=Spiel starten'); await p.waitForSelector('#pad.prey');
    const n = await p.evaluate(() => live().p.map(q => 'D' + q.num));
    await throws([n[0], n[1], n[1], ...M, ...M, n[1], n[1], n[1], ...M, n[2], n[2], n[2], ...M, n[2], n[2]]);    // Nico gewinnt, Tom wird Zweiter
    await p.waitForSelector('.result'); await p.evaluate(() => endShow(true));
    assert.match(await p.textContent('.night-table'), /1\.Nico113.*2\.Tom101.*3\.Lea100/s);
    await p.click('text=Weiter am Abend'); await p.click('.tile:has-text("301")');
    await p.click('[aria-label="Tom entfernen"]'); await p.evaluate(() => { location.hash = '#/'; }); await p.waitForSelector('.night-card'); assert.match(await p.textContent('.night-card'), /Nico führt mit 3 Punkten nach 1 Spiel/);
    await p.evaluate(() => { const P = db.players; startGame({ mode: 'x01', cfg: { ...MODE.x01.cfg, start: 170, legs: 1 }, players: [{ ...P[1] }, { ...P[0] }] }); });
    await p.waitForSelector('#pad.keys'); await throws(['T20', 'T20', 'D25']); await p.waitForSelector('.result'); await p.evaluate(() => { endShow(true); location.hash = '#/abend'; });
    await p.waitForSelector('.awards'); assert.match(await p.textContent('.awards'), /Höchstes Finish170Lea/);
    await p.reload(); await p.evaluate(() => { location.hash = '#/abend'; }); await p.click('text=Abend beenden'); await p.click('text=Zur Siegerehrung');
    await p.waitForSelector('.fest-champ'); assert.equal(await p.getAttribute('.fest', 'aria-label'), 'Lea & Nico gewinnen den Dartabend');   // gleich viele Punkte, Siege und Spiele
    await p.click('.fest'); assert.equal(await p.locator('.podium li').count(), 3);
    assert.deepEqual(await p.evaluate(() => db.setup.killer.seats), [{ id: 'q2' }, { bot: 4 }]);                        // alte Besetzung ist zurück
    await p.click('text=Bild teilen'); await p.waitForSelector('.shot');
    assert.deepEqual(await p.evaluate(async () => { const i = document.querySelector('.shot'); await i.decode(); return [i.naturalWidth, i.naturalHeight]; }), [1080, 1350]);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('dialog button:text-is("Speichern")')]); assert.match(dl.suggestedFilename(), /^dartabend-\d{4}-\d\d-\d\d\.png$/);
    await p.click('dialog button:text-is("Schließen")'); await p.evaluate(() => { location.hash = '#/'; }); await p.waitForSelector('text=Mehrere Spiele, eine Tabelle');
    await p.evaluate(() => { location.hash = '#/abend'; }); await p.waitForSelector('text=Frühere Abende');
    // vergessener Abend: endet von selbst, spätere Spiele zählen nicht mehr dazu
    assert.deepEqual(await p.evaluate(() => { const at = Date.now() - 20 * 36e5; db.evenings.push({ id: 'alt', at, end: null, name: '', ids: [] }, ); db.history.push({ ...db.history[0], id: 'x9', at, end: at + 1000, abend: 'alt' }); const t = tonight(), e = db.evenings.find(x => x.id === 'alt'); return [t, e.end === at + 1000]; }), [null, true]);
    await p.done();
  });

  add('Sicherung mit Einlaufliedern: auf einem anderen Gerät wieder da, Ergänzen behält eigene Lieder', async () => {
    const p = await open(390, 844);
    await p.evaluate(() => { db.players = [{ id: 'q0', name: 'Nico', color: COLORS[0][0], fav: 0 }, { id: 'q1', name: 'Lea', color: COLORS[1][0], fav: 0 }]; save('players'); db.evenings = [{ id: 'n1', at: 1e12, end: 1e12 + 5, name: 'Neujahr', ids: ['q0'] }]; save('evenings'); location.hash = '#/spieler'; });
    await p.click('.seat >> nth=0'); await p.setInputFiles('[data-k="song-file"]', { name: 'Mein "Lied".wav', mimeType: 'audio/wav', buffer: wav(40) }); await p.waitForSelector('.song-on');
    const before = await p.evaluate(async () => { const r = await Songs.get('q0'); return [r.name, r.start, r.file.byteLength]; });
    await p.evaluate(() => { location.hash = '#/einstellungen'; }); assert.match(await p.textContent('.switch:has-text("Einlauflieder mitnehmen")'), /1 Lied, etwa 0,9 MB/);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=Alles exportieren')]); const fs = require('node:fs/promises'), full = await fs.readFile(await dl.path()), file = { name: 'sicherung.json', mimeType: 'application/json', buffer: full };
    await p.waitForSelector('text=mit 1 Lied.');
    await p.click('.switch:has-text("Einlauflieder mitnehmen")'); const [small] = await Promise.all([p.waitForEvent('download'), p.click('text=Alles exportieren')]);
    assert.ok(full.length > 8e5 && (await fs.readFile(await small.path())).length < 5000);
    await p.done();
    const q = await open(390, 844); await q.mouse.click(5, 5); await q.evaluate(() => { location.hash = '#/einstellungen'; });
    await q.setInputFiles('input[type=file]', file); assert.match(await q.textContent('dialog'), /1 Einlauflied/); await q.click('dialog button:text-is("Ersetzen")');
    await q.waitForSelector('text=Import fertig. 1 Lied übernommen.');
    assert.deepEqual(await q.evaluate(async () => { const r = await Songs.get('q0'); return [r.name, r.start, r.file.byteLength]; }), before);
    assert.deepEqual(await q.evaluate(() => [db.players[0].song.name, db.players[1].song ?? null, db.evenings[0].name]), ['Mein "Lied"', null, 'Neujahr']);
    await q.evaluate(async () => { db.players[0].song = await Songs.store('q0', 'Eigenes', (await Songs.get('q0')).file, 0); save('players'); });
    await q.setInputFiles('input[type=file]', file); await q.click('dialog button:text-is("Ergänzen")'); await q.waitForSelector('text=Import fertig.');
    assert.equal(await q.evaluate(async () => (await Songs.get('q0')).name), 'Eigenes');
    await q.done();
  });

  add('Teams 2 gegen 2: Einrichten, Wurfreihenfolge, Werte je Person, Statistik', async () => {
    const p = await open();
    await p.evaluate(() => { db.players = ['Nico', 'Lea', 'Tom', 'Ida'].map((name, i) => ({ id: 'q' + i, name, color: COLORS[i][0], fav: 0 })); save('players'); db.setup = {}; location.hash = '#/neu/x01/301'; });
    await p.click('.switch:has-text("Teams")'); assert.match(await p.textContent('.err'), /genau 4 Spieler/);
    await p.click('.pick:has-text("Tom")'); await p.click('.pick:has-text("Ida")'); await p.click('.switch:has-text("Teams")');
    assert.equal(await p.locator('.team-head').count(), 2);
    await p.click('[data-k="Legs-"]'); await p.click('[data-k="Legs-"]'); await p.click('text=Spiel starten'); await p.waitForSelector('#pad.keys');
    assert.equal(await p.locator('.slab').count(), 2); assert.equal(await p.textContent('.slab.on u.now'), 'Nico');
    await p.throw('T20', 'T20', 'T20', '1', '1', '1');
    assert.equal(await p.textContent('.slab.on u.now'), 'Lea');
    await p.throw('T20', '20', '9', '1', '1', '1'); assert.equal(await p.big(0), '32');
    await p.throw('D16'); await p.waitForSelector('.result');
    assert.match(await p.textContent('.result h1'), /Nico & Lea gewinnen/);
    assert.match(await p.textContent('.page'), /Jeder für sich/);
    await p.evaluate(() => { filter.player = 'q1'; location.hash = '#/statistik'; }); await p.waitForSelector('.kpis');
    assert.match(await p.textContent('.page'), /Spiele1Siege1Average89,00/);
    await p.done();
  });

  add('Doppel-Statistik: Quote je Doppel, bestes Doppel, Lieblingsdoppel übernehmen', async () => {
    const p = await open();
    await p.evaluate(() => {
      const me = db.players[0], add = (start, visits, i) => db.history.push({ id: 'd' + i, at: Date.now() - i * 1000, end: 1, mode: 'x01', cfg: { ...MODE.x01.cfg, start, legs: 1 }, players: [{ ...me }], visits: visits.map(x => ({ x })) });
      for (let i = 0; i < 6; i++) add(32, [['M', 'D16']], i);
      for (let i = 6; i < 10; i++) add(40, [['M', 'M', 'M'], ['D20']], i);
      save('history'); location.hash = '#/statistik';
    });
    await p.waitForSelector('.dbl');
    assert.match(await p.textContent('.dbl li >> nth=0'), /D20.*25 %.*4 von 16/); assert.match(await p.textContent('.dbl li >> nth=1'), /D16.*50 %.*6 von 12/);
    assert.match(await p.textContent('.kpis.two'), /Dein bestes DoppelD16 50 %Am schwächstenD20 25 %/);
    await p.click('text=D16 als Lieblingsdoppel nehmen');
    assert.equal(await p.evaluate(() => db.players[0].fav), 16);
    await p.done();
  });

  add('Rivale: startet mit deinem Average und wirft von selbst', async () => {
    const p = await open();
    await p.evaluate(() => {
      db.settings.tempo = 'off';
      for (let i = 0; i < 3; i++) db.history.push({ id: 'r' + i, at: i + 1, end: 1, mode: 'x01', cfg: { ...MODE.x01.cfg, start: 301, legs: 1 }, players: [{ ...db.players[0] }], visits: [['T20', '20', '20'], ['T20', '20', '20'], ['T17', '10', 'D20']].map(x => ({ x: x.map(c => (/^\d/.test(c) ? 'S' + c : c)) })) });
      location.hash = '#/neu/x01/501';
    });
    await p.click('[aria-label="Spieler 2 entfernen"]'); await p.click('.pick:has-text("Rivale")'); await p.click('text=Spiel starten'); await p.waitForSelector('#pad.keys');
    assert.equal(await p.evaluate(() => Math.round(db.active.players[1].prior)), 100);
    await p.throw('20', '20', '20'); await p.waitForFunction(() => db.active.visits.length === 2);
    assert.equal(await p.textContent('.slab[data-p="1"] .who b'), 'Rivale');
    await p.done();
  });

  add('Schnapszahl: Hinweise, Show, Aufgabe vergeben, Undo, dreimal daneben, eigene Aufgaben, Zusammenfassung', async () => {
    const p = await open(390, 844), box = () => p.waitForSelector('dialog.gift-box'), task = () => p.textContent('.gift'), stand = () => p.evaluate(() => live().p.map(q => [q.score, q.got]));
    await p.click('a.item:has-text("Schnapszahl")'); await p.click('button:text-is("Eigene")'); await p.click('text=Spiel starten');
    assert.match(await p.textContent('.err'), /mindestens eine eigene Aufgabe/); await p.fill('textarea', '  Hampelmann\n\nLied summen \n'); await p.click('text=Spiel starten'); await p.waitForSelector('#pad.keys');
    assert.deepEqual(await p.evaluate(() => live().cfg.own), ['Hampelmann', 'Lied summen']);
    await p.throw('20', '5'); assert.deepEqual((await p.darts())[2], '>8'); assert.match(await p.textContent('#darts'), /macht 33/); assert.match(await p.textContent('.slab.on .sub'), /33 mit 8, 44 mit 19/);
    assert.deepEqual(await p.$$eval('#pad .want', l => l.map(e => e.textContent)), ['8', '19']); await p.click('#pad [data-mul="2"]'); assert.deepEqual(await p.$$eval('#pad .want', l => l.map(e => e.textContent)), ['D4', 'D15']); await p.click('#pad [data-mul="2"]');
    await p.throw('8'); await p.waitForSelector('.fest-schnaps'); assert.match(await p.getAttribute('.fest', 'aria-label'), /33, eine Schnapszahl/); assert.equal(await p.locator('dialog').count(), 0); await p.click('.fest');
    await box(); const first = await task(); assert.ok(['Hampelmann', 'Lied summen'].includes(first)); await p.click('text=Andere Aufgabe'); assert.notEqual(await task(), first);
    await p.click('text=Alles klar'); assert.deepEqual(await stand(), [[1, 0], [0, 1]]);                                    // zu zweit bekommt sie die andere Person
    await p.click('.gtop [aria-label="Rückgängig"]'); assert.deepEqual(await stand(), [[0, 0], [0, 0]]); assert.deepEqual((await p.darts()).slice(0, 2), ['20', '5']);
    await p.click('.gtop [aria-label="Wiederholen"]'); assert.deepEqual(await stand(), [[1, 0], [0, 1]]);
    // Zu viert wählt man aus, wer sie bekommt. Der Computer bekommt keine und wartet, bis das Fenster zu ist.
    await p.evaluate(() => { db.settings.fx = false; db.settings.tempo = 'off'; }); await p.start(['Nico', 'Lea', 'Tom', 4], { goal: 5, tasks: 'mix' }, 'schnaps');
    await p.throw('20', '5', '8'); await box(); assert.deepEqual(await p.$$eval('.gift-to button', l => l.map(e => e.textContent)), ['Lea', 'Tom']); await p.click('.gift-to >> text=Tom'); await p.waitForSelector('.toast:has-text("geht an Tom")');
    await p.throw('1', '1', '1', 'Daneben', 'Daneben', 'Daneben'); await box(); assert.match(await p.textContent('dialog'), /Tom bekommt selbst/); await p.waitForTimeout(150); assert.equal(await p.evaluate(() => live().rows.length), 3);
    await p.keyboard.press('Escape'); await p.waitForFunction(() => live().rows.length >= 4); assert.equal(await p.evaluate(() => live().rows[2].gift.to), 2);
    // Ohne Aufgaben gibt es kein Fenster. 111 zählt doppelt und gewinnt hier sofort.
    await p.evaluate(() => { db.settings.fx = true; }); await p.start(['Nico', 'Lea'], { goal: 3, tasks: 'off' }, 'schnaps');
    await p.throw('20', '5', '8'); await p.waitForSelector('.fest'); await p.click('.fest'); assert.equal(await p.locator('dialog').count(), 0); await p.throw('Daneben', 'Daneben', 'Daneben'); assert.equal(await p.locator('dialog').count(), 0);
    await p.throw('T20', '11', 'D20'); await p.waitForSelector('.fest-schnaps'); await p.click('.fest'); await p.waitForSelector('.fest-win'); await p.click('.fest'); await p.waitForSelector('.result h1:text-is("Nico gewinnt")');
    assert.equal(await p.evaluate(() => db.history.at(-1).cfg.own), undefined); assert.equal(await p.locator('.gifts').count(), 0);
    await p.start(['Nico', 'Lea'], { goal: 2, tasks: 'mix' }, 'schnaps'); await p.throw('20', '5', '8'); await p.waitForSelector('.fest'); await p.click('.fest'); await box(); const given = await task(); await p.click('text=Alles klar');
    await p.throw('1', '1', '1', '20', '5', '8'); await p.waitForSelector('.result'); await p.evaluate(() => endShow(true)); assert.match(await p.textContent('.gifts'), new RegExp('33Nico an Lea' + given));
    await p.done();
  });

  add('Trainingsplan: von der Startseite bis zum Ergebnis, Vergleich, neuer Plan, Tage in Folge', async () => {
    const p = await open(390, 844), codes = () => p.$$eval('.steps .num', l => l.map(e => e.textContent));
    await p.evaluate(() => { db.players[0].name = 'Nico'; save('players'); render(); });
    assert.match(await p.textContent('.plan-card'), /Nico: Heute D20, D16 und D8, etwa 10 Minuten/);
    await p.click('.plan-card'); await p.waitForSelector('.steps'); assert.deepEqual((await codes()).slice(0, 4), ['T20', 'D20', 'D16', 'D8']); assert.match(await p.textContent('.progress, .form-cols'), /Nach deinem ersten Training/);
    await p.click('button:text-is("5 Minuten")'); const plan = await codes(); assert.equal(plan.length, 4); await p.reload(); await p.evaluate(() => { location.hash = '#/training'; }); await p.waitForSelector('.steps'); assert.deepEqual(await codes(), plan);   // bleibt am selben Tag gleich
    await p.click('text=Training starten'); await p.waitForSelector('#pad.keys'); assert.equal(await p.textContent('.wins'), 'Teil 1/4'); assert.deepEqual(await p.darts(), ['>T20', '>T20', '>T20']);
    for (let i = 0; i < 3; i++) await p.throw('20', '20', '20');
    await p.waitForSelector('#pad.two'); await p.waitForSelector('.toast:has-text("Weiter mit D20, 9 Darts")'); assert.equal(await p.big(0), 'D20');
    await p.throw('Treffer', 'Daneben', 'Treffer'); assert.match(await p.textContent('.facts'), /Treffer2Darts3 von 9Quote66 %|Treffer2Darts3 von 9Quote67 %/);
    await p.click('.regler [data-v="board"]'); await p.tap('D20'); await p.click('.regler [data-v="keys"]'); await p.throw('Rest daneben', 'Rest daneben');
    // Unterbrechen und fortsetzen
    await p.click('[aria-label^="Zum Start"]'); await p.waitForSelector('.resume'); await p.click('.plan-card'); await p.click('text=Training fortsetzen'); assert.equal(await p.big(0), 'D16');
    await p.throw('Rest daneben', 'Rest daneben', 'Rest daneben'); await p.waitForSelector('#pad.keys');
    const rest = await p.evaluate(() => planTask(live()).rest); assert.equal(await p.big(0), String(rest));
    await p.evaluate(() => { while (db.active && !db.active.end) { const C = ctx(); throwDart(visitModel(C.S, C.partial).aims[0]); } });
    await p.waitForSelector('.result h1:text-is("Training geschafft")'); const text = await p.textContent('.steps');
    assert.match(text, /T20Einwerfen180 Punkte mit 9 Darts60,0zum ersten Mal/); assert.match(text, /D20Doppel 203 von 9 getroffen33 %/); assert.match(text, /3 von 3 geschafft100 %/);
    await p.click('text=Zum Trainingsplan'); await p.waitForSelector('.plan-done'); assert.notDeepEqual(await codes(), plan); assert.equal(await p.locator('.cal .on').count(), 1); assert.match(await p.textContent('.progress'), /Noch 3 Trainings/);
    await p.evaluate(() => { location.hash = '#/'; }); await p.waitForSelector('.plan-card .done'); assert.match(await p.textContent('.plan-card'), /Heute erledigt/);
    // Frühere Tage dazu: Serie und Vergleich mit dem Anfang
    await p.evaluate(() => { const g = db.history.at(-1); [1, 2, 4, 5].forEach(d => { const x = JSON.parse(JSON.stringify(g)); x.id += d; x.at -= d * 864e5; if (d > 3) x.visits.slice(3, 9).forEach(v => { v.x = ['M', 'M', 'M']; }); db.history.push(x); }); save('history'); location.hash = '#/training'; });
    await p.waitForSelector('h2:text-is("3 Tage in Folge")'); assert.equal(await p.locator('.cal .on').count(), 5); assert.match(await p.textContent('.plan-kpis'), /Doppel16 %▲ am Anfang 0 %|Doppel17 %▲ am Anfang 0 %/); assert.match(await p.textContent('.dbl-steps'), /D20zuerst 0 %, zuletzt 33 %5 Mal/);
    await p.click('.seg button:text-is("Punkte")'); await p.waitForSelector('.progress h3:text-is("Punkte je Aufnahme")');
    // Die zweite Person hat ihren eigenen Plan, die Statistik kennt den Modus, der alte Weg führt hierher
    await p.click('.pick:has-text("Spieler 2")'); assert.equal(await p.locator('.cal').count(), 0); assert.equal(await p.evaluate(() => db.setup.last), undefined);
    await p.evaluate(() => { filter.player = db.players[0].id; filter.mode = 'plan'; location.hash = '#/statistik'; }); await p.waitForSelector('.dbl'); assert.match(await p.textContent('.page'), /Doppelquote/);
    await p.evaluate(() => { location.hash = '#/neu/plan'; }); await p.waitForSelector('.steps'); assert.equal(await p.evaluate(() => location.hash), '#/training');
    await p.done();
  });

  add('Partyspiele passen in jedem Design auf 360 px', async () => {
    const p = await open();
    for (const design of ['klassisch', 'duell', 'tv', 'geraet']) for (const [mode, cfg, n] of [['killer', { hit: 'D', lives: 5 }, 8], ['killer', { hit: 'D', lives: 9 }, 4], ['killer', { hit: 'A', lives: 3 }, 3], ['shanghai', { rounds: 7 }, 2], ['halve', { start: 40 }, 5], ['ttt', { need: 3, hit: 'A' }, 2], ['ttt', { need: 1, hit: 'D' }, 2], ['mickey', { low: 12, points: true }, 4], ['mickey', { low: 15, points: false }, 8], ['bingo', { size: 5, mix: true }, 2], ['bingo', { size: 5, goal: 'full' }, 5], ['bingo', { size: 4 }, 8], ['bingo', { size: 3 }, 1], ['schnaps', { goal: 5, tasks: 'mix' }, 2], ['schnaps', { goal: 5, tasks: 'mix' }, 8],
      ...['score', 'dbl', 'out'].map(k => ['plan', { min: 10, blocks: [{ k, f: 20, n: 2, list: [[110, 20], [98, 18]] }, { k: 'dbl', f: 18, n: 4 }] }, 1])]) {
      await p.evaluate(d => { db.settings.design = d; applyTheme(); }, design);
      await p.start(['Maximilian', 'Lea', 'Christopher', 'Tom', 'Ida', 'Jo', 'Kim', 'Ben'].slice(0, n), cfg, mode); await p.waitForTimeout(40);
      const r = await p.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, over: Math.max(0, Math.round(document.querySelector('#pad').getBoundingClientRect().bottom - innerHeight)), low: [...document.querySelectorAll('#pad .key')].filter(k => k.getBoundingClientRect().height < 48).length }));
      assert.deepEqual(r, { x: 0, over: 0, low: 0 }, `${design} ${mode} ${n}`);
    }
    await p.done();
  });

  for (const [id, name, start] of [['duell', 'Duell', 'Los'], ['tv', 'Übertragung', 'Match starten'], ['geraet', 'Gerät', 'Starten']]) {
    add(`Design ${name}: vom Start bis zum Sieg, passt auf 360 px`, async () => {
      const p = await open();
      const wide = where => p.evaluate(() => document.documentElement.scrollWidth - innerWidth).then(w => assert.equal(w, 0, where));
      await p.evaluate(d => { db.settings.design = d; save('settings'); applyTheme(); render(); }, id);
      for (const hash of ['', 'neu/x01/501', 'neu/cricket/cut', 'statistik', 'spieler', 'turnier/neu', 'einstellungen', '']) {
        await p.evaluate(h => { location.hash = '#/' + h; }, hash); await p.waitForTimeout(30); await wide(hash || 'Start');
      }
      await p.click(`button:text-is("${start}")`);
      await p.waitForSelector('#pad.keys');
      for (const input of ['Zahlen', 'Dartscheibe']) for (const rest of [501, 81]) {
        await p.start(['Maximilian der Große', 'Lea'], { start: rest, sets: 2 });
        await p.click(`.regler [aria-label="${input}"]`); await p.waitForTimeout(30);
        const r = await p.evaluate(() => {
          const box = e => e.getBoundingClientRect(), pad = box(document.querySelector('#pad'));
          return { low: [...document.querySelectorAll('#pad .key')].filter(k => box(k).height < 55.9 || box(k).width < 43).map(k => k.textContent), over: Math.max(0, Math.round(pad.bottom - innerHeight)),
            cut: [...document.querySelectorAll('.slab')].filter(s => { const a = box(s), b = box(s.querySelector('.big span')); return b.left < a.left - 1 || b.right > a.right + 1 || b.top < a.top - 1 || b.bottom > a.bottom + 1; }).map(s => s.dataset.p) };
        });
        assert.deepEqual(r, { low: [], over: 0, cut: [] }, `${input}, Rest ${rest}`);
        await wide(input);
      }
      await p.start(['Max', 'Lea'], { start: 60, legs: 1 });
      await p.click('.regler [aria-label="Zahlen"]');
      await p.throw('20', 'D10', 'D9');
      assert.equal(await p.getAttribute('.slab.on', 'data-p'), '1');
      assert.equal(await p.big(0), '2');
      await p.throw('20', 'D20');
      await p.waitForSelector('.result');
      assert.match(await p.textContent('.result'), /Lea gewinnt/);
      await p.start(['Max', 'Lea', 'Tom', 'Ida', 'Kim'], {}, 'cricket'); await p.throw('T20'); await wide('Cricket');
      assert.equal(await p.locator('.crick .nm').count(), 5);
      await p.click('[aria-label^="Zum Start"]');
      assert.equal((await p.textContent(id === 'tv' ? '.slate-brand' : '.left > .brand')), 'Dart-Scorer');
      if (id === 'geraet') assert.equal(new Set(await p.$$eval('.resume .scores .num', l => l.slice(0, 2).map(e => Math.round(e.getBoundingClientRect().top)))).size, 1);
      await p.click(id === 'duell' ? '.los' : id === 'tv' ? 'text=Match fortsetzen' : 'text=Spiel fortsetzen');
      await p.waitForSelector('#pad.cricket');
      await p.done();
    });
  }

  add('Design Duell: Bildschirm in der Farbe der Person am Wurf, gleiche Farben werden getrennt', async () => {
    const p = await open(), back = () => p.evaluate(() => [getComputedStyle(document.querySelector('.game')).backgroundColor, document.querySelector('meta[name="theme-color"]').content]);
    await p.evaluate(() => { db.settings.design = 'duell'; applyTheme(); });
    await p.start(['Max', 'Lea']); await p.waitForSelector('.game');
    assert.deepEqual(await back(), ['rgb(43, 63, 224)', '#2b3fe0']);
    await p.throw('20', '20', '20');
    assert.deepEqual(await back(), ['rgb(255, 112, 72)', '#ff7048']);
    const same = await p.evaluate(() => { const t = tints([...Array(8)].map(() => ({ color: '#4c9bff' }))); return new Set(t.map(x => x[0])).size; });
    assert.equal(same, 8);
    await p.click('[aria-label^="Zum Start"]'); await p.waitForSelector('.poster');
    assert.equal((await back().catch(() => p.getAttribute('meta[name="theme-color"]', 'content'))), '#eef0ff');
    await p.done();
  });

  add('Design Gerät: Drehknopf wählt den Startwert, der Schalter lässt sich direkt antippen', async () => {
    const p = await open();
    await p.evaluate(() => { db.settings.design = 'geraet'; applyTheme(); render(); });
    await p.click('.dial button:has-text("701")');
    assert.equal(await p.textContent('.dial .num'), '701');
    await p.click('text=Starten'); await p.waitForSelector('#pad.keys');
    assert.equal(await p.big(0), '701');
    const tap = async () => { const r = await p.locator('.desk .regler').boundingBox(); await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); };
    await tap(); await p.waitForSelector('#pad.board'); await tap(); await p.waitForSelector('#pad.keys');
    await p.done();
  });

  add('Start in höchstens drei Klicks, Schnellstart in einem', async () => {
    const p = await open();
    assert.equal(await p.title(), 'Dart-Scorer, der Punktezähler für Steeldart');
    await p.click('text=Schnellstart');
    await p.waitForSelector('#pad.keys');
    await p.click('[aria-label^="Zum Start"]');
    await p.click('a.tile:has-text("301")'); await p.click('text=Spiel starten');
    await p.waitForSelector('#pad.keys');
    assert.equal(await p.big(0), '301');
    await p.done();
  });

  add('TV-Modus und Handicap mit acht Spielern', async () => {
    const p = await open(1280, 760);
    await p.start(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    await p.throw('20', '20', '20');
    assert.equal(await p.locator('.slab').count(), 8);
    await p.click('[aria-label="TV-Modus"]');
    assert.equal(await p.isVisible('#pad'), false);
    for (const d of ['20', 't20', '20']) { await p.keyboard.type(d); await p.keyboard.press('Enter'); }
    assert.equal(await p.big(1), '401');
    await p.keyboard.press('Escape');
    await p.waitForSelector('#pad', { state: 'visible' });
    await p.done();
  });

  await Promise.all(all);
});
