// Legt die Web-Dateien für die iOS-App nach www/. Quelle bleiben die Ordner im Repo; www/ wird
// bei jedem Bau neu erzeugt und nicht eingecheckt.
const fs = require('fs');
const path = require('path');

const ORDNER = ['1x1-trainer', 'knobel', 'jumpnrun', 'zahlenjagd'];
// In der App liegen alle Dateien auf dem Gerät, Service Worker gibt es dort nicht.
const OHNE = /^(sw\.js|\.DS_Store|(super-)?admin[\w-]*\.(html|js|css))$/; // die Verwaltung gibt es nur im Browser
// Eigene Startseite, weil der Trainer die Spiele über ../ aus den Nachbarordnern lädt.
const START = `<!DOCTYPE html>
<html lang="de">
<meta charset="utf-8">
<title>Rechenheld</title>
<script>location.replace('1x1-trainer/index.html')</script>
</html>
`;

function kopiereWeb(repo, ziel) {
  fs.rmSync(ziel, { recursive: true, force: true });
  for (const ordner of ORDNER) {
    fs.cpSync(path.join(repo, ordner), path.join(ziel, ordner), {
      recursive: true, filter: quelle => !OHNE.test(path.basename(quelle)),
    });
  }
  fs.writeFileSync(path.join(ziel, 'index.html'), START);
  const trainer = fs.readFileSync(path.join(ziel, '1x1-trainer/index.html'), 'utf8');
  return trainer.match(/const APP_VERSION\s*=\s*['"]([\d.]+)['"]/)[1];
}

module.exports = { kopiereWeb };

if (require.main === module) {
  console.log(kopiereWeb(path.join(__dirname, '..'), path.join(__dirname, 'www')));
}
