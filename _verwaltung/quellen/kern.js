// Reine Funktionen ohne Seite und ohne Netz, damit Jest sie prüfen kann.
const AdminKern = (() => {
  const TAG = 86400000;
  const BEREICHE = [
    ['einmaleins', 'Einmaleins'], ['plus', 'Plus'], ['minus', 'Minus'], ['quadrat', 'Quadratzahlen'],
    ['komma', 'Dezimalzahlen'], ['brueche', 'Brüche'], ['bruchrechnen', 'Bruchrechnen'], ['dezimalbrueche', 'Dezimalbrüche'],
  ];
  const zahl = x => (Number.isFinite(x) ? x : 0);

  // ── Tage ── Ein Tag ist immer 'JJJJ-MM-TT'. Gerechnet wird in Weltzeit, dort hat jeder Tag 24 Stunden.
  const ms = tag => Date.parse(`${tag}T00:00:00Z`);
  const tagAus = zeit => new Date(zeit).toISOString().slice(0, 10);
  const abstand = (tag, heute) => Math.round((ms(heute) - ms(tag)) / TAG);
  const kurz = tag => `${+tag.slice(8, 10)}.${+tag.slice(5, 7)}.`;
  const datum = tag => (tag ? kurz(tag) + tag.slice(0, 4) : 'unbekannt');
  const tage = n => (n === 1 ? '1 Tag' : `${n} Tagen`);

  function vorTagen(n) {
    if (n <= 0) return 'heute';
    return n === 1 ? 'gestern' : `vor ${tage(n)}`;
  }
  // Ohne Aktivität in den gespeicherten Daten: Wer schon lange dabei ist, hat vielleicht früher einmal gespielt.
  function zuletztText(zuletzt, heute, dabeiSeit) {
    if (zuletzt) return vorTagen(abstand(zuletzt, heute));
    return dabeiSeit && abstand(dabeiSeit, heute) > 90 ? 'schon lange nicht' : 'noch nie';
  }
  function stilleText(zuletzt, heute) {
    const n = zuletzt ? abstand(zuletzt, heute) : 0;
    return n >= 7 ? `seit ${tage(n)} still` : '';
  }
  function zeitpunkt(sekunden, heute) {
    const teil = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(sekunden * 1000)).map(t => [t.type, t.value]));
    const tag = `${teil.year}-${teil.month}-${teil.day}`, n = abstand(tag, heute);
    return n > 1 ? kurz(tag) : `${vorTagen(n)}, ${teil.hour}:${teil.minute}`;
  }
  function dauer(sekunden) {
    if (!(sekunden > 0)) return '–';
    if (sekunden < 60) return 'unter 1 Min.';
    const min = Math.round(sekunden / 60), std = Math.floor(min / 60), rest = min % 60;
    return [std && `${std} Std.`, rest && `${rest} Min.`].filter(Boolean).join(' ');
  }

  // Der Server legt Blitz-Runden unter dem Tag in Weltzeit ab, auch die Auswahl richtet sich danach.
  function wochen(jetzt) {
    const heute = ms(tagAus(jetzt));
    const montag = heute - ((new Date(heute).getUTCDay() + 6) % 7) * TAG;
    return ['Diese Woche, ab', 'Letzte Woche, ab', 'Ab', 'Ab'].map((wort, i) => {
      const tag = tagAus(montag - i * 7 * TAG);
      return [tag, `${wort} ${kurz(tag)}`];
    });
  }
  function loeschTage(jetzt) {
    return ['Heute, ', 'Gestern, ', '', '', '', '', ''].map((wort, i) => {
      const tag = tagAus(jetzt - i * TAG);
      return [tag, wort + kurz(tag)];
    });
  }

  // ── Kinder ──
  function lernstand(reiheStats) {
    return Array.from({ length: 10 }, (_, i) => {
      const s = (reiheStats && reiheStats[i + 1]) || {};
      const wort = zahl(s.consecutivePerfect) >= 6 ? 'sicher' : zahl(s.totalCorrect) > 0 ? 'übt noch' : 'noch nicht geübt';
      return { reihe: i + 1, wort };
    });
  }
  const alphabet = (a, b) => a.nickname.localeCompare(b.nickname, 'de');
  const nachName = kinder => [...kinder].sort(alphabet);
  const nachAktivitaet = kinder => [...kinder].sort((a, b) => (b.zuletzt || '').localeCompare(a.zuletzt || '') || alphabet(a, b));

  // ── Herausforderungen ──
  function ausgangText(d) {
    if (d.stand === 'abgelehnt') return '–';
    if (d.stand === 'offen') return `${d.vonRichtig}, Antwort fehlt noch`;
    const wer = { von: d.von, an: d.an }[d.ausgang];
    return `${d.vonRichtig} : ${d.anRichtig}, ${wer ? `${wer} gewinnt${d.nachPunkten ? ' nach Punkten' : ''}` : 'unentschieden'}`;
  }
  function aufgabenText(aufgaben) {
    const a = aufgaben || {};
    const bereich = BEREICHE.find(([id]) => id === a.bereich && id !== 'einmaleins');
    if (bereich) return bereich[1];
    const reihen = !a.alleReihen && Array.isArray(a.reihen) && a.reihen.length ? `Reihen: ${a.reihen.join(', ')}` : 'alle Reihen';
    const umfang = typeof a.grosses1x1 === 'boolean' && (a.grosses1x1 ? 'großes 1×1' : 'kleines 1×1');
    return [{ div: 'Geteilt', gemischt: 'Mal und geteilt' }[a.rechenart] || 'Einmaleins', reihen, umfang].filter(Boolean).join(', ');
  }

  // ── Sätze ──
  const anzahl = (n, einzahl, mehrzahl) => `${n} ${n === 1 ? einzahl : mehrzahl}`;
  const aktivSatz = (aktiv, alle) => `${aktiv} von ${alle} ${alle === 1 ? 'Kind' : 'Kindern'} ${aktiv === 1 || alle === 1 ? 'war' : 'waren'} in den letzten 7 Tagen aktiv`;
  const wartenSatz = n => (n ? `${anzahl(n, 'Herausforderung wartet', 'Herausforderungen warten')} auf eine Antwort` : 'Keine Herausforderung wartet auf eine Antwort');

  // ── Zustimmung der Eltern ── loeschtag kommt vom Server und fehlt, solange die Gruppe noch nicht pausiert.
  const aufzaehlung = namen => (namen.length > 1 ? `${namen.slice(0, -1).join(', ')} und ${namen[namen.length - 1]}` : namen[0]);
  function fehlendeZustimmung(namen, loeschtag) {
    const eins = namen.length === 1, wer = aufzaehlung(namen);
    return {
      titel: `Bei ${anzahl(namen.length, 'Kind', 'Kindern')} fehlt ${loeschtag ? '' : 'noch '}die Zustimmung der Eltern`,
      text: loeschtag ? `${wer}: Die Gruppe macht für ${eins ? 'dieses Kind' : 'sie'} Pause, bis die Eltern zustimmen.` : `${wer} ${eins ? 'kann' : 'können'} vorerst weiter mitmachen.`,
      loeschen: loeschtag ? `Ohne Zustimmung werden ${eins ? 'seine' : 'ihre'} Daten in der Gruppe am ${datum(loeschtag)} gelöscht.` : null,
    };
  }
  const anstehendesLoeschen = (n, gruppen, loeschtag) =>
    `Bei ${anzahl(n, 'Kind', 'Kindern')} fehlt die Zustimmung der Eltern. ${n === 1 ? 'Seine' : 'Ihre'} Daten in ${gruppen === 1 ? 'der Gruppe' : 'den Gruppen'} werden am ${datum(loeschtag)} gelöscht:`;
  const ohneGruppeOhneZustimmung = (n, loeschtag) =>
    `Bei ${anzahl(n, 'Kind', 'Kindern')} ohne Gruppe fehlt die Zustimmung. ${n === 1 ? 'Seine' : 'Ihre'} Daten werden am ${datum(loeschtag)} gelöscht. Das sollte nicht vorkommen, bitte prüfen lassen.`;
  const baldGeloescht = (loeschtag, heute) => abstand(heute, loeschtag) <= 30;
  const elternText = (gruppe, loeschtag) => [
    `Hallo, dein Kind ist in unserer Rechenheld-Gruppe „${gruppe}“. Dafür brauchen wir einmal deine Zustimmung, denn für Rangliste und Duelle speichert ein Server Spitzname, Ergebnisse, Lernstand und Spielzeiten.`,
    'So geht es: Öffne Rechenheld mit Internet auf dem Gerät deines Kindes, tippe auf „Freunde und Gruppe“, lies die Seite „Für Eltern“ und setz das Häkchen. Dort steht auch, was gespeichert wird und wie du es löschst.',
    [loeschtag && 'Bis dahin macht die Gruppe für dein Kind Pause. Üben und Spielen gehen weiter.', 'Möchtest du nicht zustimmen, kannst du die Daten dort gleich löschen.',
      loeschtag && `Sonst löschen wir sie am ${datum(loeschtag)}.`, 'Der Spielstand auf dem Gerät bleibt.'].filter(Boolean).join(' '),
  ].join('\n\n');

  // Wie sperrHinweis in logic.js. Die Verwaltung lädt logic.js nicht, sonst änderte sich ihr Prüfwert mit fast jeder Änderung an der App.
  function sperrHinweis(retryAfter, was = 'die falsche PIN') {
    const m = Math.ceil(Number(retryAfter) / 60);
    return `Zu oft ${was}. Versuch es ${m > 0 ? `in ${m} ${m === 1 ? 'Minute' : 'Minuten'}` : 'später'} noch einmal.`;
  }

  return { fehlendeZustimmung, anstehendesLoeschen, ohneGruppeOhneZustimmung, baldGeloescht, elternText, anzahl, aktivSatz, wartenSatz, sperrHinweis, BEREICHE, kurz, datum, tage, zuletztText, stilleText, zeitpunkt, dauer, wochen, loeschTage, lernstand, nachName, nachAktivitaet, ausgangText, aufgabenText };
})();
if (typeof module !== 'undefined') module.exports = AdminKern;
