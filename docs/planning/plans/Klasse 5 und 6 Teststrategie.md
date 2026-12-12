---
typ: notiz
projekt: gaming
erstellt: 2026-12-11
aktualisiert: 2026-12-11
tags: [bereich/kinder, mathe-spiele, tests, gymnasium]
---

# Klasse 5 und 6 Teststrategie

Teststrategie für die vier neuen Bereiche Quadratzahlen, Dezimalzahlen, Brüche und Dezimalbrüche, entstanden mit dem Skill `engineering:testing-strategy`. Entwickelt wird testgetrieben: erst ein roter Test, dann der Code.

Gehört zu: [[Klasse 5 und 6 Quadratzahlen, Dezimalzahlen und Brüche Design]] · [[Klasse 5 und 6 Plan]] · [[Klassenstufen Teststrategie]] · [[gaming]]

## Pyramide

| Ebene | Werkzeug | Anteil | Wofür |
|---|---|---|---|
| Unit | Jest, `tests/unit/` | groß | Generatoren je Paket, Ablenker, Zahlenformat und Eingabe, Bruchdarstellung, Vorlesetext, Inhalte je Klasse, Migration, Marathon-Sicherung |
| Integration | Jest mit `logic.js` + `profil-logic.js` + `unterstufe-logic.js` | klein | Migration v17 → v18 mit altem Spielstand, Marathon-Sicherung einer Kommazahl-Aufgabe hin und zurück |
| E2E (End-to-End, Abläufe im echten Browser) | Playwright in Chromium, Firefox, WebKit | mittel | Kacheln je Klasse, Trainingsrunde je Bereich, Kommazahl eintippen, Bruch gestapelt, Marathon fortsetzen |

## Kritisch (Fehler hier fallen Kindern sofort auf)

1. **Richtige Lösung.** Für jedes Paket 500 Zufallsaufgaben mit festem Zufallsgenerator: Lösung neu nachgerechnet (bei Kommazahlen über ganze Zahlen in Tausendsteln), nie negativ, höchstens drei Nachkommastellen, Zahlen im angegebenen Bereich, Brüche gekürzt wo verlangt.
2. **Vier verschiedene Antworten.** Ablenker unterscheiden sich von der Lösung und voneinander, auch nach dem Formatieren mit Komma (0,3 und 0,30 wären für das Kind gleich).
3. **Eingabe von Kommazahlen.** `parseZahl` nimmt „0,75“, „0.75“, „ 0,75 “; lehnt „0,“, „,5“ als unvollständig fürs Auto-Absenden ab; Vergleich mit Toleranz. `sollAutoAbsenden` für ganze Zahlen unverändert (vorhandene Tests bleiben grün).
4. **Sichtbarkeit.** Klasse 1 bis 4 ohne Schalter: keine neuen Kacheln; Klasse 3/4 mit Schalter `unterstufe`: sichtbar; 5+ und ohne Klasse: sichtbar.
5. **Spielstand.** Migration v17 → v18 ergänzt die vier Bereiche, lässt `plus`/`minus` unverändert, ist wiederholbar.

## Unit-Tests je Datei

- `tests/unit/unterstufe-logic.test.js`: Pakete, Generatoren, Ablenker, Sequenz (Gewichtung, keine direkte Wiederholung, Rückbau aus Schlüssel nur bei passendem Paket), `formatZahl`, `parseZahl`, `bruchHtml` (Maskierung von `<`, `&`), `vorlesText`.
- `tests/unit/profil-logic.test.js`: neue Fälle für `inhalteFuer` und `schalterFuer`.
- `tests/unit/auto-absenden.test.js`, `tests/unit/marathon-*.test.js`, `tests/unit/state-migrations.test.js`: Kommazahlen, neue Bereiche, v18.
- `tests/unit/release-konsistenz.test.js` und `sw-precache.test.js` bleiben grün: neue Datei im Service Worker.

## E2E

- `tests/e2e/unterstufe.spec.js`: je Bereich eine Trainingsrunde mit Antippen bis zum Ergebnis; Kacheln je Klasse; Schalter in Klasse 4; Eintippen „0,8“ mit Auto-Absenden; Bruch mit Zähler und Nenner als eigene Elemente; Marathon eines neuen Bereichs pausieren und fortsetzen.
- Bestehende Specs (`plus-minus.spec.js`, `pm-marathon.spec.js`, `eintippen.spec.js`) müssen unverändert grün bleiben.

## Bewusst nicht getestet

Farbwerte im Einzelnen (nur Kontrast per Rechnung in einem Unit-Test), echte Sprachausgabe (nur der Text), Geräteprüfung auf echtem iPhone (Marco vor dem Release, siehe CLAUDE.md im Repo).
