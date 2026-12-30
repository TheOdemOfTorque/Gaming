// Übersicht aller Gruppen für den Betreiber.
(() => {
  const K = AdminKern, V = Verwaltung;
  const { h, knopf } = V;
  const GRUPPENSEITE = 'https://rechenheld-gruppe.marco-moebus.workers.dev/';
  let Q;

  function zeichne() {
    const da = Q.daten('gruppen'), g = da?.gruppen || [], summe = f => g.reduce((n, x) => n + (x[f] || 0), 0);
    const kachel = (n, ...text) => h('div', null, h('b', null, n), text);
    const mitEltern = g.some(x => typeof x.ohneZustimmung === 'number'); // Ein älterer Server sagt dazu nichts.
    document.title = 'Alle Gruppen · Rechenheld Verwaltung';
    V.mal(V.kopf(
      h('div', { class: 'zeile' }, h('div', null, h('p', { class: 'leise' }, 'Rechenheld · Verwaltung'), V.ueberschrift('Alle Gruppen')),
        h('div', { class: 'knoepfe' }, knopf('Neue Gruppe', neueGruppe, { art: 'haupt', f: 'neu' }), V.abmeldeKnopf())),
      da ? h('div', { class: 'kacheln' }, kachel(g.length, g.length === 1 ? 'Gruppe' : 'Gruppen'), kachel(summe('kinder'), summe('kinder') === 1 ? 'Kind in Gruppen' : 'Kinder in Gruppen'),
        kachel(summe('aktiv7d'), 'davon aktiv in den letzten 7 Tagen'), kachel(summe('offeneDuelle'), `offene Heraus\u00adforderung${summe('offeneDuelle') === 1 ? '' : 'en'}`)) : h('div', { class: 'unten' }),
    ), V.haupt(Q.luecke('gruppen') || [!g.length ? h('p', { class: 'feldblau' }, 'Es gibt noch keine Gruppe.') : h('section', { class: 'stapel' },
      h('h2', null, 'Gruppen nach letzter Aktivität'),
      V.tabelle([{ t: 'Gruppe' }, { t: 'Aktiv, letzte 7 Tage' }, { t: 'Zuletzt aktiv' }, { t: 'Runden, letzte 7 Tage' }, ...(mitEltern ? [{ t: 'Zustimmung der Eltern' }] : []), { t: '', aktion: true }], g.map(x => [
        { kopf: [x.name, h('small', null, x.code)] },
        h('span', { class: 'aktiv' }, `${x.aktiv7d} von ${x.kinder}`, x.aktiv7d > 0 && woche(x.aktivJeTag)),
        zweizeilig(K.zuletztText(x.zuletzt, da.heute), K.stilleText(x.zuletzt, da.heute)),
        zweizeilig(x.runden7d ? K.anzahl(x.runden7d, 'Blitz-Runde', 'Blitz-Runden') : 'keine Runden', x.duelle7d + x.offeneDuelle > 0 && `Duelle: ${x.duelle7d} gespielt, ${x.offeneDuelle} offen`),
        ...(mitEltern ? [x.ohneZustimmung > 0 ? h('span', { class: 'schild o' }, `fehlt bei ${x.ohneZustimmung}`) : x.kinder > 0 && 'vollständig'] : []),
        V.verweis('Öffnen', `/gruppe?gruppe=${encodeURIComponent(x.code)}`, { 'aria-label': `${x.name} öffnen`, 'data-f': `gruppe-${x.code}` }),
      ]), true)), unten(da, g.filter(x => x.ohneZustimmung > 0), summe('ohneZustimmung'))]));
  }
  const ohneGruppeOhneZustimmung = (n, loeschtag) =>
    `Bei ${K.anzahl(n, 'Kind', 'Kindern')} ohne Gruppe fehlt die Zustimmung. ${n === 1 ? 'Seine' : 'Ihre'} Daten werden am ${K.datum(loeschtag)} gelöscht. Das sollte nicht vorkommen, bitte prüfen lassen.`;
  // Anstehendes Löschen und Freunde, nebeneinander, wenn es beides gibt
  function unten({ loeschtag, heute, freunde }, gruppen, n) {
    const frei = freunde?.ohneZustimmung || 0, satz = text => V.loeschSatz(text, loeschtag, heute);
    const loeschen = loeschtag && n + frei > 0 && h('section', { class: 'feldblau stapel' }, h('h2', null, 'Anstehendes Löschen'),
      n > 0 && [satz(K.anstehendesLoeschen(n, gruppen.length, loeschtag)), h('ul', { class: 'liste' }, gruppen.map(x => h('li', null, `${x.name}: ${x.ohneZustimmung}`)))],
      frei > 0 && satz(ohneGruppeOhneZustimmung(frei, loeschtag)));
    const summen = freunde && h('section', { class: 'feldblau stapel' }, h('h2', null, 'Freunde ohne Gruppe'), // Ein älterer Server kennt sie nicht.
      h('table', null, h('tbody', null, [['Kinder ohne Gruppe', freunde.kinder], ['Freundschaften', freunde.freundschaften], ['Duelle unter Freunden, letzte 7 Tage', freunde.duelle7d]]
        .map(([was, zahl]) => h('tr', null, h('th', { scope: 'row' }, was), h('td', { class: 'r ganz' }, zahl))))),
      h('p', { class: 'leise' }, 'Nur Summen. Namen und einzelne Kinder zeigt diese Seite nicht.'));
    return loeschen && summen ? h('div', { class: 'zwei' }, loeschen, summen) : [loeschen, summen];
  }
  const zweizeilig = (oben, unten) => h('span', null, oben, unten && [h('br'), h('span', { class: 'leise' }, unten)]);
  function woche(zahlen) {
    const hoechste = Math.max(...zahlen);
    return h('span', { class: 'woche', role: 'img', 'aria-label': `Aktive Kinder je Tag, heute zuletzt: ${zahlen.join(', ')}` }, zahlen.map(n => {
      const i = h('i', { class: n ? null : 'leer' });
      i.style.height = n ? `${Math.max(12, n / hoechste * 100)}%` : '3px';
      return i;
    }));
  }

  function neueGruppe() {
    V.dialog('Neue Gruppe', V.formular({}, [
      V.feld('Name der Gruppe', { name: 'name', placeholder: 'z.B. Klasse 4a' }), V.feld('Anfang des Codes, freiwillig', { name: 'anfang', placeholder: 'z.B. IGEL', maxlength: 10 }),
      V.pinFeld('Admin-PIN für die Betreuung, 4 Ziffern', 'pin'),
      h('p', { class: 'leise' }, 'Den Rest des Codes würfelt der Server, damit ihn niemand errät.'),
    ], h('div', { class: 'knoepfe' }, h('button', { class: 'k haupt' }, 'Gruppe anlegen'), V.abbrechen()), async (werte, sage) => {
      const name = werte.name.trim(), { pin } = werte;
      if (!name || !/^\d{4}$/.test(pin)) return sage('Bitte einen Namen und eine PIN mit 4 Ziffern eingeben.');
      const adminPinHash = await V.sha256(pin);
      // Auch nach einem Fehler neu laden: Vielleicht ging nur die Antwort verloren.
      let code;
      try { ({ code } = await V.hole('POST', '/api/groups', { name, anfang: werte.anfang.trim(), adminPinHash })); } catch (e) {
        Q.lade('gruppen');
        if (V.ohneAntwort(e)) return sage('Es kam keine Antwort. Vielleicht gibt es die Gruppe schon. Sieh in der Liste nach, bevor du sie noch einmal anlegst.');
        throw e;
      }
      Q.lade('gruppen');
      const text = `Deine Rechenheld-Gruppe „${name}“ ist angelegt.\n\nFür die Kinder: Code ${code}. In Rechenheld auf „Freunde und Gruppe“ tippen und den Code eingeben. Die Eltern stimmen einmal in der App zu.\n\n`
        + `Nur für dich: Auf ${GRUPPENSEITE} siehst du, wie die Gruppe übt. Melde dich dort mit dem Code und deiner Admin-PIN ${pin} an. Heb die PIN gut auf und gib sie nicht an die Kinder weiter.`;
      V.dialog('Die Gruppe ist angelegt', h('p', null, 'Gib diesen Text an die Person weiter, die die Gruppe betreut. Die PIN wird später nicht mehr angezeigt.'), h('div', { class: 'zitat' }, text),
        h('div', { class: 'knoepfe' }, knopf('Text kopieren', () => V.kopiere(text, 'Der Text'), { art: 'haupt' }), V.abbrechen('Fertig')));
    }));
  }

  V.start({
    anmelden: () => ({
      titel: 'Alle Gruppen verwalten', knopfText: 'Alle Gruppen öffnen', pfad: '/api/super/anmelden', falsch: 'Das Passwort stimmt nicht.', was: 'das falsche Passwort',
      felder: V.feld('Master-Passwort', { name: 'passwort', type: 'password' }), hinweis: 'Nur für den Betreiber der App.',
      pruefe: ({ passwort }) => (passwort ? null : 'Bitte das Master-Passwort eingeben.'),
      anfrage: async ({ passwort }) => ({ masterPinHash: await V.sha256(passwort) }),
    }),
    merke: ({ anmeldung }) => ({ art: 'master', anmeldung }),
    passt: a => a.art === 'master',
    zeige: () => { Q = V.quellen({ gruppen: () => '/api/super/gruppen' }, zeichne); Q.lade('gruppen'); },
  });
})();
