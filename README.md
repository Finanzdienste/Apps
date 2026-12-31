# Meine Apps

Tobis Übersicht über alle seine Apps: Für jede App zeigt sie, wer sie an
welchem der letzten 14 Tage benutzt hat. Wo jemand zugestimmt hat, stehen auch
Werte und Einträge da: bei Uwe (Mahlzeit) die Werte und, nach seinem „Ja“,
das Essen, bei Body Check das Tagebuch, das jemand dort ausdrücklich teilt.
Bei Frag mal stehen die Uhrzeiten, zu denen jemand die App öffnet und etwas
fragt (seit a10) – das sagt die App Amy. Die Sachen-App hat seit a13 eine
eigene Karte, Tutto seit a17 – dort steht mit Namen nur, wer in Tutto „Okay“
gesagt hat.

**Adresse:** <https://finanzdienste.github.io/Apps/> – das Passwort ist
dasselbe wie für die Übersicht in der Workout-App.

Keine Abhängigkeiten zur Laufzeit, kein Bauschritt. Die Daten kommen aus Tobis
Supabase-Projekt, über Funktionen, die ein Passwort wollen. Der letzte Stand
liegt auf dem Gerät, ohne Netz steht er sofort da.

Im selben Repo, aber für sich: der **Fragebogen** unter `frage/` – ein Link,
unter dem jemand ohne Konto ein paar Fragen antippt (nächster Abschnitt).

## Fragebogen (frage/, f1, 30.12.2026)

> Tobi, 30.12.2026: *„Lass ihr mal nen link schicken bei dem sie fragen
> beantworten kann die du einsehen kannst“*

**Vorher:** Brauchte Claude für eine Rechnung Angaben von jemand anderem,
musste Tobi fragen und die Antworten in den Chat tippen. Eine Seite bei Claude
selbst hilft nicht: Sie speichert Antworten nur von Leuten, die bei Claude
angemeldet und eingeladen sind.

**Jetzt:** `https://finanzdienste.github.io/Apps/frage/#CODE` – große Flächen
zum Antippen, ein Zahlenfeld, ein freies Feld, „Abschicken“. Kein Konto, keine
App. Tobi schickt den Link selbst weiter; Claude liest die Antworten über den
Supabase-Connector.

- **Nichts davon steht in diesem Repo.** Die Seite ist allgemein. Welche Fragen
  sie zeigt, steht in der Tabelle `fragebogen`, die Antworten in
  `fragebogen_antwort` (`tools/fragebogen.sql`).
- **Der Code** hat zwölf Zeichen (das Alphabet der Saga-Codes, ohne I, O, 0
  und 1). In der Datenbank steht nur seine SHA-256, und weil er hinter dem `#`
  steht, geht er auch nicht an GitHub. `fragebogen_anlegen` gibt ihn einmal
  zurück – verloren heißt: neuen Bogen anlegen.
- **Von außen** gehen nur zwei Funktionen: `fragebogen_laden(code)` (Titel und
  Fragen) und `fragebogen_antworten(code, nr, antworten)`. Antworten liest von
  außen niemand, auch nicht mit dem Code. Angenommen wird nur, was zu den
  Fragen des Bogens gehört (Text oder Zahl, zusammen höchstens 8000 Zeichen),
  und je Bogen nur `hoechstens` Sendungen (5, wenn nichts anderes angelegt
  ist). Was älter als 90 Tage ist, räumt die nächste Antwort weg.
- **Wer die Antworten sieht, steht im Bogen** (`hinweis`, direkt unter der
  Einleitung) – wie bei Uwe und Amy gilt: nur mit Wissen der Person. Ein Bogen
  ohne diesen Satz wird nicht verschickt.
- **Ohne Netz:** Der Bogen und was schon angetippt ist, liegen auf dem Gerät;
  die Seite geht über ihren eigenen Worker (`frage/sw.js`, Vorrat
  `fragebogen-<VERSION>`) wieder auf. Abgeschickt ohne Netz heißt sichtbar
  „Wartet auf Netz“, mit „Nicht senden“; hinaus geht es von selbst bei
  `online`, beim Zurückkommen in die Seite und beim nächsten Öffnen. Jede
  Sendung hat eine gewürfelte Nummer, dieselbe Nummer zählt nur einmal – auch
  wenn die Bestätigung des Servers unterwegs verloren ging.
- **„Antworten ändern“** nach dem Danke schickt eine neue Sendung; es gilt die
  neueste.

**Warum hier und nicht in einem eigenen Repo:** Tobi hat am 30.12.2026 „Im Repo
Apps“ gewählt – dafür musste er nichts anlegen. Die Übersicht merkt davon
nichts: `frage/` steht nicht in `SHELL`, hat seine eigene Fassung (`f1`, `f2`,
…) und seinen eigenen Worker. Der gilt nur für `/Apps/frage/`; für alles andere
unter `/Apps/` bleibt `sw.js` zuständig (der Worker mit dem längeren
Geltungsbereich gewinnt). Beide räumen nur ihre eigenen Vorräte weg.

**So geht es (Claude, über den Connector):**

```sql
-- Anlegen: gibt den Code zurück. Der Link ist …/Apps/frage/#CODE
select fragebogen_anlegen('Titel', '{
  "von": "Tobi",
  "einleitung": "Worum es geht.",
  "hinweis": "Deine Antworten sieht nur …",
  "danke": "Danke!",
  "fragen": [
    {"id": "a", "art": "wahl", "frage": "…?", "hilfe": "kleiner Satz darunter",
     "wahl": [{"w": "ja", "text": "Ja"}, {"w": "nein", "text": "Nein"}]},
    {"id": "b", "art": "zahl", "frage": "…?", "min": 1, "max": 99, "einheit": "Jahre",
     "wenn": {"a": ["ja"]}},
    {"id": "c", "art": "text", "frage": "…?", "freiwillig": true}
  ]
}'::jsonb);

-- Lesen
select f.titel, a.eingegangen, a.antworten
  from fragebogen_antwort a join fragebogen f on f.id = a.fragebogen
 order by a.eingegangen desc;

-- Schließen, oder löschen samt Antworten
update fragebogen set aktiv = false where titel = '…';
delete from fragebogen where titel = '…';
```

`wenn` zeigt eine Frage nur, wenn eine andere so beantwortet ist; abgeschickt
wird nur, was zu sehen und beantwortet ist. `von` ist der Name, an den sich
jemand wenden soll, wenn der Bogen geschlossen oder voll ist.

**Geprüft:** `tests/test-frage.mjs` – Dateien, Worker und SQL ohne Browser,
dann im Browser mit gespieltem Supabase: kein Code im Link, Fragen als Text
(nie HTML), `wenn`-Fragen, offene Fragen, Entwurf nach neu Laden, Danke,
„Antworten ändern“, ohne Netz abgeschickt (auch mit verlorener Bestätigung:
fünf Versuche, eine Nummer, einmal angekommen), „Nicht senden“, Server kaputt,
abgelehnt, voll, geschlossen, zum ersten Öffnen ohne Netz, wieder geöffnet bei
ausgeschaltetem Server. In der Datenbank am 30.12.2026 als Rolle `anon`
nachgestellt: Laden und Abschicken gehen, dieselbe Nummer zählt einmal, die
vierte Sendung auf einen Bogen mit `hoechstens = 3` ist „voll“, eine fremde
Frage und ein verschachtelter Wert werden abgelehnt, die Tabellen und
`fragebogen_anlegen` sind gesperrt.
Danach live mit einem Probe-Bogen durchgeklickt
(GitHub Pages → Supabase): geladen, Folgefrage erschienen, abgeschickt, die
Zeile stand in `fragebogen_antwort`; der Probe-Bogen ist wieder gelöscht.

## Tutto: „gegen Bots“ statt „Training“ (a18, 30.12.2026)

Seit Tutto t4 kann man allein gegen ein bis drei Bots in drei Stufen spielen,
und in der App heißt das „Gegen Bots“, nicht mehr „Training“. **Vorher (a17)**
stand auf der Karte weiter „Training“. **Jetzt** stehen hier dieselben Worte
wie dort: „1 Spiel gegen Bots (1 gewonnen)“, als Ort „gegen Bots“ und unter
dem Besuch „Spiel gegen Bots beendet: gewonnen · 6.000 : 2.000 · 7 Runden ·
Stufe Mittel“ (gegen mehrere: „Platz 3 von 4 · 2.300 Punkte · gegen 3 Bots …“).
Stufe und Platz baut Tutto in den fertigen Text; an Tabellen und SQL ändert
sich nichts, dort heißt es weiter `training`. Das Tutorial zählt nicht als
Spiel. Geprüft in `tests/test-apps.mjs`.

## Tutto (a17, 30.12.2026)

> Tobi, 30.12.2026: *„Lass den Coach nur bei mir einbauen, nicht bei den
> anderen. Außerdem will ich die Nutzung im Detail unter meine Apps sehen
> können“*

**Vorher (a16):** Tutto – das Würfelspiel für die Familie, Repo
Finanzdienste/Tutto, seit 30.12.2026 live – kam hier nicht vor, und die App
meldete nichts.

**Jetzt hat Tutto eine Karte**, und die App meldet ab Fassung t3 in zwei
Stufen (dort `js/melden.js`, SQL in `supabase/tutto.sql`, Abschnitt
„Nutzung“):

- **Ohne Namen, von jedem Gerät:** je Tag, auf wie vielen Geräten Tutto offen
  war und wie viele Spiele gegen Bots und Partien am Tisch zu Ende gingen
  (`tutto_tage`). Keine Kennung, kein Name.
- **Mit Namen, nur nach „Okay“:** Tutto fragt jeden einmal „Darf Tobi sehen,
  wie du spielst?“ – „Okay“ oder „Lieber nicht“, später auf der Startseite
  unter „Was Tobi sieht“. Erst nach „Okay“ kommen Name, Zeitpunkte mit Ort
  (Startseite, Lobby, Tisch, Training; je zwei Minuten eine Zeile) und was
  passiert: Tisch aufgemacht, dazugesetzt, Partie gestartet, Partie beendet
  (eigener Platz, eigene Punkte), Training beendet, als App installiert.
  „Lieber nicht“ löscht auch, was schon da war. Nie: einzelne Würfe, Namen
  oder Punkte der anderen am Tisch, der Code eines Tischs.

**Warum eine Frage und nicht bloß ein Hinweis:** dieselbe Abwägung wie bei
Sachen a16 und Uwes Essen (a5) – mitzuschreiben, wann jemand wie lange spielt
und wie seine Partien ausgehen, geht über „die App wird benutzt“ hinaus, und
hier gilt: Werte und Einträge Dritter nur, wo sie zugestimmt haben. Tobis
eigene Geräte fragt Tutto nicht.

**Auf der Karte:**
- Kästchen und „zuletzt“ zählen auch die Tage ohne Namen mit: Man sieht, dass
  gespielt wird, auch wenn niemand „Okay“ gesagt hat. Dann steht dort „Mit
  Namen ist noch niemand da.“ statt einer Liste.
- Eine Zeile ohne Namen: „Alle Geräte zusammen, ohne Namen – in 14 Tagen: an
  3 Tagen geöffnet (höchstens 4 Geräte am Tag) · 2 Partien am Tisch ·
  3 Trainings“.
- Je Person, die „Okay“ gesagt hat (und Tobi selbst): „zuletzt um 18:26 ·
  1 Partie am Tisch (1 gewonnen) in 14 Tagen · als App installiert · Fassung
  t3“, darunter zugeklappt **„Spielzeiten von …“** wie bei Saga: Überblick
  („In 14 Tagen: 2 Besuche an 2 Tagen, zusammen 27 Min. offen“, „Zu Ende
  gespielt: …“), der Streifen 0–24 Uhr, je Tag die Besuche („18:00–18:26 ·
  26 Min. offen · Lobby, am Tisch, Training“) und unter jedem Besuch, was
  passiert ist („18:20 Partie beendet: gewonnen · 6.200 Punkte · 3 am Tisch,
  davon 1 Bot · 14 Runden“). Auf Tobis Geräten steht beim Training dabei, wie
  viele Entscheidungen der Coach optimal fand.
- Ein Gerät ohne Namen in der App heißt „Gerät 3F2A“ (vier Zeichen einer
  Prüfsumme der Kennung, nie die Kennung); Tobis eigenes heißt dann „Tobi“.
- Die Texte der Ereignisse (`mehr`) baut Tutto selbst; hier stehen sie als
  Text (`esc()`), ein unbekanntes Ereignis oder ein unbekannter Ort steht
  nirgends.

`apps_uebersicht` schickt dafür `tutto` (Geräte), `tutto_zeiten` (die neuesten
3000 Zeilen aus 60 Tagen), `tutto_tun` (die neuesten 1000) und `tutto_tage`.
`js/modell.js` gibt Zeiten und Ereignisse an `uhrzeiten(…, 'tutto')`
(`js/uhrzeiten.js`: `orteText()`, `tuttoZahlen()`, `tunText()`). Die Tabellen
gehören Tutto; hier wird nur gelesen.

**Woran Tutto Tobis Geräte erkennt:** daran, dass im Speicher des Browsers
`apps.pass.v1` liegt – also daran, dass er hier angemeldet ist. Beide Apps
liegen unter finanzdienste.github.io und teilen sich den Speicher. Tutto sieht
nur nach, ob der Eintrag da ist; den Wert liest es nicht. Nur dort gibt es in
Tutto den Coach, und nur dort fragt Tutto nicht. Folgen: „Abmelden“ hier
nimmt in Tutto den Coach weg, und wer den Schlüssel umbenennt, muss in Tutto
`TOBIS_ZEICHEN` (`js/app.js`) nachziehen.

**Datenbank:** Migration `tutto_nutzung` (aus dem Repo Tutto: fünf Tabellen
mit RLS, `tutto_melden`, `tutto_vergessen`, `tutto_zaehlen`, Trigger
`tutto_partie`) und `meine_apps_a17_tutto` (`apps_wer`, `apps_uebersicht`).

**Geprüft:** `tests/test-apps.mjs` (Node: Kästchen mit und ohne Namen, Zeile
je Person, Zahlen ohne Namen nur aus den 14 Tagen, Besuche mit Ort,
Ereignisse, Unbekanntes und Kaputtes, die Karte ganz ohne „Okay“, SQL, der
Name des Schlüssels; Browser: Pille, Kästchen, „Spielzeiten von …“, die
Zeilen unter dem Besuch, ein Name mit HTML bleibt Text, der Satz unten) –
gegen a16 rot. Die App-Seite: `tests/test-melden.mjs` und `tests/test-sql.mjs`
im Repo Tutto.

**Live (30.12.2026):** Beide Migrationen eingespielt. Vorher stimmten
`apps_wer` und `apps_uebersicht` auf dem Server mit dem Repo überein (a16),
die Änderung fügt nur hinzu; danach haben beide dieselben Prüfsummen wie in
der Datei. Ausführen darf `anon` nur `apps_uebersicht`, ein falsches Passwort
bekommt weiter „nope“. Die vier neuen Abfragen liefen auf dem Server gegen
zwei Probegeräte aus der Live-Prüfung von Tutto (danach gelöscht), und ihre
Antwort ging ohne Fehler durch `auswerten()`. Die ausgelieferte Seite an der
Live-Adresse: `sw.js` und `js/app.js` mit a17, Vorrat `meineapps-a17`, und –
die Anfragen an die Datenbank im Browser abgefangen und mit erfundenen Zahlen
beantwortet – die Karte Tutto mit Zeile je Person, Zahlen ohne Namen und
aufgeklappten „Spielzeiten von …“ (14 Punkte, kein Fehler). Mit echten Daten
kann nur Tobi nachsehen: Dafür braucht es das Passwort.

## Was Marielle in der Sachen-App macht (a16, 25.12.2026)

> Tobi, 25.12.2026 (mit einem Bild von „Uhrzeiten von Marielle“): *„Kann man
> nicht machen dass ich genau sehen kann was sie so macht?“*

**Vorher (a15):** nur, wann die Sachen-App offen war und wie lange. Was sie
eingetragen hat, zeigt das Boxenstopp-Dashboard („Eingetragenes ansehen“,
a14) – aber nicht, wann sie was angesehen oder geändert hat.

**Jetzt fragt die Sachen-App einmal** (Boxenstopp `sachen/tun.js`, Sachen
v29): „Darf Tobi sehen, was du hier machst?“ – mit „Okay“ und „Lieber
nicht“, später unten auf der Seite unter „Was Tobi sieht“. Sie wurde vorher
nur informiert, dass Tobi die Uhrzeiten sieht; jede Bewegung in ihren Listen
mitzuschreiben geht deutlich weiter als das, darum eine Frage statt eines
Hinweises (wie bei Uwes Essen, a5). Erst nach „Okay“ schickt die App an
`sachen_tun_melden`:
- wohin sie geht: alle Listen, eine Liste, eine Sache (mit Liste), eine
  Marke, ein Tag oder ein Laden;
- was sie anlegt, ändert oder löscht – Listen und Sachen mit Namen, bei
  „geändert“ nur welche Felder („Notiz, Foto“), nie deren Inhalt;
- nie den Text einer Notiz und nie, wonach sie sucht.

Ohne Netz bleibt es auf dem Gerät und geht mit `online`, beim Zurückkommen
und beim nächsten Start hinaus; jede Zeile hat eine zufällige Nummer, die
Tabelle `sachen_tun` nimmt jede je Gerät nur einmal (gelöscht nach 60 Tagen).
„Lieber nicht“ nach einem „Okay“ ruft `sachen_tun_loeschen` mit der Kennung
des Geräts auf – dann ist auch weg, was Tobi schon hatte. Tobi selbst fragt
die App nicht.

**Auf der Karte:** `apps_uebersicht` schickt `sachen_tun` (60 Tage, die
neuesten 3000). `js/modell.js` gibt sie mit `sachen_zeiten` zusammen an
`uhrzeiten(…, 'sachen')` – sie zählen wie Zeitpunkte. Wer schon etwas
geschickt hat, steht zugeklappt als „Was Marielle macht“: der Überblick mit
Änderungen („In 14 Tagen: 3 Besuche an 2 Tagen, zusammen 12 Min. offen,
4 Änderungen“), je Tag „2 Besuche · 12 Min. offen · 4 Änderungen“, und unter
jedem Besuch die Zeilen mit Uhrzeit („18:02 Liste „Schuhe“ geöffnet“,
„18:05 „Rote Stiefel“ geändert: Notiz, Foto“, „18:06 neu: „Lederjacke“ ·
Jacken“). Was zweimal hintereinander gleich ist, steht einmal; mehr als 40
Zeilen je Besuch: „+ N weitere“ (`tunText()`, `tunZeilen()` in
`js/uhrzeiten.js`). Ohne `sachen_tun` bleibt es bei „Uhrzeiten von …“ mit dem
Satz, dass es mehr gibt, sobald die Person „Okay“ gesagt hat. Namen stehen
als Text da (`esc()`).

**Datenbank:** Migration `meine_apps_a16_sachen_tun` (Tabelle `sachen_tun`
mit RLS, `sachen_tun_melden`, `sachen_tun_loeschen`, `apps_uebersicht`).

**Geprüft:** `tests/test-apps.mjs` (Node: Zeilen, Doppeltes, Unbekanntes,
„+ N weitere“, Überblick, SQL; Browser: „Was Marielle macht“, die Zeilen
unter dem Besuch, ein Name mit HTML bleibt Text, der Satz bei Amy) – gegen
a15 rot. Die App-Seite in Boxenstopp: `tests/test-sachen-tun.mjs`.

## Wann die Sachen-App offen ist (a15, 21.12.2026)

> Tobi, 21.12.2026 (mit einem Bild der leeren Karte Sachen): *„Marielle war
> drin aber hier wirds nicht angezeigt“*

**Warum nichts da stand:** Die Karte kannte nur Änderungen, und die meldet
Boxenstopp auf Tobis Handy – nur, solange es dort offen ist. Das war zuletzt
am 20.12. um 17:56. Wer die Sachen-App nur öffnet, tauchte nie auf.

**Jetzt meldet die Sachen-App selbst** (Boxenstopp `sachen/lebenszeichen.js`,
Sachen v27): beim Öffnen, beim Zurückkommen und alle zwei Minuten, solange sie
vorn ist. Sie schickt eine zufällige Kennung des Geräts, den Namen klein
(„marielle“) und die Zeiten an `sachen_lebenszeichen` – nie, was in den Listen
steht. Ohne Netz merkt sie sich die Zeiten und schickt sie nach; die Tabelle
`sachen_nutzung` nimmt je Gerät und zwei Minuten eine Zeile, also nichts
doppelt, und nur Zeiten der letzten 30 Tage (gelöscht nach 120 Tagen). Über
den Listen steht für Amy und Marielle: „… und in seiner Übersicht, wann die
Sachen-App offen ist“.

**Auf der Karte:** `apps_uebersicht` schickt `sachen_zeiten` (60 Tage, Namen
mit großem Anfangsbuchstaben). Je Person in der Zeile „zuletzt um 18:12“, die
Änderungen wie bisher und „Eingetragenes ansehen“ (jetzt auch für wen, der
nur geöffnet hat). Darunter zugeklappt „Uhrzeiten von Marielle“ wie bei Frag
mal: Überblick („In 14 Tagen: 2 Besuche an 2 Tagen, zusammen 12 Min.
offen“), die 24 Kästchen und je Tag die Besuche („18:00–18:12 · 12 Min.
offen“, ein einzelner Zeitpunkt „kurz geöffnet“; `art = 'sachen'` in
`js/uhrzeiten.js`). Der Hinweis auf einen alten Stand heißt auf dieser Karte
jetzt „Änderungen zuletzt abgeglichen …“, denn die Uhrzeiten hängen nicht
mehr an Tobis Boxenstopp.

**Datenbank:** Migration `meine_apps_a15_sachen_nutzung`; die Funktionen in
der Datenbank stimmen mit `tools/apps-uebersicht.sql` überein (Prüfsummen von
`apps_uebersicht` und `sachen_lebenszeichen`, 21.12.).

Geprüft in `tests/test-apps.mjs` (a15, rot gegen a14) und in Boxenstopp in
`tests/test-sachen-lebenszeichen.mjs` (ohne Netz gemerkt und nachgeschickt,
nichts doppelt).

## Eingetragenes ansehen (a14, 20.12.2026)

> Tobi, 20.12.2026: *„Auch bei marielles Sachen app will ich genau sehen
> können was sie alles eingetragen hat“*

**Vorher:** Die Karte Sachen sagte nur, wer wann wie viel geändert hat.

**Jetzt:** Je Person steht dort **Eingetragenes ansehen**. Der Link öffnet
Boxenstopp auf deinem Handy mit `#dashboard=<Name>` (Boxenstopp v114/v115),
und das Dashboard geht gleich im Reiter dieser Person auf: alle ihre Sachen
mit Foto, Marke, Tags und Notiz, darunter ihre letzten Sitzungen mit dem, was
dazukam oder sich änderte.

**Warum ein Link und keine Kopie:** Die Sachen liegen in den privaten Repos
(Amys in Boxenstopp-Daten, Marielles in ihrem eigenen); lesen kann sie nur
Boxenstopp auf deinem Handy, mit den Schlüsseln dort. Marielle und Amy hat
Boxenstopp gesagt, dass du sie in deinem Dashboard siehst – eine Kopie in
Supabase hätte ihnen niemand gesagt, und Fotos und Sitzungen gäbe es dort
nicht.

Geprüft in `tests/test-apps.mjs` (a14) und in Boxenstopp in
`tests/test-gaeste.mjs` (der Link öffnet ihren Reiter, auch ohne Netz).

## Sachen (a13, 20.12.2026)

> Tobi, 20.12.2026: *„Lass mal Sachen und Listen noch ergänzen“*

Gemeint ist die Sachen-App („Sachen – Amys Listen“,
<https://finanzdienste.github.io/Boxenstopp/sachen/>), die Amy und Marielle
als eigene App auf dem Handy haben.

**Vorher:** Die Sachen-App hatte keine Karte. Was jemand dort änderte, zählte
Boxenstopp bei der Liste mit – auf der Karte Boxenstopp waren es bei Amy also
Listen- und Sachen-Änderungen zusammen.

**Jetzt:** Eine eigene Karte **Sachen**, etwa „Amy · heute · an 2 von 14
Tagen · 5 Änderungen in 14 Tagen“ oder „Marielle · vor 4 Tagen · eigene
Sachen“, mit Link und Symbol der Sachen-App. Auf der Karte Boxenstopp stehen
nur noch die Listen.

**Woher:** Wie bei Boxenstopp (a7, unten) aus den Commits auf deinem Handy:
- Boxenstopp v113 schickt die Commits an `sachen.json` für sich, als Liste
  „sachen:haupt“ bzw. „sachen:gast:<Name>“ in `boxenstopp_aktiv` – die
  Datenbank brauchte dafür nichts Neues.
- Weil dein Handy jedes Mal die letzten 31 Tage neu schickt, sind diese Tage
  nach dem ersten Lauf von v113 auch rückwirkend getrennt.
- Öffnen allein sieht man nicht, nur Ändern. Bis die erste Meldung von v113
  da ist, steht: „Noch keine Änderung angekommen …“.
- Ist der Stand älter als zwei Tage, steht derselbe Hinweis wie bei
  Boxenstopp: „Sachen zuletzt abgeglichen am …“.

Geprüft in `tests/test-apps.mjs` (Abschnitt a13): Amy und Marielle auf der
Karte Sachen, ihre Tage nicht mehr bei Boxenstopp, der leere Fall, der
Hinweis bei altem Stand, die Karte im Browser. In Boxenstopp:
`tests/test-aktiv.mjs`.

## Seite und Code aus einer Fassung (a19, 30.12.2026)

> Claude, 30.12.2026, nach Tutto t6: *„‚Meine Apps‘ holt Updates noch auf
> dieselbe anfällige Art, deine anderen Apps vermutlich auch. Soll ich das
> dort auch beheben?“* – Tobi: *„Jo“*

**Vorher:** Der Worker holte die Seite frisch vom Netz, den Code aber aus
seinem Vorrat. Beim ersten Öffnen nach einem Update lief also die neue Seite
mit dem alten Code, bis der neue Worker übernahm und die App neu lud. Hieß in
der neuen Seite etwas anders, das der alte Code beim Start braucht, brach er
ab, bevor er überhaupt auf den neuen Worker hörte: Die App blieb stehen, bis
man sie ein zweites Mal öffnete. In Tutto ist genau das passiert (t4). Hier
nachgestellt mit einem umbenannten `#inhalt`: „Lädt …“ und sonst nichts.

**Jetzt** kommt beides immer aus derselben Fassung:

- **`sw.js` liefert auch die Seite aus dem Vorrat.** Die App geht dadurch auch
  bei schlechtem Netz sofort auf. Neue Fassungen kommen wie bisher von
  selbst: Der Browser sieht beim Öffnen nach, der neue Worker richtet sich im
  Hintergrund ein, die Seite lädt einmal neu.
- **Eingerichtet wird nur eine ganze Fassung** (`fuellen()`): erst alles holen,
  dann prüfen, dass Seite und Code zu `VERSION` gehören, dann ablegen. Läuft
  die Auslieferung noch, bleibt die alte Fassung.
- **Fehlt die Seite im Vorrat, füllt er sich neu.** Eine andere App unter
  derselben Adresse kann ihn weggeräumt haben, oder der Browser brauchte
  Platz. a19 sah nur nach, ob es ihn gibt – war er leer wieder da, weil eben
  noch eine Anfrage unterwegs war, blieb er leer. Behoben in a20, eine Stunde
  später: In Boxenstopp war der Test ab und
  zu rot.
- **Handys mit einem Worker bis a18** bekommen die neue Seite noch von dem
  alten Worker. Das Skript ganz oben in `index.html` merkt das (im Vorrat
  liegt noch eine ältere Fassung) und zeigt die alte Seite, die zum alten Code
  gehört, bis der neue Worker übernimmt. Es muss stehen bleiben: Wer die App
  lange nicht geöffnet hat, kommt mit einem alten Worker zurück.
- **Sicherheitsnetz:** Läuft eine Fassung gar nicht an, lädt die Seite von
  selbst neu, sobald die nächste da ist. Läuft sie, entscheidet die App selbst
  (nicht, während jemand das Passwort tippt).

Die Fassung steht damit an drei Stellen: `VERSION` in `sw.js`, `FASSUNG` in
`js/app.js` und oben in `index.html`. Der Fragebogen (`frage/`) ist nicht
betroffen: Sein Worker holt Seite und Code beide zuerst vom Netz.

Test: `tests/test-update.mjs` spielt Updates mit echtem Worker – von einem
Worker alter Bauart, von a19 auf die nächste Fassung, eine halbe Auslieferung,
ein weggeräumter Vorrat, ohne Netz, eine Fassung, die nicht anläuft. Gegen a18
rot. `tests/update-probe.mjs` ist in allen Repos dieselbe Datei.

## Neue Fassung kommt von selbst (a12, 18.12.2026)

> Tobi, 18.12.2026, kurz nach a11: *„Ich seh noch nichts in der Master
> übersicht“*

**Ursache:** Die installierte App blieb auf dem Handy im Speicher. Holte Tobi
sie nur nach vorn, lud nichts neu, und der Browser sah nicht nach einer
neuen Fassung. Und auch beim echten Neuöffnen kamen die Module noch aus dem
alten Vorrat (der Worker liefert sie aus dem Vorrat); die neue Fassung stand
erst beim übernächsten Öffnen da. So zeigte die App weiter a10, ohne die
Saga-Karte.

**Jetzt** (`js/app.js`, unten, wie Mahlzeit v23 im Repo Workout): beim
Zurückkommen in die App und wenn das Netz wiederkommt sieht sie selbst nach
einer neuen Fassung, höchstens alle zehn Minuten. Übernimmt ein neuer Worker,
lädt die Seite einmal neu – nur nicht, während jemand das Passwort tippt.

**Einmal noch von Hand:** Wer noch a10 oder a11 hat, hat diesen Code noch
nicht. Dort die App einmal ganz schließen (aus den offenen Apps wegwischen)
und zweimal öffnen; danach kommt jede Fassung von selbst.

Test: `tests/test-apps.mjs`, am Ende („zurück in der App: die neue Fassung
kommt von selbst“ auf einer Kopie mit eigenem Server; „beim Tippen des
Passworts lädt nichts neu“). Gegen a11 rot.

## Saga der Schildmaid (a11, 18.12.2026)

> Tobi, 18.12.2026: *„Ich will das Wikinger Spiel, also obs genutzt wird usw
> auch in der Master Übersicht haben“*

**Vorher** fehlte das Spiel (https://finanzdienste.github.io/Saga/, Repo
Finanzdienste/Saga) in der Übersicht ganz.

**Was das Spiel schon schickt:** Seit Version 5 gleicht es seinen Spielstand
über `saga_speichern` mit Supabase ab (`saga_spielstaende`, im Repo Saga
`supabase/saga_spielstaende.sql`): beim Spielen alle 25 Sekunden, beim
Pausieren und nach jeder Aufgabe. Ein Code verbindet die Geräte einer
Spielerin, darum ist ein Code eine Person, nicht ein Gerät. Die Tabelle kennt
aber nur den letzten Stand.

**Jetzt:**
- Ein Trigger auf `saga_spielstaende` merkt sich je Spielstand und zwei
  Minuten eine Zeile in `saga_nutzung`: Uhrzeit, Spielzeit (`stats.time`),
  Kapitel, Aufgabe – mehr nicht. Er fängt jeden eigenen Fehler ab, damit das
  Speichern im Spiel immer durchgeht. Älter als 120 Tage fällt weg.
- `apps_uebersicht` schickt `saga` (je Spielstand: wie weit, Spielzeit,
  Version, Name der Heldin – nicht der ganze Stand) und `saga_zeiten`.
- Die Karte **Saga der Schildmaid**: in der Zeile „zuletzt um 18:14 ·
  Kapitel 2 von 5 (Jugend), Aufgabe 3 · 42 Min. gespielt · Version 7“;
  zugeklappt „Spielzeiten von Amy“ wie die Uhrzeiten in Frag mal, nur mit
  „In 14 Tagen: 2-mal gespielt an 2 Tagen, zusammen 34 Min.“ und je Besuch
  „18:00–18:14 · 14 Min. gespielt · Kapitel 2: Aufgabe 1 → 3“
  (`uhrzeiten(…, 'saga')` in `js/uhrzeiten.js`, `sagaStand()` in
  `js/modell.js`).
- **Gespielte Zeit** eines Besuchs: um wie viel die Spielzeit des Spielstands
  seit dem Abgleich davor gewachsen ist – so zählt auch, was ohne Netz
  gespielt und später abgeglichen wurde. Eine neu begonnene Saga zählt ab 0.
  Vor dem allerersten Abgleich ist nichts bekannt.
- **Namen:** ohne Eintrag heißt ein Spielstand „Spielstand 3F2A“ (die ersten
  vier Zeichen der Prüfsumme des Codes, nie der Code). Wem er gehört, steht
  in `saga_name` – eingetragen über eine Abfrage nach diesen vier Zeichen
  (`tools/apps-uebersicht.sql`), Codes und Prüfsummen nie im Repo.
- **Amy weiß es:** Saga Version 7 schreibt im Fenster „Auf allen Geräten
  spielen“: „Tobi sieht in seiner Übersicht, wann und wie weit gespielt wird.“
  Gefragt wird sie nicht – es sind Zeitpunkte und Fortschritt, wie bei Frag
  mal (a10).

**Am 18.12.** lag beim Einbauen noch kein Spielstand auf dem Server – bis
dahin hatte niemand das Spiel ab Version 5 mit Netz gespielt (die Karte zeigt
dann „noch nie“ mit Erklärung). Um 07:58 kam der erste an, noch mit Version 6:
„Spielstand 1705“, Heldin „Amy die Unbeugsame“ (einer der Vorschläge des
Spiels), Kapitel 1, 3 Minuten. Damit war auch der Trigger live geprüft. Tobi:
*„Ja das war amy“* – seitdem steht dort „Amy“ (Eintrag in `saga_name` über
die Abfrage nach den vier Zeichen, wie oben).

Test: `tests/test-apps.mjs`, Abschnitt „Saga der Schildmaid (Meine Apps
a11)“ (Spielzeit ab dem Abgleich davor, neue Saga, Kaputtes; im Browser
Zeile, zugeklappte Spielzeiten, Name der Heldin als Text). Das SQL ist am
18.12. eingespielt (Migration `meine_apps_a11_saga`), die Funktionen stimmen
mit der Datei überein.

## Uhrzeiten in Frag mal (a10, 17.12.2026)

> Tobi, 17.12.2026: *„ich will sehen können zu welchen Uhrzeiten Amy die KI
> app nutzt“*

**Vorher** kannte die Übersicht bei Frag mal nur den Tag der letzten
Anmeldung (`auth.sessions`) und die Tage, an denen Claude geantwortet hat
(`fragmal_kosten`) – keine Uhrzeit.

**Jetzt** schreibt die Funktion `amy-chat` (Repo Finanzdienste/Amy, PR #19,
am 17.12. eingespielt) je angemeldeter Anfrage eine Zeile in
`fragmal_nutzung`: Zeit, Nutzer und Art – „offen“ (die App fragt beim Start
und beim Zurückkommen ihr Guthaben ab) oder „frage“. Kein Text, kein Modell,
keine Datei. `apps_uebersicht` schickt die Zeilen der letzten 60 Tage als
`fragmal_zeiten`; `js/uhrzeiten.js` macht daraus je Person:

- in der Zeile „zuletzt um 18:02“ (oder „zuletzt am 15.12. um 20:30“),
- zugeklappt „Uhrzeiten von Amy“: oben „Zuletzt heute um …“, „In 14 Tagen:
  5 Besuche an 4 Tagen, 4 Fragen“ und „Nach Tageszeit: abends 2 · …“
  (morgens ab 5, mittags ab 11, nachmittags ab 14, abends ab 18, nachts ab
  23 Uhr), darunter ein Streifen mit 24 Kästchen für die Stunden – je
  dunkler, an desto mehr der letzten 14 Tage –, dann je Tag die Besuche
  („12:54–13:20 · 2 Fragen“, „18:02 · nur geöffnet“), ältere Tage
  zugeklappt.

Ein **Besuch** ist, was am selben Tag weniger als 30 Minuten auseinanderliegt
(`PAUSE_MIN`). Das Ende eines Besuchs ist die letzte Anfrage, nicht das
Schließen der App – das sieht der Server nicht.

**„Eigentlich hat sie die app eben benutzt“ (Tobi, 29.12.2026):** Auf der
Karte stand „zuletzt am 27.12. um 14:43“. Die Übersicht war nicht veraltet –
bei Supabase war in 24 Stunden keine Anfrage von Frag mal angekommen. „Beim
Zurückkommen“ (oben) stand zwar da, war in Frag mal aber nie gebaut: Die App
meldete sich nur beim Laden der Seite, nach einer Antwort und in den
Einstellungen. Hält das Handy sie im Speicher und wird nur gelesen oder
getippt, kam nichts. Behoben in Frag mal, nicht hier (Repo Finanzdienste/Amy,
PR #27, Fassung 23): Meldung auch beim Zurückkommen und alle fünf Minuten,
solange die App vorn ist und benutzt wird; ohne Netz gemerkt und mit ihrer
Uhrzeit nachgetragen. Mehr Zeilen ändern hier nichts – sie fallen in
denselben Besuch. Steht bei einer Person wieder ein alter Stand: zuerst in
`fragmal_nutzung` und im Protokoll der Funktion `amy-chat` nachsehen, ob
überhaupt etwas ankam.

**Namen statt „Konto 1/2“:** Tabelle `fragmal_name` (Nutzer → Name), am 17.12.
mit Amy und Tobi gefüllt. Die Nutzer-IDs stehen nur in der Datenbank, nie
hier (der Test prüft, dass im SQL keine steht); ein neues Konto ohne Eintrag
heißt weiter „Konto 3“.

**Amy weiß es:** Frag mal zeigt ihr einmal die Neuigkeit „Gut zu wissen: Tobi
sieht die Uhrzeiten“ und in den Einstellungen unter Konto: „Tobi sieht in
seiner Übersicht, zu welchen Uhrzeiten du Frag mal öffnest und etwas fragst –
nicht, was du schreibst oder was Claude antwortet.“ Gefragt wird sie nicht
(anders als Uwe und Body Check, wo Inhalte geteilt werden) – es sind nur
Zeitpunkte, wie bei Boxenstopp (a7).

Test: `tests/test-apps.mjs` (Rechnen mit erfundenen Zeiten in Winter- und
Sommerzeit, Mitternacht, Pausen; im Browser die zugeklappte Liste, 24
Kästchen, Namen als Text). In Frag mal: `tests/funktion.test.mjs` („Nutzung:
Öffnen und Fragen werden mit Uhrzeit gemerkt …“).

## Die Wette mit Uwe (a9, 13.12.2026)

Tobi, 12.12.2026: „Kann man nicht iwie machen Uwe überweist mir 200€ und für
jeden Tag an dem er gewisse Ziele erreicht hat überweis Ich ihm 10€ zurück
oder so?“ – „Kannst ihm den Vorschlag ja als Pop up einspielen und er klickt
ja oder nein“.

Mahlzeit v35 fragt Uwe in einem Fenster (Regeln im Mahlzeit-README „Die
Wette mit Tobi“: 200 €, 10 € je Tag mit 5 Portionen Obst/Gemüse und 10.000
Schritten, 28 Tage). Seine Antwort, die geschafften Tage und der Betrag
kommen über `mahlzeit_wette` in `mahlzeit_lesen` (Feld `wette`). In der
Karte Mahlzeit steht dann eine Zeile (`wetteZeile()` in `js/modell.js`):
„Uwe hat Nein gesagt“, vor dem Start „er überweist dir 200 €, los geht’s am
…“, während „💶 Wette mit Uwe: Tag N von 28 · k Tage geschafft (zuletzt …) –
bisher X € an ihn zurück.“, am Ende „… X € an ihn zurück, Y € bleiben bei
dir.“ Überweisen müsst ihr selbst. Test: `tests/test-apps.mjs`.

## Als App aufs Handy, ohne Startbildschirm (a6)

> Tobi, 26.11.2026: *„Ich will die Master Übersicht als App auf mein Handy
> downloaden aber nicht aufm startbildschirm haben“*

**Vorher (bis a5):** Die Seite lag unter `/Workout/apps/` im Repo Workout.
Android zählt aber alles unter der Adresse einer installierten App zu dieser
App. Die Workout-App ist auf Tobis Handy installiert, also hätte Chrome nur
„bereits installiert“ gemeldet. So war es schon bei Freizeit
(`/Workout/freizeit/`), die deshalb ein eigenes Repo bekam.

**Jetzt:**
- **Eigene Adresse:** Die Seite hat ein eigenes Repo und die Adresse `/Apps/`
  (Manifest-`id` `/Apps/`).
- **Weiterleitung:** `/Workout/apps/` leitet hierher weiter (samt `#…`) und
  meldet dabei den alten Service Worker ab.
- **Passwort und Stand gehen mit:** Sie liegen im `localStorage` von
  finanzdienste.github.io, und den teilen sich beide Adressen.

**Installieren ohne Symbol auf dem Startbildschirm** (Samsung, Chrome):
1. Startbildschirm lange drücken → **Einstellungen** → **Neue Apps zum
   Startbildschirm hinzufügen** aus.
2. Die Adresse in Chrome öffnen → **⋮** → **App installieren**.
3. Kommt trotzdem ein Symbol: lange drücken → **Entfernen** (nicht
   „Deinstallieren“).

Die App bleibt in der App-Übersicht (vom Startbildschirm nach oben wischen).

## Uwes Blutdruck (a8)

> Tobi, 1.12.2026: *„Ja, Blutdruck auch in Meine Apps“*

**Vorher:** Mahlzeit v20 bekam den Blutdruck (oben, unten, Puls), aber er
blieb auf Uwes Handy: Die Tabelle `mahlzeit_werte` nahm nur Gewicht,
Blutzucker, HbA1c, Schlaf und Schritte an, und diese Übersicht kannte nur
die fünf.

**Jetzt:** Unter „Werte von Uwe“ steht auch der Blutdruck.
- **Oben:** die letzte Messung, etwa „Blutdruck am 1.12.: 131/82 um 07:20 ·
  Puls 68 · 2 Messungen“.
- **Je Tag:** jede Messung mit Uhrzeit, nach dem Blutzucker.
- **Bewertet wird nichts** – wie bei den anderen Werten: keine Farbe, kein
  „zu hoch“.
- Ein Blutdruck ohne unteren Wert erscheint nicht.

**Der Weg:** Mahlzeit v21 schickt die Art `druck` mit (`wert` oben, `dia`
unten, `puls`); in der App steht jetzt bei Uwe, dass der Blutdruck an Tobi
geht. Die Datenbank hat dafür zwei Spalten und die neue Art bekommen
(`mahlzeit/supabase/werte.sql` im Repo Workout, eingespielt am 1.12.), und
`mahlzeit_lesen` gibt `dia` und `puls` mit aus
([`tools/apps-uebersicht.sql`](tools/apps-uebersicht.sql)). Gelesen wird in
`js/werte.js` (`wertText()`).

**Medikamente und Ärzte** (auch neu in Mahlzeit v20) kommen hier nicht an:
Sie bleiben auf Uwes Handy.

Geprüft in `tests/test-apps.mjs`:
- Blutdruck im Überblick und je Tag, mit und ohne Puls
- ohne unteren Wert nichts, kein „undefined“
- `mahlzeit_lesen` gibt `dia` und `puls` aus
- nichts wird bewertet

Gegen a7 rot.

## Boxenstopp: Amy und Marielle (a7)

> Tobi, 26.11.2026: *„Boxenstopp soll natürlich auch marielle und Amy melden“*

**Vorher:** Auf der Karte Boxenstopp stand nur, was dein Bildschirmzeit-Widget
misst, also du, dazu „Amy und Marielle meldet Boxenstopp nicht“.

**Jetzt:** Je Person steht da, an welchen Tagen sie in Boxenstopp etwas
geändert hat, etwa „Amy · heute · an 2 von 14 Tagen · 5 Änderungen in 14
Tagen“ oder „Marielle · vor 2 Tagen · eigene Liste“. Du bist eine Person, aus
Widget und Listen zusammen.

**Woher:** Neu erhoben wird nichts:
- Das Dashboard in Boxenstopp (Einstellungen → Gäste & Überblick) liest auf
  deinem Handy schon aus den Commits der Listen, wer wann was ändert.
- Amy und Marielle hat Boxenstopp das einmal gesagt: „Tobi hat jetzt ein
  Dashboard … wann du was änderst“.
- Seit Boxenstopp v100 (`js/aktiv-melden.js` dort) schickt **nur dein
  Gerät** davon die Zahl der Änderungen je Person und Tag an
  `boxenstopp_aktiv_melden`. Was geändert wurde, geht nicht mit.
- Das passiert höchstens stündlich, wenn Boxenstopp offen ist. Kommt der
  Verlauf einer Liste gerade nicht, wird sie nicht gemeldet, statt ihre Tage
  zu leeren.
- Die Funktion ersetzt je Liste die Tage ab `p_von` in `boxenstopp_aktiv`.

**Was man nicht sieht:** Wer Boxenstopp nur öffnet und nichts ändert, steht hier
nicht. Ist der Stand älter als zwei Tage, sagt die Karte das: „Listen zuletzt
abgeglichen am … – das kommt, sobald Boxenstopp auf deinem Handy offen ist.“

Geprüft in `tests/test-apps.mjs`:
- Amy, Marielle (eigene Liste), Tobi als eine Person
- der Hinweis bei altem und fehlendem Stand

In Boxenstopp geprüft in `tests/test-aktiv.mjs`:
- nur Zahlen
- nur Tobis Gerät
- nicht öfter als stündlich
- ohne Netz nichts gemerkt, mit `online` nachgeholt
- eine Liste ohne Verlauf wird nicht gemeldet

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `index.html`, `css/apps.css` | die Seite |
| `js/app.js` | Anmelden, Holen (`apps_uebersicht`, `bodycheck_lesen`, `mahlzeit_lesen`), Stand auf dem Gerät, Zeichnen |
| `js/modell.js` | aus den Zahlen je App: wer, wann, an welchen Tagen; `APPS` ist die Liste aller Apps |
| `js/tagebuch.js` | das geteilte Tagebuch aus Body Check, nach Tagen |
| `js/werte.js` | Uwes Werte und Essen aus Mahlzeit, nach Tagen |
| `js/uhrzeiten.js` | Uhrzeiten in Frag mal (a10) und Sachen (a15, a16), Spielzeiten in Saga (a11) und Tutto (a17): Besuche je Tag, Stunden-Streifen, Tageszeiten, was passiert ist |
| `js/bodycheck-woerter.js` | Namen zu den Kennungen von Body Check, erzeugt von `node tools/bodycheck-woerter.mjs <Klon von Bauchbuch>` |
| `sw.js` | offline: Hülle im Vorrat `meineapps-<VERSION>`, Symbole der anderen Apps in `meineapps-bilder` |
| `frage/index.html`, `frage/frage.css`, `frage/frage.js` | der Fragebogen: Fragen zum Code aus dem Link holen (`fragebogen_laden`), Entwurf auf dem Gerät, abschicken (`fragebogen_antworten`) |
| `frage/sw.js` | der Fragebogen offline: Hülle im Vorrat `fragebogen-<VERSION>`, gilt nur für `/Apps/frage/` |
| `tools/apps-uebersicht.sql` | die Funktionen in Supabase (`apps_uebersicht`, `apps_tag` mit Triggern, `mahlzeit_lesen`, `boxenstopp_aktiv_melden`, `saga_nutzung` mit Trigger); liest seit a17 auch die `tutto_`-Tabellen aus dem Repo Tutto |
| `tools/fragebogen.sql` | Tabellen und Funktionen des Fragebogens (`fragebogen_laden`, `fragebogen_antworten`, `fragebogen_anlegen`) |
| `tools/apps-icons.mjs` | die PNG-Symbole aus `icon.svg` |
| `tests/test-apps.mjs` | der Test (Supabase gespielt, Server wirklich aus) |
| `tests/test-update.mjs`, `tests/update-probe.mjs` | spielt Updates auf eine neue Fassung mit echtem Worker (a19) |
| `tests/test-frage.mjs` | der Test des Fragebogens (ebenso) |

**Eine neue Fassung:** `VERSION` in `sw.js`, `FASSUNG` in `js/app.js` und die
Fassung oben in `index.html` zusammen hochzählen. **Eine neue App oder Quelle** kommt in `APPS` in
`js/modell.js` und in die SQL-Funktion. Der Fragebogen zählt für sich:
`VERSION` in `frage/sw.js` und `FASSUNG` in `frage/frage.js` (f1, f2, …).

**Testen:**
- `npm ci`, dann `npm test` (`tests/test-apps.mjs`, `tests/test-update.mjs`, `tests/test-frage.mjs`) und `npm run lint`.
- Playwright 1.56.1 braucht sein Chromium (`npx playwright install chromium`).

Die Tabellen und Funktionen der anderen Apps (`mahlzeit_essen` in Workout
`mahlzeit/supabase/essen.sql`, `bodycheck_*` im Repo Bauchbuch, `tutto_*` im
Repo Tutto `supabase/tutto.sql`) gehören diesen Apps; hier wird nur gelesen.

## Wie es anfing (Workout v274, 25.11.2026)

> Tobi, 25.11.2026: *„Können wir mir nicht mal ne masterübersicht aus allen
> meinen Apps bauen damit ich seh ob die genutzt werden?“*

**Vorher:** Jede App meldete etwas, aber jede an einer anderen Stelle – die
Workout-Übersicht unter *Mehr*, die Schilddrüse in `schilddruese/uebersicht.html`,
Mahlzeit nur auf Nachfrage per SQL, Freizeit nur dem Gastgeber in der App, das
Widget nur auf dem Startbildschirm. Ob eine App überhaupt benutzt wird, sah man
nirgends auf einen Blick.

**Damals:** <https://finanzdienste.github.io/Workout/apps/> (seit a6 unter /Apps/, siehe oben) – eine Seite für
den Startbildschirm, je App eine Karte: eine Ampel (grün bis 2 Tage, gelb bis 7,
rot länger, grau noch nie), 14 Kästchen für die letzten 14 Tage und darunter
wer: „Uwe · heute · an 7 von 14 Tagen · 29 Einträge“. Oben ein Satz: „In den
letzten 7 Tagen benutzt: 6 von 8 Apps. Still: Frag mal (seit 12.11.),
Schilddrüse (noch nie).“ Zuletzt benutzte Apps stehen oben. Das Passwort ist
dasselbe wie für die Workout-Übersicht; die Seite merkt es sich auf dem Gerät
(*Abmelden* nimmt es und den Stand wieder weg).

| App | Woher die Seite es weiß |
| --- | --- |
| Workout | Bildschirmzeit-Widget (Tobi, mit Minuten) und Rückkanal (`nutzung`, je Name, mit letztem Training) |
| Boxenstopp | Widget und KI-Anfragen (`fragmal_kosten`, app `boxenstopp`). **Blind** für Amy und Marielle: Boxenstopp meldet nichts, das steht auf der Karte. |
| Bewerbungszentrale | Widget |
| Freizeit | Widget, „zuletzt in der App“ und Haken der Eingeladenen (`freizeit_person`, `freizeit_bock`) – die Eingeladenen wissen das („Tobi sieht deine Haken und wann du zuletzt in der App warst.“) |
| Mahlzeit | Lebenszeichen (`mahlzeit_nutzung`): Uwe heißt Uwe, andere Geräte „Gerät 1a2b“; ein Gerät, das nur einen Tag kurz offen war, steht unter „Weitere“. Seit a4 dazu Uwes Werte (`mahlzeit_lesen`, siehe unten) |
| Schilddrüse | Lebenszeichen (`sd_geraete`) – am 25.11. hatte sich noch kein Gerät gemeldet |
| Frag mal | Anmeldung und Weiterlaufen der Sitzung (`auth.sessions`), Antworten aus `fragmal_kosten` (app `fragmal`); die Konten hießen „Konto 1/2“ nach Reihenfolge, seit a10 mit Namen aus `fragmal_name`. Seit a10 auch die Uhrzeiten (`fragmal_nutzung`, siehe oben) |
| Bildschirmzeit-Widget | wann es zuletzt Zahlen geholt hat (`bildschirmzeit_geraet`); ohne Streifen, weil es keinen Verlauf gibt |
| Saga der Schildmaid | seit a11: Spielstand-Abgleich (`saga_spielstaende`) und die Zeiten daraus (`saga_nutzung`, siehe oben) |
| Body Check | bis a2 nichts (die App versprach, dass nichts das Handy verlässt). Seit a3 das Tagebuch, das jemand ausdrücklich teilt (`bodycheck_lesen`, siehe unten); ohne das „nicht geteilt“, und es zählt nicht mit. |

**Der Server** ([`tools/apps-uebersicht.sql`](tools/apps-uebersicht.sql),
am 25.11. eingespielt): `apps_uebersicht(pass)` prüft das Passwort über
`admin_liste()` und gibt alles der letzten 60 Tage in einem Aufruf zurück –
Zahlen und Tage, keine Werte, keine Einträge, keine Kennungen (Geräte heißen
„Gerät 1a2b“, Freizeit-Personen eine Prüfsumme). Drei Quellen kennen nur den
letzten Tag (`nutzung`, `sd_geraete`, Freizeit); für sie schreibt ein Trigger
ab jetzt jeden Tag nach `apps_tag`, rückwirkend stand dort, was die Tabellen
hergaben. Der Trigger fängt jeden eigenen Fehler ab: Die Übersicht darf nie die
Meldung einer App kaputt machen. Er hängt auch an den Tabellen der Freizeit-App
(Kommentar am Trigger nennt dieses Repo).

**Offline zuerst:** Der letzte Stand liegt im `localStorage` und steht beim
Öffnen sofort da; ohne Netz „Ohne Netz – Stand von heute 14:05. Lädt von selbst,
sobald Netz da ist.“ Nachgeholt wird beim Ereignis `online`, beim Zurückkommen
in die App (älter als 2 Minuten) und mit *Neu laden*. Zum ersten Öffnen ohne Netz:
„Zum ersten Öffnen braucht die Übersicht Netz.“ Die Seite schickt nichts, also
gibt es nichts vorzumerken. `sw.js` hat einen eigenen Vorrat (bis a5 `apps-…`,
seit a6 `meineapps-…`, Symbole der anderen Apps in `meineapps-bilder`).

**Gefunden dabei:** Die Worker von Frag mal (`Amy/sw.js`) und Body Check
(`Bauchbuch/sw.js`) löschen beim Aktivieren *alle* Vorräte außer dem eigenen –
auf finanzdienste.github.io also auch die von Workout, Mahlzeit, Schilddrüse,
Boxenstopp und den anderen Apps. `sw.js` füllt seinen Vorrat deshalb nach
einem Seitenaufruf mit Netz neu, falls er fehlt. Beide räumen inzwischen nur
noch ihre eigenen Vorräte weg (Body Check seit der Fassung 44, 30.12.), die
Saga (`Saga/sw.js`) seit Version 9 (31.12.) auch. Am 31.12. alle Worker unter
der Adresse nachgesehen: Keiner löscht mehr fremde Vorräte.

### Wer Uwe ist, steht nur in der Datenbank (27.11.2026)

Bis zum 27.11. stand die Kennung von Uwes Handy fest in `apps_wer` und
`mahlzeit_lesen` – in diesem öffentlichen Repo. Mit ihr ließ sich über
`mahlzeit_werte_melden` überschreiben, was bei Tobi ankommt. Mahlzeit v19
(Repo Workout, `mahlzeit/supabase/geraet.sql`) gibt jedem Handy eine neue
Kennung und legt `mahlzeit_name` an: wem ein Gerät gehört, nur in der
Datenbank.

**Seitdem fragen beide Funktionen dort nach:**
- `apps_wer`: `coalesce((select name from mahlzeit_name …), 'Gerät 1a2b')`,
  jetzt `stable` statt `immutable`, weil sie nachschlägt.
- `mahlzeit_lesen`: Geräte mit einem Namen stehen zuerst.

Die Datenbank war schon umgestellt, bevor die Datei nachzog. Deshalb wurde die
Datei bis dahin nicht wieder eingespielt; jetzt stimmen beide überein
(geprüft über Prüfsummen der Funktionskörper).

`tests/test-apps.mjs` prüft:
- dass im SQL keine Geräte-Kennung als Text steht
- dass beide Funktionen `mahlzeit_name` fragen

### Uwes Essen (Meine Apps a5)

> Tobi, 26.11.2026: *„Ja ich will das essen auch sehen. In meiner Master
> übersicht“*

**Vorher (a4):** Hier stand „Was Uwe isst, steht hier nicht: Mahlzeit schickt
es nicht.“ In der App stand Uwe gegenüber „Was du isst, geht nicht mit“.

**Jetzt:**
- **Uwe wird gefragt:** Seit Mahlzeit v14 fragt die App ihn einmal „Darf
  Tobi auch sehen, was du isst?“. Erst nach „Ja, darf er“ schickt sie die
  Einträge der letzten 60 Tage (`mahlzeit/README.md` v14).
- **Hier, unter „Werte von Uwe“:** je Tag „1.250 kcal gegessen“ und die
  Einträge nach Tageszeit, etwa „morgens Haferbrei (75 g × 2) · 550 kcal 🌾“.
  Oben steht dazu „Essen am 26.11.: 1.250 kcal, 2 Einträge“.
- **Solange nichts geteilt ist,** steht dort: „Sein Essen ist noch nicht
  geteilt: Mahlzeit fragt Uwe einmal, ob du es sehen darfst. Erst nach „Ja,
  darf er“ steht es hier.“
- **Bewertet wird nichts:** keine Farbe, kein Ziel.

Die Daten kommen aus `mahlzeit_lesen(pass)`, die jetzt zusätzlich `essen` aus
`mahlzeit_essen` liefert (eingespielt am 26.11.). Gelesen wird in
`js/werte.js` (`essenText()`).

Geprüft in `tests/test-apps.mjs`:
- Essen nach Tageszeit, Portion, Menge, Kalorien, Hafer
- ein Tag nur mit Essen
- ein Name als Text statt HTML
- ob geteilt ist

Gegen a4 rot.

### Uwes Werte aus Mahlzeit (Meine Apps a4)

> Tobi, 26.11.2026: *„Dachte wir haben bei Uwe jetzt eingestellt dass wir
> seine Sachen tiefgehend sehen können“*

**Vorher:** Seine Werte kamen seit Mahlzeit v13 bei Supabase an, aber die
Übersicht zeigte nur, *ob* Uwe die App benutzt. Nachsehen ging nur per SQL.
Uwe ist einverstanden: *„Uwe meinte ich kann all seine gesundheitsdaten haben“*
(21.11., `mahlzeit/README.md` v10/v13).

**Jetzt:** Die Karte Mahlzeit hat „▸ Werte von Uwe“, zugeklappt wie das
Tagebuch bei Body Check.
- **Oben** steht der letzte Wert je Art: „Gewicht am 26.11.: 98,4 kg (seit
  21.11.: −0,6 kg)“, Blutzucker mit Uhrzeit und „nüchtern/vor/nach dem
  Essen“, HbA1c, Schlaf, Schritte.
- **Darunter die Tage**, neuester zuerst, je Tag die Werte und die Zahlen des
  Lebenszeichens („9 Einträge · 1 × Sport · 3 × Hafer“).
- **Ältere Tage** (über 14 Tage, bis 60) stehen zugeklappt darunter.
- **Von der Uhr** (⌚, `mahlzeit_uhr`) zählt ein Wert nur, wenn die App für den
  Tag nicht schon einen derselben Art hat.
- **Wie in Mahlzeit selbst** wird nichts bewertet: keine Farbe, kein „zu hoch“.
  Beim Gewicht steht nur der Unterschied als Zahl.

**Der Server:** `mahlzeit_lesen(pass)` in
[`tools/apps-uebersicht.sql`](tools/apps-uebersicht.sql), eingespielt am
26.11., mit demselben Passwort über `admin_liste()`. Die Funktion gibt je Gerät
die Werte der letzten 60 Tage aus `mahlzeit_werte` und `mahlzeit_uhr` zurück.
Geräte mit einem Namen in `mahlzeit_name` (Uwe) stehen zuerst, `testclaude01` fehlt. Ein Gerät, das nur Uhr-Zeilen hat und
nicht Uwe ist, war ein Test und erscheint nicht.

**Was Uwe isst, stand hier bis a4 nicht:** Mahlzeit schickte es nicht. In v13
wählte Tobi „Variante 2“, also nur die Werte. Seit a5 siehe „Uwes Essen“.

**Offline und Fehler** wie beim Tagebuch:
- Die Werte liegen mit im Stand auf dem Gerät.
- Lassen sie sich nicht holen, bleibt der letzte Stand, mit „Die Werte ließen
  sich gerade nicht holen – hier steht der Stand von …“.
- Gelesen wird in `js/werte.js`.

Geprüft in `tests/test-apps.mjs`:
- **In Node:** Überblick, Tage, zwei Blutzucker an einem Tag, Uhr nur als
  Lücke, das Testgerät, kaputte Werte.
- **Im Browser:** zugeklappt, aufgeklappt, nichts bewertet, ohne Netz, ein
  Server, der hakt.

Gegen a3 rot.

### Body Check: das geteilte Tagebuch (Meine Apps a3)

> Tobi, 25.11.2026: *„Body Check schickt jetzt Amys Tagebuch nach Supabase,
> sobald sie in der App zugestimmt hat. Lies es mit der Funktion
> bodycheck_lesen(pass). […] Zeig das in der Master-Übersicht bei Body Check
> an, statt „zählt bewusst nichts“: wann zuletzt aktualisiert, und Amys
> Einträge übersichtlich nach Tagen.“*

**Vorher:** Die Karte sagte „misst nichts“. Body Check versprach bis Fassung
30, dass nichts das Handy verlässt.

**Woher es kommt:** Seit Body Check Fassung 31/32 fragt die App
„Dein Tagebuch mit … teilen?“ und sagt dazu, dass dann *das ganze Tagebuch*
geht („alle Einträge, Mittel, Werte und Notizen“). Vor „Ja, teilen“ geht nichts
weg. „Teilen beenden“ unter *Mehr* bittet den Server, den Stand zu löschen
(`bodycheck_beenden`). Geschrieben wird nur mit einem Kopplungsschlüssel
(`bodycheck_kopplung`). Gelesen wird über `bodycheck_lesen(pass)` mit dem
Passwort der Übersichten: je Gerät `name`, `geraet` („Gerät 1a2b“),
`aktualisiert`, `fassung` und `stand`. Gebaut hat das eine andere Sitzung im
Repo Bauchbuch, nicht dieses Repo. Am 25.11. war noch nichts geteilt (0
Zeilen).

**Jetzt:** *Meine Apps* holt beim Laden zusätzlich `bodycheck_lesen`.
- **Ist etwas geteilt:** Body Check zählt wie jede App. Benutzt ist ein Tag
  mit Einträgen oder Tageswerten, dazu der Tag der letzten Aktualisierung.
  Unter dem Namen steht zum Beispiel „Amy · heute · an 3 von 14 Tagen ·
  7 Einträge in 14 Tagen · aktualisiert heute um 14:05“.
- **Das Tagebuch selbst** ist zugeklappt („▸ Tagebuch von Amy“), damit es nicht
  gleich offen dasteht, wenn jemand mit aufs Handy schaut. Aufgeklappt stehen
  die Tage der letzten 14 Tage, neuester zuerst („Mi 25.11.“): die Tageswerte
  („Stimmung: gut · Schlaf: ok · Wasser: 5 Gläser“), die Tagesnotiz und die
  Einträge nach Uhrzeit („08:10 Essen Haferflocken · Milchprodukte · Kaffee
  (Getränk)“). Ältere Tage stehen zugeklappt darunter, die regelmäßigen Mittel
  oben. Was aufgeklappt war, bleibt es auch nach dem Nachladen.
- **Ist nichts geteilt:** „nicht geteilt“, dazu ein Satz, dass Body Check erst
  nach „Ja, teilen“ schickt. In „6 von 8 Apps“ zählt es dann nicht mit.
- **Teilen beendet:** Der Server gibt nichts mehr zurück, und beim nächsten
  Laden ist das Tagebuch auch aus dem Speicher dieses Geräts weg.
- **Lässt sich nur das Tagebuch nicht holen** (Fehler beim Server): Der Rest
  ist frisch, das Tagebuch bleibt auf seinem letzten Stand, mit „Das Tagebuch
  ließ sich gerade nicht holen – hier steht der Stand von …“.
- **Ohne Netz:** Das Tagebuch liegt mit im Stand auf dem Gerät und steht wie
  alles andere da.

**Die Namen** zu den Kennungen (Beschwerden, Zutaten, Stuhlformen,
Tagesfragen …) kommen aus Body Check selbst: `node tools/bodycheck-woerter.mjs
<Klon von Bauchbuch>` schreibt `js/bodycheck-woerter.js`. Eigene Auslöser
und Aktivitäten bringt der Stand mit. Eine Kennung, die erst später dazukommt,
steht bis zum nächsten Lauf so da, wie sie ist. Gelesen wird der Stand in
`js/tagebuch.js`, alles als Text, nie als HTML.

Geprüft in `tests/test-apps.mjs`:
- **In Node:** Tage, Einträge, Tageswerte, Mittel, eigene Auslöser,
  unbekannte Kennungen, ein Tag in der Zukunft, ein kaputter Stand, zwei
  Geräte.
- **Im Browser:** zugeklappt, dann aufgeklappt, Notiz als Text, aufgeklappt
  nach dem Nachladen, ohne Netz, ein Server, der hakt, „Teilen beenden“ (auch
  aus dem Speicher weg), dasselbe Passwort für beide Aufrufe.

Gegen a2 rot.

### Passwort vergessen (Meine Apps a2)

> Tobi, 25.11.2026: *„Ich kenn mein Passwort zur Workout app nicht mehr“*

Ein Passwort gilt für alle drei Übersichten: *Mehr → Übersicht* in der
Workout-App, `schilddruese/uebersicht.html` und *Meine Apps*. Es steckt in
`admin_liste()`; die beiden anderen fragen diese Funktion. Bis zum 25.11. stand
es dort im Klartext. Seitdem steht dort nur die SHA-256-Prüfsumme, und ein
falsches Passwort kostet eine Sekunde. Das alte wurde nicht ausgelesen, sondern
durch ein zufälliges ersetzt (drei Vierergruppen, ohne verwechselbare Zeichen).

Neu setzen: ein Passwort ausdenken oder würfeln, die Prüfsumme bilden
(`printf %s 'NEUES-PASSWORT' | sha256sum`) und in Supabase → SQL Editor:

```sql
create or replace function public.admin_liste(pass text)
returns setof nutzung
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if pass is null
     or encode(sha256(convert_to(pass, 'UTF8')), 'hex') is distinct from 'PRÜFSUMME' then
    perform pg_sleep(1);
    raise exception 'nope' using errcode = '42501';
  end if;
  return query select * from nutzung order by einheiten desc;
end $$;
```

Rechte und Aufrufer bleiben dabei, wie sie sind. Das Passwort selbst gehört in
kein Repo, keine Notiz und keine Datei. Unter dem Passwortfeld von *Meine Apps*
steht deshalb: „Vergessen? Sag Claude Bescheid – es setzt ein neues.“

Eine neue Fassung der Seite: `VERSION` in `sw.js`, `FASSUNG` in `js/app.js`
und die Fassung in `index.html` zusammen hochzählen; die Symbole kommen aus
`node tools/apps-icons.mjs`.

Geprüft in `tests/test-apps.mjs` (Supabase gespielt, Server wirklich aus):
das Rechnen in Node (wer, wann, an wie vielen Tagen, Minuten nur aus den 14
Tagen, Tobi aus Widget und Rückkanal ist eine Person, Tag in Berlin, Ampel,
Reihenfolge, leere Antwort); im Browser falsches und richtiges Passwort, je App
eine Karte, Namen als Text statt HTML, kein Wischen zur Seite, neu geöffnet
sofort der letzte Stand, ohne Netz mit Stand und Hinweis, `online` holt nach,
Abmelden und erstes Öffnen ohne Netz. (Dass der Workout-Worker unter `/Workout/apps/`
nicht die Workout-App ausliefert, prüft seit a6 das Repo Workout.) Gegen v273 rot.

