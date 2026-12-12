---
typ: plan
status: entwurf
projekt: gaming
erstellt: 2026-12-11
aktualisiert: 2026-12-11
tags: [bereich/kinder, mathe-spiele, gymnasium]
---

# Klasse 5 und 6 Plan

Umsetzungsplan für die vier neuen Bereiche Quadratzahlen, Dezimalzahlen, Brüche und Dezimalbrüche im Rechenheld.

Gehört zu: [[Klasse 5 und 6 Quadratzahlen, Dezimalzahlen und Brüche Design]] · [[Klasse 5 und 6 Teststrategie]] · [[gaming]]

> **Ausführung:** Claude setzt jede Aufgabe selbst testgetrieben um (superpowers:executing-plans, superpowers:test-driven-development). Nach jeder Aufgabe prüft ein unabhängiger Review-Agent den Commit (superpowers:requesting-code-review), Befunde werden vor der nächsten Aufgabe behoben. Branch `claude/nice-davinci-vmmpdf` im Repo Gaming, am Ende PR auf `main`.

**Ziel:** Vier neue Übungsbereiche mit Training, Blitz und Marathon für „Klasse 5+“.

**Architektur:** Das Plus/Minus-Gerüst im Trainer wird über eine Tabelle `PAKET_BEREICHE` (Bereich → Name, Zeichen, Logik-Modul) verallgemeinert. Die Aufgabenlogik der neuen Bereiche liegt rein und testbar in `unterstufe-logic.js` mit derselben Schnittstelle wie `PlusMinusLogic`.

**Technik:** Vanilla JavaScript, Jest 30, Playwright 1.59 (Chromium, Firefox, WebKit).

## Globale Vorgaben

- Alle Texte Deutsch, kindgerecht; Malzeichen „·“, Geteiltzeichen „:“ in den neuen Bereichen.
- Nur Baseline-„widely available“-Webtechnik.
- Antworten: genau eine Zahl, nie negativ, höchstens drei Nachkommastellen; Anzeige mit Komma.
- Kein HTML im Spielstand oder in der Marathon-Sicherung; Bruch-HTML entsteht beim Anzeigen.
- Cache: `1x1-trainer/sw.js` einmal für das Release hochzählen, `APP_VERSION` mitziehen, Neuigkeiten im Changelog.

## Review-Fokus

1. Kommazahl-Ungenauigkeit (0,1 + 0,2): Lösung, Ablenker und Vergleich müssen exakt sein → Tests in Aufgabe 2 rechnen über ganze Tausendstel nach.
2. Ablenker, die nach dem Formatieren gleich aussehen (0,3 und 0,30) → Test in Aufgabe 2 vergleicht formatierte Texte.
3. Alter Marathon-Spielstand und Marathon mit Kommazahl-Aufgabe nach dem Neuladen → Tests in Aufgaben 1 und 2.
4. Eingabe auf dem iPhone ohne Komma-Taste → E2E (End-to-End) prüft `inputmode="decimal"` und Eingabe mit Komma (Aufgabe 2).
5. Grundschulkind sieht neue Kacheln → E2E Klasse 2 und 4 ohne Schalter (Aufgabe 1).

---

### Aufgabe 1: Gerüst und Quadratzahlen

**Dateien:** neu `1x1-trainer/unterstufe-logic.js`, `tests/unit/unterstufe-logic.test.js`, `tests/e2e/unterstufe.spec.js`; ändern `profil-logic.js` (`inhalteFuer`, `schalterFuer`), `logic.js` (STATE_VERSION 18, `defaultPM`, Migration, `MARATHON_BEREICHE`, `marathonSchluessel`, `marathonWiederherstellen`), `plusminus-logic.js` (`auswahlBeimOeffnen` sortiert nach `inh.sichtbar`), `index.html` (Skript, Kacheln, Farben, `PAKET_BEREICHE`), `sw.js` (ASSETS).

**Schnittstellen (erzeugt):**
- `UnterstufeLogic.BEREICHE = ['quadrat','komma','brueche','dezimalbrueche']`
- `UnterstufeLogic.PAKETE_JE_BEREICH[bereich]: string[]`, `PAKET_INFO[p] = { titel, beispiel: { [bereich]: string } }`
- `erzeugeAufgabe(bereich, paket, rng) → { bereich, paket, a, b, ans, key, display, luecke }`
- `ablenker(q, rng) → number[3]`, `erzeugeSequenz(bereich, pakete, stats, anzahl, rng) → q[]`
- `inhalteFuer(...)[bereich] = { voreingestellt, sichtbar }` für die vier Bereiche
- Index: `PAKET_BEREICHE[bereich] = { name, zeichen, logik }`, `istPM()` = Bereich steht in der Tabelle

Schritte:
- [ ] Rote Tests: Q1 bis Q4 (500 Aufgaben je Paket: Bereich, `ans === n*n` bzw. Q3 `ans² === Ziel`), Ablenker enthalten 2n wo möglich, vier verschiedene Werte, Sequenz ohne direkte Wiederholung, Rückbau aus Schlüssel `q:7`.
- [ ] Rote Tests `inhalteFuer`: Klasse 2 → `quadrat.sichtbar` leer; Klasse 4 mit `zusatz: ['unterstufe']` und Klasse 5 → voreingestellt `['Q1','Q2']`, sichtbar `['Q1'..'Q4']`; ohne Klasse sichtbar; `schalterFuer(3)` und `(4)` enthalten `unterstufe`.
- [ ] Rote Tests Migration v17 → v18 und `marathonSchluessel('quadrat') === 'henry_marathon_quadrat'`.
- [ ] Umsetzen, Unit-Tests grün.
- [ ] Rote E2E: Kacheln sichtbar je Klasse; Training Quadratzahlen bis zum Ergebnis mit Antippen; Klasse 4 Schalter; Erklär-Dialog beim ersten Öffnen (überspringen, Beispiel lösen, „?“ öffnet ihn wieder, danach nicht mehr automatisch).
- [ ] Schnittstelle Erklärung: `UnterstufeLogic.ERKLAERUNG[bereich] = { satz, beispiel: { display, ans, choices, weg } }`, Index `zeigeErklaerung(bereich)`, `state.pm[bereich].erklaert`.
- [ ] Index umsetzen, E2E grün in drei Engines, gesamte Suite grün.
- [ ] Commit `feat(1x1-trainer): Quadratzahlen für Klasse 5 und 6`, Review-Agent, Befunde beheben.

### Aufgabe 2: Dezimalzahlen und Kommazahlen

**Dateien:** `unterstufe-logic.js` (D1 bis D5, `formatZahl`, `parseZahl`), `logic.js` (`sollAutoAbsenden`, `loesungsText`, Marathon-Prüfung `ans` endlich statt ganzzahlig), `index.html` (Eingabefeld Text + `inputmode="decimal"` in `komma` und `dezimalbrueche`, Antwortknöpfe mit `formatZahl`, Vergleich mit Toleranz).

**Schnittstellen:** `formatZahl(x) → '0,75'` (höchstens drei Nachkommastellen, ohne Nullen am Ende), `parseZahl('0,75') → 0.75 | NaN`, `zahlGleich(a, b) → boolean` (|a−b| < 1e-9).

Schritte:
- [ ] Rote Tests: D1 bis D5 nachgerechnet über Tausendstel, nie negativ, höchstens drei Stellen; formatierte Ablenker eindeutig; D3 enthält den Fehler „Komma trennt“ wo er sich vom Ergebnis unterscheidet.
- [ ] Umgesetzt als eigene Funktion `UnterstufeLogic.sollAutoAbsendenKomma` (die ganzzahlige `sollAutoAbsenden` bleibt unverändert, Review Feature 2). Rote Tests `sollAutoAbsenden('0,7', 0.75) === false`, `('0,75', 0.75) === true`, `('0,', 0.5) === false`, `('0.8', 0.8) === true`, bestehende Fälle unverändert; `loesungsText` mit Komma.
- [ ] Rote E2E: Dezimalzahlen-Training mit Eintippen „0,8“ bzw. Lösung über `formatZahl`, Feld hat `inputmode="decimal"`.
- [ ] Umsetzen, alles grün, Commit, Review.

### Aufgabe 3: Brüche

**Dateien:** `unterstufe-logic.js` (B1 bis B4, `bruchHtml`, `vorlesText`), `index.html` (Aufgabenkarte, Lösung und Paket-Beispiele über `bruchHtml`, CSS `.bruch`, Vorlesen über `vorlesText`).

**Schnittstellen:** `bruchHtml(text) → string` (maskiert, `a/b` → `<span class="bruch"><span class="z">a</span><span class="n">b</span></span>`, `□` bleibt), `vorlesText(display) → string`.

Schritte:
- [ ] Rote Tests: B1 bis B4 (Wertgleichheit der Brüche, Grundbruch gekürzt, Nenner ≤ 100, B4 = ggT), Ablenker; `bruchHtml` maskiert `<&`; `vorlesText('2/3 = □/12')` enthält „Drittel“ und „Zwölftel“.
- [ ] Rote E2E: Bruch-Training, Aufgabenkarte enthält `.bruch .z` und `.bruch .n`.
- [ ] Umsetzen, grün, Commit, Review.

### Aufgabe 4: Dezimalbrüche und Release

**Dateien:** `unterstufe-logic.js` (U1 bis U4), `index.html` (Changelog, `APP_VERSION`), `sw.js` (Cache-Version).

Schritte:
- [ ] Rote Tests: U1 bis U4 nachgerechnet; U2 nur aus der Liste der wichtigen Brüche; Ablenker „1/4 = 0,4“.
- [ ] Rote E2E: Dezimalbrüche-Training mit Antippen; Marathon Dezimalzahlen pausieren und nach dem Neuladen fortsetzen.
- [ ] Umsetzen; Release-Konsistenz-Test grün; ganze Suite in drei Engines.
- [ ] Commit, Review des ganzen Branches, Befunde beheben, Push, PR auf `main`.
