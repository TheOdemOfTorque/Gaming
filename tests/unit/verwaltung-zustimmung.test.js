// Admin-Seite, Teil 2: Zustimmung der Eltern und Löschdatum (AZ1 bis AZ6, AZ9). Spec: Admin-Seite Design, Abschnitt 3.6.
// Echter Server-Code, Datenbank im Speicher.
const { neueVerwaltung, PIN2, mit } = require('./helfer/verwaltung');
const K = require('../../_verwaltung/quellen/kern.js');

let v;
beforeEach(async () => { v = await neueVerwaltung(); v.db.exec('UPDATE players SET zustimmung_at = NULL, zustimmung_fassung = NULL'); });
afterEach(() => jest.restoreAllMocks());

const START = '2026-12-01T00:00:00+01:00';
const uhr = iso => { v.uhr.ms = Date.parse(iso); };
const phase = (ab, gesehen = ab) => {
  v.env.PHASE_B_AB = ab;
  v.db.exec("DELETE FROM einstellungen WHERE name = 'phase_b_gesehen'");
  if (gesehen) v.db.prepare("INSERT INTO einstellungen VALUES ('phase_b_gesehen', ?)").run(String(Date.parse(gesehen)));
};
const zugestimmt = (name, fassung = 'eltern-1') => v.db.prepare('UPDATE players SET zustimmung_at = 1, zustimmung_fassung = ? WHERE nickname = ?').run(fassung, name);
const master = async () => mit((await v.alsMaster()).body.anmeldung);
const admin = async () => mit((await v.alsAdmin()).body.anmeldung);
const hole = async (pfad, wer) => { const r = await v.anfrage('GET', pfad, null, await (wer || master)()); expect(r.status).toBe(200); return r.body; };
const kinder = wer => hole('/api/admin/players/EINS-0001', wer);
const uebersicht = () => hole('/api/super/gruppen');
const jeKind = body => Object.fromEntries(body.players.map(p => [p.nickname, p.zugestimmt]));

describe('AZ1: Die Gruppe nennt je Kind die Zustimmung', () => {
  test.each([['Betreuende', () => admin], ['Betreiber', () => master]])('%s, auch mit alter Textfassung', async (_, wer) => {
    phase(START);
    expect(jeKind(await kinder(wer()))).toEqual({ Tom: false, Mia: false });
    zugestimmt('Tom', 'eine-alte-fassung');
    expect(jeKind(await kinder(wer()))).toEqual({ Tom: true, Mia: false });
  });
});

describe('AZ2: Löschdatum', () => {
  test.each([
    ['kurz vor Mitternacht', '2027-01-05T23:59:59+01:00', '2028-01-05'],
    ['Mitternacht', '2027-01-06T00:00:00+01:00', '2028-01-06'],
    ['Mitternacht im Sommer', '2027-07-01T00:00:00+02:00', '2028-07-01'],
    ['29. Februar', '2028-02-29T12:00:00+01:00', '2029-02-28'],
  ])('Beginn %s: Verwaltung, App und täglicher Lauf nennen denselben Tag', async (_, ab, tag) => {
    phase(ab);
    uhr(ab); v.uhr.ms += 3600000;
    const app = await v.anfrage('GET', '/api/challenges/pending', null, { 'X-Player-Token': v.kind.Tom.token });
    expect([app.status, app.body.loeschtag]).toEqual([503, tag]);
    expect((await kinder()).loeschtag).toBe(tag);
    expect((await uebersicht()).loeschtag).toBe(tag);
    const vortag = new Date(Date.parse(tag) - 86400000).toISOString().slice(0, 10);
    for (const [wann, bleiben] of [[`${vortag}T21:30:00Z`, 3], [`${tag}T02:30:00Z`, 0]]) {
      uhr(wann);
      await v.worker.scheduled({ cron: '43 2 * * *' }, v.env);
      expect(v.db.prepare('SELECT COUNT(*) n FROM players').get().n).toBe(bleiben);
    }
  });
});

test.each([['am selben Tag um 12 Uhr', '2027-02-15T12:00:00+01:00'], ['schon lange vorbei', '2020-01-01T00:00:00Z']])('AZ2: Vor dem ersten täglichen Lauf genannt, Beginn %s: Der Tag bleibt danach derselbe', async (_, ab) => {
  phase(ab, null);
  uhr('2027-02-15T18:00:00+01:00');
  const genannt = [(await kinder()).loeschtag, (await uebersicht()).loeschtag];
  expect(genannt).toEqual(['2028-02-15', '2028-02-15']);
  uhr('2027-02-16T02:43:00Z');
  await v.worker.scheduled({ cron: '43 2 * * *' }, v.env);
  expect((await kinder()).loeschtag).toBe('2028-02-15');
});

describe('AZ3: Ab 30 Tagen vorher auffällig', () => {
  test.each([['2027-10-31', false], ['2027-11-01', true], ['2027-11-30', true], ['2027-12-01', true]])('am %s, um 00:30 und 23:30 Uhr deutscher Zeit: %s', async (heute, bald) => {
    phase(START);
    for (const zeit of ['00:30', '23:30']) {
      uhr(`${heute}T${zeit}:00+01:00`);
      const da = await kinder();
      expect([da.heute, da.loeschtag, K.baldGeloescht(da.loeschtag, da.heute)]).toEqual([heute, '2027-12-01', bald]);
    }
  });
});

test.each(['', '2027-06-01T00:00:00+02:00', 'morgen', '2026-02-30T00:00:00Z'])('AZ4: PHASE_B_AB „%s“: Der Server nennt weder Pause noch Löschdatum', async ab => {
  phase(ab, START);
  for (const body of [await kinder(), await uebersicht()]) expect(JSON.stringify(body)).not.toMatch(/loesch|pause|2027-/i);
  expect(jeKind(await kinder())).toEqual({ Tom: false, Mia: false });
  expect((await uebersicht()).gruppen.map(g => g.ohneZustimmung).sort()).toEqual([0, 1, 2]);
});

test.each([['vor', ''], ['nach', START]])('AZ6: Übersicht %s Beginn der Pause: je Gruppe nur die Zahl', async (_, ab) => {
  phase(ab);
  const zahlen = async () => Object.fromEntries((await uebersicht()).gruppen.map(g => [g.code, g.ohneZustimmung]));
  expect(await zahlen()).toEqual({ 'EINS-0001': 2, 'ZWEI-0002': 1, 'DREI-0003': 0 });
  zugestimmt('Tom'); zugestimmt('Eva');
  expect(await zahlen()).toEqual({ 'EINS-0001': 1, 'ZWEI-0002': 0, 'DREI-0003': 0 });
  const text = JSON.stringify(await uebersicht());
  for (const [name, k] of Object.entries(v.kind)) { expect(text).not.toContain(name); expect(text).not.toContain(k.id); }
});

test('AZ9: andere Betreuende bekommen 403, ein Kind 401, beide keine Namen', async () => {
  phase(START);
  const fremd = mit((await v.alsAdmin('ZWEI-0002', PIN2)).body.anmeldung);
  for (const [kopf, status] of [[fremd, 403], [{ 'X-Player-Token': v.kind.Tom.token }, 401]]) for (const pfad of ['/api/admin/players/EINS-0001', '/api/super/gruppen']) {
    const r = await v.anfrage('GET', pfad, null, kopf);
    expect([pfad, r.status]).toEqual([pfad, status]);
    expect(JSON.stringify(r.body)).not.toMatch(/Tom|Mia|zugestimmt|ohneZustimmung/);
  }
});

describe('Sätze', () => {
  const JO = 'Käpt’n Jo', TOM = 'Tiger Tom';
  test('während der Pause', () => {
    expect(K.fehlendeZustimmung([JO, TOM], '2028-02-15')).toEqual({
      titel: 'Bei 2 Kindern fehlt die Zustimmung der Eltern',
      text: 'Käpt’n Jo und Tiger Tom: Die Gruppe macht für sie Pause, bis die Eltern zustimmen.',
      loeschen: 'Ohne Zustimmung werden ihre Daten in der Gruppe am 15.2.2028 gelöscht.' });
    expect(K.fehlendeZustimmung([TOM], '2028-02-15')).toEqual({
      titel: 'Bei 1 Kind fehlt die Zustimmung der Eltern',
      text: 'Tiger Tom: Die Gruppe macht für dieses Kind Pause, bis die Eltern zustimmen.',
      loeschen: 'Ohne Zustimmung werden seine Daten in der Gruppe am 15.2.2028 gelöscht.' });
  });
  test('vor der Pause', () => {
    expect(K.fehlendeZustimmung([JO, TOM])).toEqual({ titel: 'Bei 2 Kindern fehlt noch die Zustimmung der Eltern', text: 'Käpt’n Jo und Tiger Tom können vorerst weiter mitmachen.', loeschen: null });
    expect(K.fehlendeZustimmung([TOM])).toEqual({ titel: 'Bei 1 Kind fehlt noch die Zustimmung der Eltern', text: 'Tiger Tom kann vorerst weiter mitmachen.', loeschen: null });
  });
  test('drei Namen', () => expect(K.fehlendeZustimmung(['A', 'B', 'C']).text).toBe('A, B und C können vorerst weiter mitmachen.'));
  test('Text für die Eltern, wörtlich', () => {
    const anfang = 'Hallo, dein Kind ist in unserer Rechenheld-Gruppe „Klasse 3b“. Dafür brauchen wir einmal deine Zustimmung, denn für Rangliste und Duelle speichert ein Server Spitzname, Ergebnisse, Lernstand und Spielzeiten.\n\n'
      + 'So geht es: Öffne Rechenheld mit Internet auf dem Gerät deines Kindes, tippe auf „Freunde und Gruppe“, lies die Seite „Für Eltern“ und setz das Häkchen. Dort steht auch, was gespeichert wird und wie du es löschst.\n\n';
    expect(K.elternText('Klasse 3b', '2028-02-15')).toBe(anfang
      + 'Bis dahin macht die Gruppe für dein Kind Pause. Üben und Spielen gehen weiter. Möchtest du nicht zustimmen, kannst du die Daten dort gleich löschen. Sonst löschen wir sie am 15.2.2028. Der Spielstand auf dem Gerät bleibt.');
    expect(K.elternText('Klasse 3b')).toBe(anfang + 'Möchtest du nicht zustimmen, kannst du die Daten dort gleich löschen. Der Spielstand auf dem Gerät bleibt.');
  });
  test('Übersicht: Einzahl und Mehrzahl', () => {
    expect(K.anstehendesLoeschen(2, 1, '2028-02-15')).toBe('Bei 2 Kindern fehlt die Zustimmung der Eltern. Ihre Daten in der Gruppe werden am 15.2.2028 gelöscht:');
    expect(K.anstehendesLoeschen(3, 2, '2028-02-15')).toBe('Bei 3 Kindern fehlt die Zustimmung der Eltern. Ihre Daten in den Gruppen werden am 15.2.2028 gelöscht:');
    expect(K.anstehendesLoeschen(1, 1, '2028-02-15')).toBe('Bei 1 Kind fehlt die Zustimmung der Eltern. Seine Daten in der Gruppe werden am 15.2.2028 gelöscht:');
  });
});
