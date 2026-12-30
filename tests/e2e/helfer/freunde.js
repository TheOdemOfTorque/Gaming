// Freundes-Code im Browser: Ben und Ida sind in keiner Gruppe, Mia und Tom in EINS-0001 (siehe gruppen.js).
// Hinter der Seite läuft der echte Server-Code.
const crypto = require('crypto');
const { expect } = require('../fixtures');
const { w, neueWelt, verbinde, mp } = require('./gruppen');
const { frischerStart } = require('./start');
const DuellLogic = require('../../../1x1-trainer/duell-logic.js');

const PHASE_B = '2027-02-01T06:00:00Z';
const uuid = () => crypto.randomUUID();

async function neueFreundeWelt() {
  await neueWelt();
  w.env.PHASE_B_AB = PHASE_B;
  w.db.prepare("INSERT INTO einstellungen VALUES ('phase_b_gesehen', ?)").run(String(Date.parse(PHASE_B)));
  w.eltern = {};
  w.ruf = (methode, pfad, wer, body) => w.anfrage(methode, '/api/' + pfad, body, wer ? { 'X-Player-Token': w.token[wer] } : {});
  w.kind = async (wer, nickname = wer) => {
    const { status, body } = await w.ruf('POST', 'freunde/kind', null, { nickname, kennung: uuid(), zustimmung: 'freunde-1' });
    expect([wer, status]).toEqual([wer, 200]);
    w.token[wer] = body.token; w.id[wer] = body.id; w.eltern[wer] = body.elternCode;
    await w.ruf('GET', 'freunde', wer); // erste Meldung
  };
  w.einschalten = async wer => expect((await w.ruf('POST', 'freunde/zustimmung', wer, { fassung: 'freunde-1' })).status).toBe(200);
  w.code = async wer => (await w.ruf('POST', 'freunde/code', wer)).body.code;
  w.befreunde = async (a, b) => {
    const r = await w.ruf('POST', 'freunde/einloesen', a, { code: await w.code(b) });
    expect([a, b, r.status]).toEqual([a, b, 200]);
    await w.ruf('POST', 'freunde/gesehen', b, { ids: [r.body.freund.id] });
    return r.body.freund.id;
  };
  w.freunde = async wer => (await w.ruf('GET', 'freunde', wer)).body.freunde;
  w.kinder = () => w.db.prepare("SELECT anzeigename AS n FROM players WHERE anzeigename IS NOT NULL ORDER BY n").all().map(z => z.n);
}

// Öffnet die App als dieses Kind. wer null: ohne Gruppe und ohne Freunde. Die Zahl der Anfragen beginnt danach bei null.
async function oeffneAls(page, wer, { freunde = true, gruppe = ['Mia', 'Tom'].includes(wer) ? 'EINS-0001' : null, wartend = [], klasse = 3, mehr = {} } = {}) {
  await verbinde(page);
  await page.clock.install({ time: w.uhr() });
  await frischerStart(page, { name: 'Henry', klasse });
  await page.evaluate(anmeldung => {
    state.settings.inputMode = 'tap'; state.changelogSeenVersion = '999.0';
    if (anmeldung) Object.assign(state.mp, anmeldung);
    saveState();
  }, wer && { enabled: true, groupCode: gruppe, nickname: wer, token: w.token[wer], kind: w.id[wer], pendingUploads: wartend, ...(freunde && { freunde: {} }), ...mehr });
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
  await page.waitForLoadState('networkidle');
  w.anfragen.length = 0;
}

const seite = page => page.locator('#screen-mp-freunde');
const titel = page => page.locator('.screen.active h1');
const druecke = (page, name) => page.locator('.screen.active').getByRole('button', { name, exact: typeof name === 'string' }).click();
const karte = (page, name) => page.locator('#screen-mp-join .zs-karte').filter({ has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) });
// Startseite → „Freunde und Gruppe“ → Karte „Freunde“
async function zuFreunde(page) {
  await page.evaluate(() => showScreen('home'));
  await page.locator('#mp-home-card').click();
  await karte(page, 'Freunde').click();
}
async function erlaube(page) {
  await seite(page).getByRole('checkbox').check();
  await druecke(page, 'Weiter');
}
// Wartende Duelle, wie die App sie ablegt. freundschaft: unter Freunden, sonst aus der Gruppe
const wartendNeu = (name, freundschaft, richtig = 3) => {
  const id = uuid();
  return DuellLogic.wartendesNeu({ id, name, freundschaft, richtig, punkte: richtig * 13, jetzt: w.uhr(),
    payload: { ...(freundschaft ? { freundschaft } : { challengedNickname: name }), seed: 5, seedDate: '2027-02-01', score: richtig * 13, correctCount: richtig,
      reihenConfig: { alleReihen: true, reihen: [], rechenart: 'mult' } } });
};
const wartendAntwort = (id, name, freundschaft, richtig = 4) => DuellLogic.wartendeAntwort({ id, name, freundschaft, richtig, punkte: richtig * 13, jetzt: w.uhr() });
// Der Dialog nimmt im ersten Moment keinen Tipp an.
async function antworte(page, name) {
  const d = page.locator('#sicherung-dialog');
  await expect(d).toBeVisible();
  await expect(d).not.toHaveClass(/frisch/);
  await d.getByRole('button', { name, exact: true }).click();
}
const pfade = () => w.anfragen.map(a => `${a.methode} ${new URL(a.url).pathname.replace('/api/', '')}`);
const gespeichert = page => page.evaluate(() => JSON.stringify(Object.entries(localStorage)));

module.exports = { neueFreundeWelt, oeffneAls, seite, titel, druecke, karte, zuFreunde, erlaube, pfade, gespeichert, mp, PHASE_B, uuid, wartendNeu, wartendAntwort, antworte };
