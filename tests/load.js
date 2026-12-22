// Lädt Spiellogik und Computergegner direkt aus der index.html, damit genau der ausgelieferte Code getestet wird.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = id => {
  const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'));
  if (!m) throw new Error('Script-Block fehlt: ' + id);
  return m[1];
};
module.exports = vm.runInThisContext(script('engine') + script('bot') + ';({ Engine, Bot })');
