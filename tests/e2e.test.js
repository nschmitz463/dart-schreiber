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
    assert.deepEqual(await heard(), ['41', 'v180 require 120']);
    await p.throw('T20', 'T20');
    assert.deepEqual(await heard(), ['bust']);
    await p.throw('20', '20', '20');
    assert.deepEqual(await heard(), ['60 require 120']);
    await p.throw('T20', '20', 'D20'); await p.waitForSelector('.result');
    assert.deepEqual(await heard(), ['120 match']);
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
    await p.click('text=180 ausprobieren'); await p.waitForSelector('.fest.still');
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
