# Dart-Scorer

Punktezähler für Steeldart auf Handy, Tablet und PC. Alles steckt in einer einzigen HTML-Datei: kein Server, keine Anmeldung, keine Werbung, keine externen Bibliotheken. Spieler, Einstellungen und Ergebnisse bleiben im Browser des Geräts.

## Starten

`index.html` herunterladen und im Browser öffnen. Mehr ist nicht nötig, auch nicht ohne Internet.

Wer die App auf dem Startbildschirm des Handys haben möchte, legt `index.html` und `sw.js` auf einen beliebigen Webspace mit https, zum Beispiel GitHub Pages (Settings, Pages, Branch `main`; bei privaten Repositories nur mit bezahltem GitHub-Tarif). Nach dem ersten Aufruf startet sie auch dort ohne Netz. Dafür ist allein `sw.js` zuständig, die App läuft auch ohne diese Datei.

## Was drin ist

- **X01** mit 301, 501, 701, 1001 oder freier Punktzahl, Straight/Double In, Straight/Double/Master Out, Legs und Sets, 1 bis 8 Spielern und Handicap
- **Cricket** Standard und Cut-Throat
- **Dartabend**: mehrere Spiele, eine gemeinsame Tabelle, Siegerehrung und ein Bild zum Teilen
- **Partyspiele**: Killer, Shanghai, Halve-It, Bingo, Schnapszahl, Tic-Tac-Toe, Mickey Mouse
- **Teams 2 gegen 2** bei X01, Cricket, Bingo, Tic-Tac-Toe und Mickey Mouse, mit Werten je Person
- **Trainingsplan**: jeden Tag eine Übung aus den eigenen Werten, mit Vergleich, ob es besser wird
- **Training**: Around the Clock, Bob's 27, Checkout-Training, Score-Training
- **Jeder Dart einzeln**, mit einem Regler umschaltbar: über Zahlen mit Doppel und Triple oder per Tipp auf die Dartscheibe
- **Undo und Redo** ohne Grenze, auch über gewonnene Legs, und Korrektur früherer Aufnahmen
- **Checkout-Hilfe** mit Lieblingsdoppel, direkt in den drei Dart-Feldern
- **Computergegner** in zehn Stufen, Average etwa 20 bis 110, dazu der **Rivale**, der sich eurem Average anpasst
- **Walk-on** mit Name, Spitzname, Licht und eigenem Einlauflied
- **Statistik** mit Verlauf, Quote je Doppel, Trefferbild, Vergleich und Historie, dazu Export und Import als JSON
- **Turnier** für 3 bis 16 Teilnehmer, K.-o. oder jeder gegen jeden
- **Vier Designs** zur Auswahl, dazu TV-Modus
- **Caller-Stimme** mit englischen Ansagen wie bei großen Turnieren und Shows bei 180, Big Fish (170 gecheckt), Neun-Darter, Finish ab 100, persönlichem Rekord, Leg- und Matchgewinn sowie in den Partyspielen
- **Kurze Effekte auf der Anzeigetafel:** Punkte laufen herunter, 100 und 140 leuchten auf, ein Bust zerbricht, der Matchdart pulsiert, dazu Steppenläufer bei drei Fehlwürfen und Frühstück bei 26

## Designs

Unter **Optionen** lässt sich das Aussehen jederzeit wechseln, auch während ein Spiel pausiert.

| Design | Idee |
|---|---|
| Klassisch | Abgerundete Karten in vier Farben: Grün, Bernstein, Polar oder Kreide, jeweils dunkel oder hell |
| Duell | Der Bildschirm hat die Farbe der Person am Wurf. Haben zwei Spieler dieselbe Farbe, bekommt einer eine freie. |
| Übertragung | Anzeigetafel wie im Fernsehen, Scheibe in den klassischen Farben |
| Gerät | Hell und ruhig. Ein Ring zeigt, wie viel vom Leg noch offen ist, bei wenig Platz ein Balken. |

## Punkte eingeben

Der Regler **Zahlen / Dartscheibe** steht im Spiel über den Tasten, beim Einrichten und in den Optionen. Er lässt sich auch mitten in einer Aufnahme umlegen, die Wahl gilt für alle Spiele.

- **Zahlen:** Zahl antippen. Für ein Doppel oder Triple vorher `D` oder `T` antippen, das gilt für einen Dart.
- **Dartscheibe:** Dort tippen, wo der Dart steckt. Gedrückthalten zeigt eine Lupe, mit der sich der Punkt verschieben lässt. Eingetragen wird beim Loslassen, neben der Scheibe losgelassen wird nichts eingetragen.

Die Aufnahme endet von selbst nach drei Darts, beim Check oder beim Bust. Ein falscher Dart lässt sich mit Rückgängig zurücknehmen, frühere Aufnahmen über den Verlauf korrigieren.

## Tastatur im Spiel

| Taste | Wirkung |
|---|---|
| Zahl, `Enter` | Dart eintragen, zum Beispiel `2` `0` `Enter` |
| `D`, `T` vor der Zahl | Doppel, Triple |
| `B` | Bull |
| `M` oder `0`, `Enter` | daneben |
| `Backspace` | letzte Ziffer oder letzten Dart löschen |
| `Strg`+`Z`, `Strg`+`Y` | zurücknehmen, wiederherstellen |
| `Esc` | Korrektur oder TV-Modus verlassen |

## Partyspiele

- **Killer:** Jeder bekommt zufällig eine eigene Zahl. Wer sie trifft, ist Killer und nimmt den anderen Leben, indem er ihre Zahl trifft. Trifft ein Killer die eigene Zahl, verliert er selbst ein Leben. „Nur Doppel“ ist die klassische Fassung. Bei „Alle Felder“ nimmt Einfach ein Leben, Doppel zwei und Triple drei.
- **Shanghai:** In Runde 1 zählt nur die 1, in Runde 2 die 2 und so weiter. Einfach, Doppel und Triple in einer Aufnahme gewinnen sofort.
- **Halve-It:** Neun Runden auf 15, 16, ein Doppel, 17, 18, ein Triple, 19, 20 und Bull. Ohne Treffer halbiert sich der Stand, halbe Punkte werden aufgerundet.
- **Bingo:** Jeder hat eine eigene Karte mit ausgelosten Zahlen, 3 × 3, 4 × 4 oder 5 × 5. Gestempelt wird nur, was man selbst trifft. Wer zuerst eine Reihe, Spalte oder Diagonale voll hat, gewinnt, wahlweise erst mit voller Karte. Auf Wunsch verlangen einige Felder genau ein Doppel oder Triple. Alle Karten sind gleich zusammengesetzt.
- **Schnapszahl:** Die drei Darts sollen zusammen 11, 22, 33 und so weiter bis 99 oder 111 ergeben. Der letzte Dart muss die Scheibe treffen. Dafür gibt es einen Punkt, für die 111 zwei, und man verteilt eine Aufgabe. Wer dreimal daneben wirft, bekommt selbst eine. Die Aufgaben kommen aus der App oder aus einer eigenen Liste, es geht auch ohne.
- **Tic-Tac-Toe:** Neun Felder mit ausgelosten Zahlen, in der Mitte Bull. Wer eine Zahl zuerst oft genug trifft (1-, 2- oder 3-mal), dem gehört das Feld. Doppel zählt als zwei Treffer, Triple als drei. Drei in einer Reihe gewinnen. Sind alle Felder vergeben, gewinnt, wer mehr hat. Zu zweit oder 2 gegen 2.
- **Mickey Mouse:** 20 bis 15 oder 20 bis 12, dazu ein beliebiges Doppel, ein beliebiges Triple und Bull, jeweils dreimal. Ein Doppel oder Triple zählt zuerst für seine Zahl. Ist sie schon zu oder nicht im Spiel, gibt es eine Marke bei Doppel oder Triple. Wahlweise mit Punkten wie bei Cricket.

## Trainingsplan

Die Karte **Trainingsplan** steht auf der Startseite. Der Plan gilt für einen Tag und eine Person, dauert etwa 5, 10 oder 20 Minuten und besteht aus drei Teilen:

1. **Einwerfen:** Punkte sammeln auf die Triple 20. Ist über die Dartscheibe eingegeben worden, sagt ein Tipp, wohin die Darts im Schnitt abweichen.
2. **Doppel:** zwei bis vier Doppel, auf die sich das Üben am meisten lohnt. Maßstab ist die Quote je Doppel aus den letzten 80 Spielen, wenige Würfe zählen dabei wenig. Übliche Doppel zum Auschecken haben Vorrang, was zuletzt dran war, rückt nach hinten.
3. **Checkouts:** machbare Reste, die meist über die Doppel des Tages enden. Die Höhe richtet sich nach dem X01-Average. Wer in den letzten drei Trainings mindestens die Hälfte schafft, bekommt höhere, bei unter 10 % werden sie leichter.

Ab vier Trainings vergleicht die Seite die letzten mit den ersten: Doppelquote, Punkte je Aufnahme und Checkouts. Würfe auf Doppel im Training zählen in der Statistik unter „Trainingsplan“, nicht unter X01.

## Dartabend

Auf der Startseite **Dartabend** antippen, Leute auswählen, starten. Ab dann zählt jedes beendete Spiel mit, egal welches. Ein Sieg bringt 3 Punkte. Ab drei Seiten bekommt der zweite Platz 1 Punkt, ebenso alle, die sich den ersten Platz teilen. In Teams bekommt jedes Mitglied die Punkte. Spiele nur gegen den Computer zählen nicht. Bei Gleichstand entscheiden mehr Siege, dann weniger Spiele.

Am Abend fängt bei jedem neuen Spiel die nächste Person an. Nach „Abend beenden“ folgen Siegerehrung, Auszeichnungen und ein Bild, das sich teilen oder speichern lässt. Ein vergessener Abend endet 14 Stunden nach dem letzten Spiel von selbst.

## Walk-on und Einlauflied

Spitzname und Lied stehen unter **Spieler**. Als Lied dient eine Musikdatei vom Gerät, der Einsatz lässt sich verschieben. Ohne eigenes Lied läuft eine Hallenmusik, die für diese App entstanden ist. Lieder bleiben im Browser des Geräts. Der Export nimmt sie auf Wunsch mit. Tippen springt zur nächsten Person, abschalten lässt sich der Walk-on beim Einrichten und unter **Optionen**.

## So wird gerechnet

- **Average** ist Punkte geteilt durch Darts mal 3. Ein Bust zählt 0 Punkte mit den wirklich geworfenen Darts.
- **60+, 100+, 140+ und 180** schließen sich aus: Eine 145 zählt nur unter 140+.
- **Checkquote** ist gecheckte Legs geteilt durch Darts auf Doppel. Als Versuch zählt jeder Dart, mit dem der Rest auf einen Schlag zu checken war.
- **Doppel-Statistik:** Als Ziel gilt das Doppel, das den Rest genau checkt. Gezählt werden Spiele, in denen die Darts einzeln erfasst sind, auch ältere. Ein Bull zählt bei Rest 50 nur mit dem letzten Dart oder wenn er getroffen wurde.
- **Trefferbild:** Gespeichert wird die Stelle jedes Darts, der über die Dartscheibe eingegeben ist. Beim Punktesammeln gilt T20 oder T19 als Ziel, wenn der Dart höchstens 6 cm daneben steckt.
- **Rivale:** Er beginnt mit dem Average eurer letzten zehn X01-Spiele. Danach zählt immer stärker, wie ihr im laufenden Spiel werft.
- **Best of** gibt es nur mit ungerader Anzahl, damit immer ein Sieger feststeht.
- **Anwurf** wechselt mit jedem Leg, auch über Sets hinweg.

## Daten sichern

Der Browser löscht die Daten mit, wenn die Websitedaten gelöscht werden. Unter Optionen lassen sie sich als JSON-Datei exportieren und auf einem anderen Gerät importieren.

## Aufbau

`index.html` enthält drei getrennte Skriptblöcke:

| Block | Aufgabe |
|---|---|
| `engine` | Spielregeln und Statistik, ohne Zugriff auf die Oberfläche. Jeder Stand wird aus der Liste der Aufnahmen berechnet. |
| `bot` | Computergegner: Zielwahl und Streuung je Dart |
| `ui` | Oberfläche, Speicher, Ton |
| `stimme` | Caller-Stimme und Publikum als kurze MP3, wird erst beim Spielen entpackt |

Die Designs stehen im Stylesheet unter `data-design`, die Farben des klassischen Designs unter `data-palette`. Ihre Listen heißen im Block `ui` `DESIGNS` und `PALETTES`.

## Tests

```bash
npm install
npx playwright install chromium
npm test
npm run e2e
```

`npm test` prüft die Regeln und braucht nur Node ab Version 20. `npm run e2e` bedient die App in Chromium.

## Stimme

Unter **Optionen** stehen drei Stimmen zur Wahl: der Caller (Englisch, in der App enthalten) und die Stimme des Geräts auf Deutsch oder Englisch. Bei den Shows ruft immer der Caller. Ansagen, Effekte und Spaßeffekte lassen sich getrennt abschalten, ein Herzschlag beim Matchdart lässt sich einschalten. Einen Rekord meldet die App ab drei früheren X01-Spielen: höchstes Finish oder bestes Leg mit derselben Startzahl. Sind im Betriebssystem Animationen abgeschaltet, erscheinen statt der Shows ruhige Bilder. Unter **Optionen** steht dann der Schalter „Animationen trotzdem zeigen“.

Caller und Publikum sind am Computer erzeugt, mit dem Sprachmodell [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-Lizenz 2.0) und eigener Nachbearbeitung. Es sind keine Aufnahmen und keine Nachahmung einer bestimmten Person.

## Schriften

Eingebettet sind auf die benötigten Zeichen reduzierte Fassungen von Archivo, Gabarito, Saira und Albert Sans unter der SIL Open Font License 1.1, siehe [`LIZENZ-SCHRIFT.txt`](LIZENZ-SCHRIFT.txt).
