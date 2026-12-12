---
typ: spec
status: entwurf
projekt: gaming
erstellt: 2026-12-11
aktualisiert: 2026-12-11
tags: [bereich/kinder, mathe-spiele, klassenstufen, gymnasium]
---

# Klasse 5 und 6 Quadratzahlen, Dezimalzahlen und Brüche Design

Konzept für vier neue Übungsbereiche im Rechenheld (1x1-Trainer) für Kinder am Gymnasium in Klasse 5 und 6: Quadratzahlen, Dezimalzahlen, Brüche kürzen und erweitern sowie Dezimalbrüche. Dazu ein Ausblick auf weitere Themen der beiden Klassen.

Gehört zu: [[gaming]] · [[Klassenstufen und Rechenbereiche Design]] · [[ADR-0003-Klassenstufe als erweiterbare Voreinstellung im Profil]] · [[Klasse 5 und 6 Plan]]

## 1. Auftrag und Ziel

Marco, 11.12.2026: Sechstklässler sollen im Spiel Quadratzahlen üben können. Dazu sollen Themen aus dem Mathe-Lehrplan der Klassen 5 und 6 am Gymnasium recherchiert und Übungen für Dezimalzahlen, Brüche kürzen und erweitern und Dezimalbrüche entworfen werden. Umsetzung testgetrieben auf einem eigenen Branch, nach jedem Feature ein unabhängiges Review, am Ende ein Pull Request (PR, Änderungsvorschlag auf GitHub) auf `main`. Die Oberfläche bleibt im bestehenden Stil.

**Erfolg heißt:** Ein Kind mit „Klasse 5+“ findet auf der Startseite vier neue Kacheln, übt dort in Training, Blitz und Marathon genauso wie bei Plus und Minus, bekommt XP (Erfahrungspunkte), Tage-Serie, Stern-Zeit und Rekorde, und kann Kommazahlen und Brüche ohne Hilfe eines Erwachsenen eingeben bzw. lesen.

**Nicht-Ziele in diesem Schritt:** Rechnen mit Brüchen (Plus, Minus, Mal, Geteilt), negative Zahlen, Teilbarkeit, ggT (größter gemeinsamer Teiler) und kgV (kleinstes gemeinsames Vielfaches) als eigener Bereich, periodische Dezimalbrüche, Größen und Einheiten, Geometrie. Die Klasse im Profil bleibt bei 1 bis 4 und „5 und älter“; eine eigene Stufe 6 kommt nicht dazu (Abschnitt 8).

**Was es zum Misserfolg machen würde:** Eingabe von Kommazahlen, die auf dem iPhone nicht klappt (keine Komma-Taste), Brüche, die als „2/3“ in einer Zeile stehen und für Kinder schwer lesbar sind, oder Grundschulkinder, die auf der Startseite plötzlich Bruchaufgaben sehen.

## 2. Lehrplan-Grundlage (Recherche 11.12.2026)

Die Lehrplan-Seiten selbst waren aus der Arbeitsumgebung nicht abrufbar; belegt ist, was in Suchergebnissen und Schuldokumenten steht. **[B]** = belegt, **[E]** = Einschätzung.

| Thema | Bayern (LehrplanPLUS Gymnasium G9) | Baden-Württemberg (Bildungsplan 2016) | NRW (Kernlehrplan G9) | Hessen |
|---|---|---|---|---|
| Quadratzahlen | Kl. 5: „automatisiertes Wissen der Quadratzahlen bis 400“ [B] | Kopfrechentricks für Quadratzahlen ab Kl. 5 [B] | [E] Kl. 5 | [E] Kl. 5 |
| Potenzen, Zehnerpotenzen | Kl. 5 [B] | [E] Kl. 5 | [E] | [E] |
| Negative Zahlen | Kl. 5 [B] | Kl. 5 (ganze Zahlen) [B] | [E] Kl. 7 | [E] Kl. 6 oder 7 |
| Teilbarkeit, Primzahlen | Kl. 5 [B, Grundwissen einer Schule] | Anfang Kl. 6 empfohlen [B] | [E] Kl. 5/6 | [E] Kl. 5/6 |
| Brüche kürzen und erweitern | Kl. 6 „Bruchteile und Bruchzahlen“ [B] | Kl. 6 „Rationale Zahlen“ [B] | Kl. 6 (schulinterne Pläne) [B] | [E] Kl. 6 |
| Dezimalzahlen, Bruch ↔ Dezimalbruch | Kl. 6 „Dezimalbrüche“, auch periodisch mit Periodenlänge eins [B] | Kl. 6 [B] | Kl. 5/6 [B] | [E] Kl. 6 |
| Prozent | Kl. 6 als Darstellungsform, Prozent und Prozentpunkte [B] | [E] Kl. 6/7 | Kl. 6 [B] | [E] |

**Folgerung für die App:** Quadratzahlen bis 20² gehören in Klasse 5, Brüche, Dezimalzahlen, Umwandeln und Prozent als Schreibweise in Klasse 6. Weil das Profil „5 und älter“ beide Klassen zusammenfasst, sind die grundlegenden Aufgabentypen aller vier Bereiche voreingestellt und die schwereren sichtbar.

**Didaktik, die in die Aufgaben eingeht:**

- **Quadratzahlen:** Ziel ist automatisiertes Wissen bis 20² = 400 (Bayern), manche Schulbücher bis 25² [B]. Häufiger Fehler [E]: 7² = 14 (mit 7 · 2 verwechselt). Die falschen Antwortmöglichkeiten enthalten deshalb 2 · n und die Nachbarquadrate.
- **Dezimalzahlen:** Belegte Fehlvorstellungen sind „mehr Nachkommastellen heißt größer“, „Komma trennt zwei Zahlen“ (0,3 + 0,25 = 0,28) und beim Mal 10 „Null anhängen“ (2,5 · 10 = 2,50) [B, DZLM (Deutsches Zentrum für Lehrkräftebildung Mathematik), Projekt „Mathe sicher können“]. Empfohlene Sprechweise „null Komma sieben fünf“ statt „null Komma fünfundsiebzig“ [B]. Ablenker und Vorlesen folgen dem.
- **Brüche:** Erweitern vor Kürzen [B]. Typische Fehler [E, Padberg/Wartha, Didaktik der Bruchrechnung]: Zähler und Nenner addieren statt multiplizieren (2/3 → 4/5), nicht vollständig kürzen.
- **Bruch ↔ Dezimalbruch:** Auswendig gehören 1/2, 1/4, 3/4, 1/5, 1/10, 1/8 [B, Duden-Lernbuch Klasse 6], dazu Fünftel, 3/8, 1/20, 1/25, 1/50 [E]. Typischer Fehler [E]: 1/4 = 0,4.

Quellen:
- Bayern, Schwerpunktsetzungen Klasse 6: https://www.distanzunterricht.bayern.de/fileadmin/user_upload/lernenzuhause/Gymnasium/deutsch_englisch_mathe/M_Schwerpunktsetzungen_6.pdf
- Bayern, Grundwissen Klasse 5 (Gymnasium Eckental): https://gymnasium-eckental.de/wp-content/uploads/2025/09/GW5_ueberarbeitet-FR.pdf
- Baden-Württemberg, Beispielcurriculum 5/6: https://www.schule-bw.de/service-und-tools/bildungsplaene/allgemein-bildende-schulen/bildungsplan-2016/beispielcurricula/gymnasium/BP2016BW_ALLG_GYM_M_BC_5-6_BSP_1.pdf
- Lehrerfortbildung BW, Kopfrechentricks Quadratzahlen: https://www.lehrerfortbildung-bw.de/u_matnatech/mathematik/gym/bp2016/fb16/2_kopfrechnen/02-begabtenfoerderungmu-m05-kopfrechentricks-4-quadratzahlen.pdf
- Lehrerfortbildung BW, Teilbarkeit: https://www.lehrerfortbildung-bw.de/u_matnatech/mathematik/gym/bp2016/fb4/2_prozess/3_teilen/03pk1_teilbarkeit_wagner.pdf
- NRW, schulinterne Lehrpläne: https://www.gymnasiumkerpen.eu/medien/download-center/unterrichtsorganisation/schulinternes-curriculum-mathematik-si.pdf · https://mpg-do.de/wp-content/uploads/2023/08/Mathematik-Curriculum-SekI-G9-Stand-08_2023-5-10.docx.pdf
- Hessen Kerncurriculum G9: https://kultus.hessen.de/sites/kultus.hessen.de/files/2021-06/g9-mathematik.pdf
- DZLM, Dezimalzahlen vergleichen und ordnen: https://mathe-sicher-koennen.dzlm.de/mskfiles/uploads/docs/Mathesicherkoennen-L-BausteinD2-Dezimalzahlen_vergleichen_und_ordnen.pdf
- Padberg/Wartha, Didaktik der Bruchrechnung (2017): https://link.springer.com/book/10.1007/978-3-662-52969-0
- Duden, Leseprobe Mathematik 6. Klasse: https://shop.duden.de/media/12/5c/dd/1687426855/Leseprobe_9783411721856_Wissen_–_Üben_–_Testen_Mathematik_6_Klasse.pdf

## 3. Lösungswege (Approaches)

1. **Neue Bereiche im vorhandenen Plus/Minus-Gerüst (gewählt).** Plus und Minus haben schon alles, was die neuen Themen brauchen: eigene Bereichsseite, Dialog mit Aufgabentypen, Training, Blitz, Marathon, Statistik je Aufgabe, Rekorde, Antippen und Eintippen. Das Gerüst wird so verallgemeinert, dass jeder Bereich seine Aufgaben aus einem Logik-Modul holt. Neu sind nur die Generatoren, Kommazahlen in der Eingabe und eine Bruchdarstellung. Vorteil: gleiche Oberfläche, XP, Tage-Serie und Stern-Zeit ohne neues Protokoll; begründet wie ADR-0003, Punkt 5.
2. **Eigenes Spiel im iframe (Muster ADR-0001).** Verworfen: XP aus dem iframe sind gedeckelt, Tage-Serie und Freischaltung bräuchten ein neues Protokoll, und Oberfläche und Eingabe müssten neu gebaut werden.
3. **Neue Aufgaben als zusätzliche Typen im Einmaleins.** Verworfen: Das Einmaleins hängt an Reihen, Leitner-Kästen, Trophäen und Ranglisten, die für Brüche keinen Sinn ergeben.

## 4. Inhalte

Aufgabentypen heißen im Code „Pakete“ wie bei Plus und Minus. Jede Aufgabe hat genau eine Zahl als Antwort, damit Antippen (4 Möglichkeiten) und Eintippen gleich funktionieren. Malzeichen in diesen Bereichen ist „·“, Geteiltzeichen „:“, wie in den Schulbüchern ab Klasse 5.

### 4.1 Quadratzahlen (Kachel „x²“, Orange)

| Paket | Titel | Beispiel | Umfang | Klasse 5+ |
|---|---|---|---|---|
| Q1 | Bis 10² | 7² = ? | n = 1 bis 10 | voreingestellt |
| Q2 | 11² bis 20² | 14² = ? | n = 11 bis 20 | voreingestellt |
| Q3 | Rückwärts | □² = 144 | n = 2 bis 20 | sichtbar |
| Q4 | Zehner und Fünfer | 30² = ?, 25² = ? | 10, 20, … 90 und 15, 25, … 95 | sichtbar |

Ablenker: 2 · n, (n − 1)², (n + 1)², n² ± 10; bei Q3 n ± 1, n ± 2.

### 4.2 Dezimalzahlen (Kachel „0,5“, Blau)

| Paket | Titel | Beispiel | Zahlen | Klasse 5+ |
|---|---|---|---|---|
| D1 | Zehntel plus und minus | 0,3 + 0,5 und 1,2 − 0,4 | Plus: beide Zahlen 0,1 bis 5,0 in Zehnteln; Minus: erste Zahl 0,2 bis 10,0, zweite kleiner | voreingestellt |
| D2 | Mal und geteilt durch 10, 100, 1000 | 3,7 · 10 und 45 : 100 | Mal: Zahl 0,001 bis 99,9 mit 1 bis 3 Nachkommastellen; Geteilt: Zahl 1 bis 999 oder mit einer Nachkommastelle; Ergebnis höchstens 3 Nachkommastellen | voreingestellt |
| D3 | Zehntel und Hundertstel gemischt | 0,3 + 0,25 und 1,4 − 0,35 | eine Zahl in Zehnteln, eine in Hundertsteln (nicht durch 10 teilbar), beide unter 10; Minus ohne negatives Ergebnis | sichtbar |
| D4 | Ergänzen bis 1 | 0,35 + □ = 1 | erste Zahl 0,01 bis 0,99 | sichtbar |
| D5 | Komma mal Zahl | 0,4 · 3 und 1,2 · 5 | Kommazahl 0,1 bis 3,0 in Zehnteln (keine ganze Zahl), Faktor 2 bis 9 | sichtbar |

Ergebnisse haben höchstens drei Nachkommastellen und sind nie negativ. Ablenker: Kommafehler (Ergebnis · 10 und : 10), ± 0,1, ± 0,01, bei D3 der Fehler „Komma trennt zwei Zahlen“ (0,3 + 0,25 → 0,28).

### 4.3 Brüche kürzen und erweitern (Kachel „¾“, Pink)

| Paket | Titel | Beispiel | Klasse 5+ |
|---|---|---|---|
| B1 | Erweitern | 2/3 = □/12 | voreingestellt |
| B2 | Kürzen | 12/18 = □/3 | voreingestellt |
| B3 | Nenner gesucht | 3/4 = 15/□ und 12/16 = 3/□ | sichtbar |
| B4 | Ganz kürzen | 12/18 ganz kürzen mit □ | sichtbar |

Grundbrüche haben Nenner 2 bis 12 und sind schon gekürzt; der Faktor ist 2 bis 6 (B4: bis 9), Nenner bleiben höchstens 100. B4 fragt nach der größten Kürzungszahl, also dem ggT. Brüche erscheinen in der Aufgabenkarte gestapelt (Zähler über Bruchstrich über Nenner). Ablenker: ± 1, der Additionsfehler (2/3 = □/12 → 11), doppelt und halb, bei B4 kleinere Teiler des ggT.

### 4.4 Dezimalbrüche (Kachel „½ = 0,5“, Grün-Gelb)

| Paket | Titel | Beispiel | Klasse 5+ |
|---|---|---|---|
| U1 | Zehntel und Hundertstel | 7/10 = ? und 23/100 = ? | voreingestellt |
| U2 | Wichtige Brüche | 3/4 = ? und 1/8 = ? | voreingestellt |
| U3 | Kommazahl als Bruch | 0,75 = □/4 und 0,125 = 1/□ | sichtbar |
| U4 | Prozent | 1/4 = □ % und 0,3 = □ % | sichtbar |

U2 umfasst 1/2, 1/4, 3/4, alle Fünftel, 1/8, 3/8, 5/8, 7/8, 1/20, 1/25, 1/50. Ablenker: „1/4 = 0,4“ (Nenner hinter das Komma), Kommafehler, ± 0,05.

### 4.5 Sichtbarkeit nach Klasse

| Klasse | Neue Kacheln |
|---|---|
| 1, 2 | nicht sichtbar |
| 3, 4 | nicht sichtbar, Schalter „Klasse 5 und 6“ unter „Meine Klasse → Mehr freischalten“ |
| 5+ | sichtbar, Pakete wie in 4.1 bis 4.4 |
| ohne Klasse | sichtbar (wie bisher: ein Fehler im Profil versteckt nie Inhalte). Im Betrieb kommt das nicht vor: Ohne Klasse erscheint beim Start die Klassenfrage, die sich nicht überspringen lässt; auch Bestandsspielstände bekommen sie. |

Mit eingeschaltetem Schalter gelten in Klasse 3 und 4 dieselben Voreinstellungen wie in 5+.

## 5. Oberfläche

### 5.1 Startseite

Unter der Reihe „Rechnen“ (Plus, Minus, Einmaleins) kommt eine zweite Überschrift „Klasse 5 und 6“ mit vier Kacheln im Raster 2 × 2. Sie sehen aus wie die Rechen-Kacheln (Rand, Fläche und Schrift in der Bereichsfarbe, großes Zeichen, Wort darunter), sind aber niedriger (etwa 120 px), damit die Startseite auf dem iPhone nicht zu lang wird.

```
Rechnen
[  +  ] [  −  ] [ ×÷  ]
 Plus    Minus  Einmaleins
Klasse 5 und 6
[  x²       ] [  0,5        ]
 Quadratzahlen  Dezimalzahlen
[  ¾        ] [  ½ = 0,5    ]
 Brüche         Dezimalbrüche
[ Knobeln ] [ Spiele ]
```

### 5.2 Bereichsseite, Dialog, Spielbildschirm, Ergebnis

Wie bei Plus und Minus, in der Bereichsfarbe: Training (10 Aufgaben), Blitz (60 Sekunden, eigener Rekord je Bereich), Marathon (eigener Speicherplatz je Bereich). Titel und Kopfzeile im Spiel: „x² Quadratzahlen · Training“. Der Dialog zeigt die Pakete mit Beispiel; „Mehr Aufgaben“ enthält die nicht voreingestellten.

### 5.3 Erklärung zum Mitmachen und „?“-Knopf

Die Repo-Regel verlangt für jeden neuen Modus eine überspringbare Erklärung zum Mitmachen und einen „?“-Knopf mit den Regeln, verständlich ohne Erwachsenen. Beim ersten Öffnen eines neuen Bereichs erscheint deshalb ein Dialog „So geht's“: ein Satz zur Idee (zum Beispiel „Eine Quadratzahl ist eine Zahl mal sich selbst: 7² = 7 · 7 = 49.“), darunter eine Beispielaufgabe mit vier Knöpfen. Das Kind tippt die richtige Antwort; bei einer falschen färbt sich der Knopf rot und der Satz zeigt den Rechenweg. Knöpfe „Überspringen“ und nach der richtigen Antwort „Los geht's“. Der „?“-Knopf oben rechts auf der Bereichsseite öffnet denselben Dialog jederzeit. Bei Dezimalzahlen erklärt der Dialog zusätzlich die Komma-Taste beim Eintippen. Gemerkt wird `state.pm[bereich].erklaert = true`.

### 5.4 Brüche anzeigen

In Aufgabenkarte, Lösung und Paket-Beispielen erscheinen Brüche gestapelt. Die Aufgabe bleibt intern Text („2/3 = □/12“); eine reine Funktion macht daraus HTML (HyperText Markup Language) mit Zähler, Strich und Nenner und maskiert alles andere. Gespeichert wird nur der Text, nie HTML.

### 5.5 Kommazahlen eingeben und anzeigen

- Antworten mit Komma werden mit Komma angezeigt („0,75“), auch auf den Antwortknöpfen und in der Lösung.
- In den Bereichen Dezimalzahlen und Dezimalbrüche ist das Eingabefeld ein Textfeld mit `inputmode="decimal"`, damit das iPhone eine Komma-Taste zeigt. Punkt und Komma gelten beide.
- Automatisches Absenden (der iPhone-Ziffernblock hat keine Eingabetaste): sobald die Eingabe eine vollständige Zahl ist und so viele Zeichen hat wie die Lösung mit Komma geschrieben. Eine Eingabe, die auf ein Komma endet, wird nie abgeschickt.
- Vergleich der Zahlen mit einer kleinen Toleranz, damit 0,1 + 0,2 als 0,3 zählt.

### 5.6 Vorlesen

Der Lautsprecher-Knopf liest auch die neuen Aufgaben: „7 hoch 2“, „0 Komma 7 5“ (Ziffern nach dem Komma einzeln), „2 Drittel gleich wie viel Zwölftel“, „mal“, „geteilt durch“, „Prozent“.

### 5.7 Farben

Je Bereich die drei Variablen wie bei Plus und Minus (`--x`, `--x-grund`, `--x-text`) für das Nacht- und das Tag-Thema; Dino übernimmt Tag. Vorschlag: Quadratzahlen Orange, Dezimalzahlen Blau, Brüche Pink, Dezimalbrüche Grün-Gelb. Die Textfarben müssen auf ihrer Fläche einen Kontrast von mindestens 4,5 : 1 haben (WCAG AA, Richtlinie für barrierefreie Webinhalte, Stufe AA).

## 6. Technik

### 6.1 Aufteilung

- **`1x1-trainer/unterstufe-logic.js`** (neu, rein, Jest): Pakete und Generatoren für `quadrat`, `komma`, `brueche`, `dezimalbrueche`; Ablenker; Sequenz mit Gewichtung nach Fehlern (wie `PlusMinusLogic.erzeugeSequenz`, inklusive Rückbau aus dem Statistik-Schlüssel); `formatZahl`, `parseZahl`, `bruchHtml`, `vorlesText`. Gleiche Schnittstelle wie `PlusMinusLogic`, damit der Trainer per Tabelle `bereich → Logik-Modul` umschaltet.
- **`profil-logic.js`**: `inhalteFuer` liefert zusätzlich `quadrat`, `komma`, `brueche`, `dezimalbrueche` mit `voreingestellt` und `sichtbar` (leer = Kachel versteckt); neuer Schalter `unterstufe` für Klasse 3 und 4.
- **`logic.js`**: `sollAutoAbsenden` und `loesungsText` mit Kommazahlen, `MARATHON_BEREICHE` und Marathon-Prüfung für die neuen Bereiche (Antwort darf eine Kommazahl sein), Migration v17 → v18.
- **`index.html`**: Kacheln, Farben, verallgemeinerte Bereichsseite (`istPM()` wird zu „Bereich mit Paketen“), Eingabefeld je Bereich, Bruchdarstellung, Vorlesen.
- **`sw.js`**: neue Datei vorab speichern, Cache-Version erhöhen.

### 6.2 Zustand (STATE_VERSION 18)

`state.pm` bekommt `quadrat`, `komma`, `brueche`, `dezimalbrueche` mit derselben Form wie `plus` (`stats`, `pakete`, `klasse`, `blitzRekord`, `marathonRekord`). Die Migration ergänzt fehlende Einträge und lässt vorhandene unverändert. Statistik-Schlüssel sind Text ohne Komma-Rechnung (umgesetzt: `q:14`, `k:0.3+0.5`, `b:e:2/3:4` für 2/3 = □/12, `u:k:3/4`, `u:kp:35`). Fehlende Bereiche ergänzt `migrateState` bei jedem Laden, auch ohne neue Version.

### 6.3 Was gleich bleibt

Einmaleins, Leitner, Trophäen, Ranglisten und Mehrspieler bleiben unverändert. XP je Antwort nach `computeAnswerXP` wie bei Plus und Minus; ein abgeschlossenes Training zählt für Tage-Serie und Knobel-Freischaltung.

## 7. Tests und Umsetzung

Testgetrieben in vier Features, jedes mit eigenem Commit und unabhängigem Review durch einen zweiten Agenten. Cache-Version (`1x1-trainer/sw.js`), `APP_VERSION` und der Eintrag in den Neuigkeiten kommen mit in den PR, damit der Branch als Release-Kandidat auf dem Testserver im Heimnetz geprüft werden kann. Die Geräteprüfung vor dem Merge (iPhone, Homescreen-App offline, siehe CLAUDE.md im Repo) macht Marco.

1. Quadratzahlen (mit dem verallgemeinerten Gerüst, Startseite, Migration, Sichtbarkeit)
2. Dezimalzahlen (Kommazahlen in Eingabe, Anzeige, Marathon)
3. Brüche (Bruchdarstellung, Vorlesen)
4. Dezimalbrüche

Jest prüft für jedes Paket mit vielen Zufallszahlen: gültiger Bereich, richtige Lösung, keine negativen Werte, höchstens drei Nachkommastellen, vier verschiedene Antwortmöglichkeiten, Rückbau aus dem Schlüssel. Playwright prüft in Chromium, Firefox und WebKit: Kacheln je Klasse, eine Trainingsrunde je Bereich mit Antippen, Eintippen einer Kommazahl, Bruchdarstellung, Marathon fortsetzen. Plan: [[Klasse 5 und 6 Plan]].

## 8. Weitere Themen der Klassen 5 und 6 (Ausblick)

Nach Lehrplan und mit dem gleichen Gerüst machbar, jeweils mit einer Zahl als Antwort:

| Thema | Klasse | Aufgabenidee |
|---|---|---|
| Teilbarkeit und Primzahlen | 5/6 | „Ist 91 eine Primzahl?“ mit Ja/Nein-Knöpfen; kleinster Teiler von 91 |
| ggT und kgV | 6 | ggT(12, 18) = □; kgV(4, 6) = □ |
| Negative Zahlen | 5 (BY, BW) | −3 + 7, 5 − 9, Temperaturen |
| Potenzen und Zehnerpotenzen | 5 | 2⁵ = □; 3 · 10⁴ = □ |
| Brüche rechnen | 6 | 1/4 + 2/4 = □/4; 2/3 von 12 = □ |
| Dezimalzahlen vergleichen | 6 | „Welche ist größer?“ 0,25 oder 0,3 (zwei Knöpfe) |
| Runden | 5/6 | 3,47 auf Zehntel = □ |
| Größen umrechnen | 5 | 3,5 kg = □ g; 250 cm = □ m |
| Flächen und Volumen | 5/6 | Rechteck 4 cm × 7 cm = □ cm² |
| Periodische Dezimalbrüche | 6 (BY) | nur Antippen, z. B. 1/3 = 0,3̅ |

Eine eigene Klassenstufe 6 im Profil wäre nötig, wenn sich Inhalte für Klasse 5 und 6 deutlich unterscheiden sollen. Das ändert Wechselfrage und Migration und wäre eine eigene Entscheidung (Ergänzung zu ADR-0003).

## 9. Entscheidungen, die Claude getroffen hat (von Marco zu prüfen)

Marco hat am 11.12.2026 die Umsetzung bis zum PR ohne Rückfragen beauftragt. Diese Punkte hat Claude selbst festgelegt:

- Vier eigene Bereiche statt eines gemeinsamen Bereichs „Klasse 5 und 6“.
- Keine eigene Klassenstufe 6; Sichtbarkeit ab „5+“, Schalter in Klasse 3 und 4.
- Aufgabentypen, Voreinstellungen und Zahlenbereiche aus Abschnitt 4.
- Malzeichen „·“ und Geteiltzeichen „:“ in den neuen Bereichen.
- Farben und Kachelzeichen.
- Prozent als Paket der Dezimalbrüche statt eigenem Bereich.
- Zahlenbereiche der Dezimal-Pakete (Abschnitt 4.2).
- Erklärung zum Mitmachen als Dialog mit einer Beispielaufgabe je Bereich (Abschnitt 5.3).
- Cache-Version und Neuigkeiten im PR; Geräteprüfung durch Marco vor dem Merge.

Bei der Umsetzung kamen dazu:

- Version 2.16, Cache `1x1-trainer-v49`, ein Neuigkeiten-Eintrag mit drei Zeilen.
- Automatisches Absenden für Kommazahlen als eigene Funktion `sollAutoAbsendenKomma` in `unterstufe-logic.js`; die bestehende Funktion für ganze Zahlen bleibt unverändert.
- Eingaben wie „,5“ (= 0,5) und „7,“ (= 7) zählen als Zahl. Buchstaben im Kommafeld zeigen den Hinweis „Schreib eine Zahl, zum Beispiel 0,5“.
- Statistik-Schlüssel `q:`/`w:` (Quadratzahlen), `k:` (Dezimalzahlen), `b:` (Brüche), `u:` (Dezimalbrüche).
- B4 lautet „12/18 ganz kürzen mit □“; die Lösung ist der ggT (größter gemeinsamer Teiler). Die Erklärung sagt, was „ganz kürzen“ heißt. Lange Aufgaben verkleinern ihre Schrift, bis sie in die Karte passen.
- Vorlesen bildet Nenner als Wort bis 99 („Achtzehntel“, „Sechsunddreißigstel“), 1/2 als „ein Halb“.
- U3 fragt den Zähler („0,75 = □/4“) oder bei Stammbrüchen den Nenner („0,125 = 1/□“). U4 fragt Prozent aus einem Bruch mit Nenner, der 100 teilt, oder aus einer Kommazahl mit Hundertsteln.
- Fehlende Bereiche im Spielstand werden beim Laden immer ergänzt, auch ohne neue Spielstand-Version.
- Das Kachelzeichen „½ = 0,5“ ist kleiner gesetzt, damit es nicht umbricht.
- Grundbrüche mit Zähler 1 kommen bei B1 bis B3 seltener (höchstens jede fünfte Aufgabe), sonst wäre die Lösung bei „Kürzen“ fast immer 1. 0 ist kein Ablenker, wenn die Lösung größer als 0 ist. U1 und U2 zeigen immer einen Kommafehler und den typischen Fehler des Pakets.

## Begriffe

- **Paket (Aufgabentyp):** eine Gruppe gleichartiger Aufgaben, die das Kind im Dialog an- und abwählt, zum Beispiel „Kürzen“ (12/18 = □/3).
- **Ablenker:** die drei falschen Antwortmöglichkeiten beim Antippen. Sie sind absichtlich typische Fehler, etwa 14 für 7², damit Raten nicht hilft und der Fehler sichtbar wird.
- **Erweitern und Kürzen:** Zähler und Nenner eines Bruchs mit derselben Zahl malnehmen (erweitern, 2/3 = 8/12) oder durch dieselbe Zahl teilen (kürzen, 12/18 = 2/3). Der Wert des Bruchs bleibt gleich.
- **Dezimalbruch:** ein Bruch in Kommaschreibweise, zum Beispiel 3/4 = 0,75.
- **Service Worker:** ein Skript, das die App auf dem Gerät speichert, damit sie ohne Internet startet. Neue Dateien müssen dort eingetragen werden, sonst fehlen sie offline.
