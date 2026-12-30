/*
 * Meine Apps (v274): die Übersicht über alle Apps – wird's genutzt?
 *
 * Tobi, 25.11.2026: „Können wir mir nicht mal ne masterübersicht aus allen
 * meinen Apps bauen damit ich seh ob die genutzt werden?“
 *
 * Erst ohne Browser: Jede Datei steht im Vorrat (sw.js), FASSUNG passt zu
 * VERSION und zur Seite, das Manifest gilt für /Apps/. Dann das Rechnen
 * (apps/js/modell.js) mit erfundenen Zahlen, wie sie apps_uebersicht()
 * schickt. Dann im Browser, Supabase gespielt, mit eigenem Server, der
 * wirklich ausgeht (Playwrights Offline-Schalter schneidet den Service Worker
 * nicht ab):
 *
 *   1. Ohne Anmeldung das Passwortfeld; falsches Passwort → „Falsches
 *      Passwort.“; richtiges → je App eine Karte, die Ampel, wer wann.
 *   2. Neu geöffnet: der letzte Stand steht sofort da, bevor der Server
 *      antwortet, und wird dann aufgefrischt.
 *   3. Ohne Netz (Server aus, Supabase weg): Die Seite geht auf, mit dem
 *      letzten Stand und „Ohne Netz – Stand von …“; mit `online` holt sie
 *      von selbst nach.
 *   4. Zum ersten Öffnen ohne Netz: ein Satz, dass es Netz braucht.
 */
import { readFileSync, readdirSync, existsSync, mkdtempSync, cpSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { ROOT } from './umgebung.mjs';
import { starte } from './server.mjs';
import { pruefer } from './hilfe.mjs';

const { check, ende } = pruefer();
const ORDNER = ROOT;
const sw = readFileSync(path.join(ORDNER, 'sw.js'), 'utf8');
const M0 = await import(path.join(ROOT, 'js', 'modell.js'));
const shell = [...sw.match(/const SHELL = \[(.*?)\];/s)[1].matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]);
const version = sw.match(/const VERSION = '([^']+)'/)[1];

// --- Ohne Browser: Dateien und Worker
const module = readdirSync(path.join(ORDNER, 'js')).filter((f) => f.endsWith('.js'));
const fehlt = [...module.map((f) => `js/${f}`), 'css/apps.css', 'index.html', 'manifest.webmanifest'].filter((f) => !shell.includes(f));
check(!fehlt.length, `jede Datei der Seite steht in SHELL${fehlt.length ? ` – es fehlen: ${fehlt.join(', ')}` : ''}`);
const tot = shell.filter((f) => f && !existsSync(path.join(ORDNER, f)));
check(!tot.length, `jeder Eintrag in SHELL gibt es als Datei${tot.length ? ` – nicht da: ${tot.join(', ')}` : ''}`);
const fassung = readFileSync(path.join(ORDNER, 'js', 'app.js'), 'utf8').match(/export const FASSUNG = '([^']+)'/)?.[1];
check(fassung === version, `FASSUNG in js/app.js (${fassung}) = VERSION in sw.js (${version})`);
const seitenFassung = readFileSync(path.join(ORDNER, 'index.html'), 'utf8').match(/var SEITE = \{ fassung: '([^']+)'/)?.[1];
check(seitenFassung === version, `die Fassung oben in index.html (${seitenFassung}) = VERSION in sw.js (${version})`);
const manifest = JSON.parse(readFileSync(path.join(ORDNER, 'manifest.webmanifest'), 'utf8'));
check(manifest.icons.every((i) => existsSync(path.join(ORDNER, i.src))), 'jedes Symbol aus dem Manifest gibt es');
check(manifest.start_url === '.' && manifest.scope === '.' && manifest.lang === 'de' && manifest.id === '/Apps/', 'Manifest: deutsch, Kennung /Apps/, startet und gilt im eigenen Ordner');
check(/startsWith\('meineapps-'\)/.test(sw.match(/addEventListener\('activate'[\s\S]*?\n\}\);/)[0]), 'der Worker räumt nur Vorräte weg, die mit „meineapps-" beginnen');
const pfade = M0.APPS.filter((a) => a.pfad).map((a) => a.pfad);
check(pfade.every((p) => /^\.\.\/[A-Z][A-Za-z]+\/([a-z]+\/)?$/.test(p)) && pfade.includes('../Workout/mahlzeit/'), `die anderen Apps relativ zu /Apps/ (${pfade.join(', ')})`);

// --- Ohne Browser: das SQL – keine Kennung eines echten Handys (Mahlzeit v19)
// Bis zum 27.11. stand die Kennung von Uwes Handy fest in apps_wer und mahlzeit_lesen; mit ihr ließ sich
// überschreiben, was bei Tobi ankommt. Wem ein Gerät gehört, steht nur noch in mahlzeit_name (Datenbank).
const sql = readFileSync(path.join(ROOT, 'tools', 'apps-uebersicht.sql'), 'utf8');
const kennungen = [...sql.matchAll(/'([a-z0-9]{8,24})'/g)].map((m) => m[1]).filter((k) => /\d/.test(k) && /[a-z]/.test(k) && k !== 'testclaude01');
check(!kennungen.length, `im SQL keine Geräte-Kennung als Text${kennungen.length ? ` – gefunden: ${kennungen.length}` : ''}`);
check(/when app = 'mahlzeit' then coalesce\(\(select m\.name from mahlzeit_name m where m\.geraet = kennung\)/.test(sql)
  && /order by exists \(select 1 from mahlzeit_name m where m\.geraet = g\.geraet\) desc/.test(sql)
  && /function apps_wer\([^)]*\)\s*returns text\s*language sql stable/.test(sql), 'apps_wer und mahlzeit_lesen fragen mahlzeit_name (apps_wer stable)');

// --- Ohne Browser: das Rechnen
const M = await import(path.join(ORDNER, 'js', 'modell.js'));
const H = '2026-11-25';
const vor = (n, heute = H) => new Date(Date.parse(`${heute}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

function zahlen(heute) {
  const v = (n) => vor(n, heute);
  return {
    stand: `${heute}T15:00:00Z`,
    heute,
    bildschirmzeit: [
      { app: 'workout', tag: v(0), sekunden: 1500 },
      { app: 'workout', tag: v(2), sekunden: 2400 },
      { app: 'workout', tag: v(30), sekunden: 600 },
      { app: 'boxenstopp', tag: v(1), sekunden: 300 },
      { app: 'bewerbungszentrale', tag: v(4), sekunden: 0 }, // verbunden, aber nicht offen
      { app: 'bewerbungszentrale', tag: v(5), sekunden: 3900 },
      { app: 'freizeit', tag: v(5), sekunden: 30 },
    ],
    widget: `${heute}T13:05:00Z`,
    tage: [
      { app: 'workout', wer: 'Tobi', tag: v(3) },
      { app: 'freizeit', wer: 'aaaaaaaaaaaa', tag: v(1) },
      { app: 'freizeit', wer: 'cccccccccccc', tag: v(20) },
    ],
    workout: [
      { wer: 'Tobi', geraete: 3, gesehen: `${v(1)}T09:00:00Z`, trainiert: v(6), einheiten: 18 },
      { wer: 'Amy', geraete: 1, gesehen: `${v(88)}T09:00:00Z`, trainiert: null, einheiten: 0 },
    ],
    schilddruese: [],
    mahlzeit: [
      { wer: 'Uwe', tag: v(0), essen: 4, hafer: 0, sport: 1, werte: 1, als_app: true, at: `${heute}T08:00:00Z` },
      { wer: 'Uwe', tag: v(1), essen: 3, hafer: 3, sport: 0, werte: 0, als_app: true, at: `${v(1)}T08:00:00Z` },
      { wer: 'Gerät n4zs', tag: v(0), essen: 1, hafer: 0, sport: 0, werte: 0, als_app: false, at: `${heute}T09:00:00Z` },
      { wer: 'Gerät 9ifv', tag: v(3), essen: 0, hafer: 0, sport: 0, werte: 0, als_app: false, at: `${v(3)}T09:00:00Z` },
    ],
    mahlzeit_ki: [{ tag: v(4), n: 9 }],
    freizeit: [
      { wer: 'aaaaaaaaaaaa', name: 'Tobi', angelegt: `${v(30)}T10:00:00Z`, offen: `${v(0)}T07:00:00Z`, bock: null },
      { wer: 'bbbbbbbbbbbb', name: '<img src=x onerror="window.__boese=1">Lea', angelegt: `${v(30)}T10:00:00Z`, offen: null, bock: `${v(2)}T18:00:00Z` },
      { wer: 'cccccccccccc', name: 'Jan', angelegt: `${v(30)}T10:00:00Z`, offen: null, bock: null },
    ],
    fragmal_konten: [
      { nr: 1, angelegt: `${v(14)}T07:00:00Z`, zuletzt: `${v(14)}T19:47:00Z` },
      { nr: 2, angelegt: `${v(14)}T07:00:00Z`, zuletzt: `${v(13)}T18:19:00Z` },
    ],
    boxenstopp: [
      { wer: 'Amy', liste: 'haupt', tag: v(0), anzahl: 3, zuletzt: `${heute}T09:00:00Z` },
      { wer: 'Amy', liste: 'haupt', tag: v(3), anzahl: 2, zuletzt: `${heute}T09:00:00Z` },
      { wer: 'Marielle', liste: 'gast:Marielle', tag: v(2), anzahl: 1, zuletzt: `${v(2)}T18:00:00Z` },
      { wer: 'Tobi', liste: 'haupt', tag: v(1), anzahl: 4, zuletzt: `${v(1)}T20:00:00Z` },
      // a13: die Sachen-App für sich (Boxenstopp v113)
      { wer: 'Amy', liste: 'sachen:haupt', tag: v(0), anzahl: 4, zuletzt: `${heute}T11:00:00Z` },
      { wer: 'Amy', liste: 'sachen:haupt', tag: v(5), anzahl: 1, zuletzt: `${v(5)}T11:00:00Z` },
      { wer: 'Marielle', liste: 'sachen:gast:Marielle', tag: v(4), anzahl: 2, zuletzt: `${v(4)}T17:00:00Z` },
    ],
    boxenstopp_stand: `${heute}T10:00:00Z`,
    fragmal: [
      { app: 'boxenstopp', konto: null, tag: v(10), n: 23 },
      { app: 'boxenstopp', konto: null, tag: v(9), n: 6 },
      { app: 'probe', konto: null, tag: v(12), n: 1 },
    ],
  };
}

/** Ein Tagebuchstand, wie Body Check ihn teilt (dort js/store.js). */
function tagebuch(heute) {
  const v = (n) => vor(n, heute);
  return {
    eintraege: [
      { id: 'e1', am: v(0), um: '08:10', art: 'essen', was: 'Haferflocken', portion: 'gross',
        zutaten: [{ id: 'milch', rolle: 'haupt' }, { id: 'kaffee', rolle: 'getraenk' }, { id: 'x:dinkel', rolle: 'beilage' }] },
      { id: 'e2', am: v(0), um: '07:30', art: 'medikament', mittel: 'Ibuprofen', dosis: '400 mg', essen: 'mit' },
      { id: 'e3', am: v(0), um: '10:00', art: 'beschwerde', staerke: 6, arten: ['brennen', 'neuartig'],
        notiz: '<img src=x onerror="window.__boese2=1">nach dem Kaffee' },
      { id: 'e4', am: v(1), um: '19:00', art: 'stuhl', form: 6, dringend: true, warnzeichen: [] },
      { id: 'e5', am: v(1), um: '19:30', ungefaehr: true, tageszeit: 'abends', art: 'aktivitaet', aktivitaeten: ['laufen'], intensitaet: 'hart' },
      { id: 'e6', am: v(20), um: '12:00', art: 'notiz', text: 'Lange her' },
      { id: 'e7', am: v(-1), um: '09:00', art: 'notiz', text: 'Uhr vorgestellt' },
    ],
    tage: { [v(0)]: { stimmung: 0, schlaf: 3, wasser: 6, notiz: 'guter Tag' }, [v(2)]: { stress: 2 }, [v(3)]: { wasser: 0 } },
    eigeneAusloeser: [{ id: 'x:dinkel', name: 'Dinkel' }],
    standardMittel: [{ id: 'm1', mittel: 'L-Thyroxin', dosis: '50 µg', tageszeit: 'morgens' }],
  };
}
/** Was mahlzeit_lesen für Uwe schickt (erfunden). */
function uweWerte(heute) {
  const v = (n) => vor(n, heute);
  return [
    { wer: 'Uwe', werte: [
      { tag: v(5), art: 'gewicht', wert: 125.4, uhr: null, wann: null, quelle: null },
      { tag: v(0), art: 'gewicht', wert: 124.6, uhr: null, wann: null, quelle: null },
      { tag: v(4), art: 'zucker', wert: 140, uhr: '18:30', wann: 'nach', quelle: null },
      { tag: v(4), art: 'zucker', wert: 95, uhr: '07:40', wann: 'nuechtern', quelle: null },
      { tag: v(9), art: 'hba1c', wert: 7.1, uhr: null, wann: null, quelle: null },
      { tag: v(4), art: 'druck', wert: 138, dia: 86, puls: null, uhr: '07:45', wann: null, quelle: null },
      { tag: v(0), art: 'druck', wert: 131, dia: 82, puls: 68, uhr: '07:20', wann: null, quelle: null },
      { tag: v(0), art: 'druck', wert: 199, dia: null, puls: null, uhr: '09:00', wann: null, quelle: null },
      { tag: v(0), art: 'schlaf', wert: 430, uhr: null, wann: null, quelle: null },
      { tag: v(20), art: 'gewicht', wert: 126, uhr: null, wann: null, quelle: null },
    ], uhr: [
      { tag: v(1), art: 'schritte', wert: 4210 },
      { tag: v(0), art: 'schlaf', wert: 999 },
    ], essen: [
      { tag: v(0), zeit: 'mittags', name: 'Döner', portion: '1 Stück', menge: 1, kcal: 700, kh: 60, ei: 30, hafer: false },
      { tag: v(0), zeit: 'morgens', name: 'Haferbrei', portion: '75 g', menge: 2, kcal: 550, kh: 90, ei: 18, hafer: true },
      { tag: v(2), zeit: null, name: '<img src=x onerror="window.__boese3=1">Apfel', portion: null, menge: 1, kcal: 80, kh: 19, ei: 0, hafer: false },
    ] },
    { wer: 'Gerät test', werte: [], uhr: [{ tag: v(2), art: 'schritte', wert: 1 }] },
  ];
}
const geteilt = (heute) => [{ name: 'Amy', geraet: 'Gerät 1a2b', aktualisiert: `${heute}T13:05:00Z`, fassung: '32', stand: tagebuch(heute) }];

const apps = M.auswerten(zahlen(H), H);
const app = (id) => apps.find((a) => a.id === id);
const leute = (id) => app(id).leute.map((p) => p.name);

check(apps.length === M.APPS.length, `jede App bekommt eine Karte (${apps.length})`);
check(app('workout').zuletzt === H && app('workout').stufe === 'frisch' && app('workout').wann === 'heute', 'Workout: heute benutzt, grün');
const tobiW = app('workout').leute.find((p) => p.name === 'Tobi');
check(leute('workout').filter((n) => n === 'Tobi').length === 1, 'Tobi aus dem Widget und aus dem Rückkanal ist eine Person');
check(tobiW.tage === 5, `Workout: Tobi an 5 der 14 Tage (heute, Widget vor 2, apps_tag vor 3, Rückkanal vor 1, Training vor 6) – ${tobiW.tage}`);
check(tobiW.sekunden === 3900, `Workout: nur die Minuten der 14 Tage zählen (${tobiW.sekunden} s)`);
check(tobiW.notiz.some((n) => n === `zuletzt trainiert am ${M.datumKurz(vor(6))}`) && tobiW.notiz.includes('3 Geräte'), `Workout: letztes Training und Geräte (${tobiW.notiz.join(' · ')})`);
check(app('workout').weitere.map((p) => p.name).join() === 'Amy' && app('workout').weitere[0].zuletzt === vor(88), 'Workout: Amy, zuletzt vor 88 Tagen, steht unter „Weitere“');
check(app('workout').streifen.length === 14 && app('workout').streifen[13].tag === H && app('workout').streifen[0].tag === vor(13), 'der Streifen: 14 Tage, heute rechts');
check(app('workout').streifen[13].sekunden === 1500 && app('workout').streifen[13].an, 'der Streifen kennt die Sekunden des Tages');

check(app('bewerbungszentrale').zuletzt === vor(5) && app('bewerbungszentrale').stufe === 'mittel', 'Bewerbungszentrale: ein Tag mit 0 Sekunden zählt nicht – zuletzt vor 5 Tagen, gelb');
check(app('boxenstopp').zeilen.some((z) => z === 'KI: 29 Anfragen in 14 Tagen, zuletzt vor 9 Tagen'), `Boxenstopp: KI-Anfragen (${app('boxenstopp').zeilen.join(' | ')})`);
const amyBox = app('boxenstopp').leute.find((p) => p.name === 'Amy');
const marBox = app('boxenstopp').leute.find((p) => p.name === 'Marielle');
const tobiBox = app('boxenstopp').leute.find((p) => p.name === 'Tobi');
check(amyBox && amyBox.wann === 'heute' && amyBox.tage === 2 && amyBox.notiz[0] === '5 Änderungen in 14 Tagen', `Boxenstopp: Amy heute, an 2 Tagen, 5 Änderungen (${amyBox && amyBox.notiz.join(' · ')})`);
check(marBox && marBox.wann === 'vor 2 Tagen' && marBox.notiz.includes('eigene Liste'), 'Boxenstopp: Marielle vor 2 Tagen, eigene Liste');
check(app('boxenstopp').leute.filter((p) => p.name === 'Tobi').length === 1 && tobiBox.tage === 1 && tobiBox.sekunden === 300 && tobiBox.notiz[0] === '4 Änderungen in 14 Tagen', 'Boxenstopp: Tobi aus Widget und Listen ist eine Person (gestern beides, ein Tag)');
check(app('boxenstopp').zuletzt === H && !app('boxenstopp').blind, 'Boxenstopp: heute (Amy), kein „blind“ mehr');
check(!app('boxenstopp').zeilen.some((z) => z.includes('abgeglichen') || z.includes('noch nichts')), 'Stand von heute: kein Hinweis');
const altStand = M.auswerten({ ...zahlen(H), boxenstopp_stand: `${vor(5)}T10:00:00Z` }, H).find((a) => a.id === 'boxenstopp');
check(altStand.zeilen.some((z) => z === `Listen zuletzt abgeglichen am ${M.datumKurz(vor(5))} – das kommt, sobald Boxenstopp auf deinem Handy offen ist.`), 'Stand älter als 2 Tage: der Hinweis');
const ohneStand = M.auswerten({ ...zahlen(H), boxenstopp: [], boxenstopp_stand: null }, H).find((a) => a.id === 'boxenstopp');
check(ohneStand.zeilen.some((z) => z.includes('noch nichts angekommen')), 'noch nie gemeldet: der Hinweis');

// a13: Sachen als eigene Karte – Zeilen mit „sachen:…“ zählen dort, nicht bei Boxenstopp.
const amySa = app('sachen').leute.find((p) => p.name === 'Amy');
const marSa = app('sachen').leute.find((p) => p.name === 'Marielle');
check(amySa && amySa.wann === 'heute' && amySa.tage === 2 && amySa.notiz[0] === '5 Änderungen in 14 Tagen' && !amySa.notiz.includes('eigene Sachen'), `Sachen: Amy heute, an 2 Tagen, 5 Änderungen (${amySa && amySa.notiz.join(' · ')})`);
check(marSa && marSa.wann === 'vor 4 Tagen' && marSa.notiz.includes('eigene Sachen') && marSa.notiz[0] === '2 Änderungen in 14 Tagen', `Sachen: Marielle vor 4 Tagen, eigene Sachen (${marSa && marSa.notiz.join(' · ')})`);
check(app('sachen').leute.length === 2 && !app('sachen').leute.some((p) => p.name === 'Tobi'), 'Sachen: nur wer dort etwas geändert hat');
const komisch = M.auswerten({ ...zahlen(H), boxenstopp: [{ wer: 'Ma rie&le', liste: 'sachen:gast:X', tag: H, anzahl: 1 }] }, H).find((a) => a.id === 'sachen').leute[0];
check(komisch.link.href === '../Boxenstopp/#dashboard=Ma%20rie%26le' && !app('boxenstopp').leute.some((p) => p.link), 'a14: der Name im Link ist kodiert; Boxenstopp-Personen ohne Link');
check(!marBox.notiz.includes('eigene Sachen') && marBox.tage === 1 && amyBox.tage === 2, 'Boxenstopp: die Sachen-Tage zählen dort nicht mit');
check(app('sachen').pfad === '../Boxenstopp/sachen/' && app('sachen').zuletzt === H, 'Sachen: Link zur Sachen-App, heute benutzt');
const altSa = M.auswerten({ ...zahlen(H), boxenstopp_stand: `${vor(5)}T10:00:00Z` }, H).find((a) => a.id === 'sachen');
check(altSa.zeilen.some((z) => z === `Änderungen zuletzt abgeglichen am ${M.datumKurz(vor(5))} – das kommt, sobald Boxenstopp auf deinem Handy offen ist.`), 'Sachen: Stand älter als 2 Tage – der Hinweis auch dort');
const ohneSa = M.auswerten({ ...zahlen(H), boxenstopp: zahlen(H).boxenstopp.filter((z) => !z.liste.startsWith('sachen:')) }, H).find((a) => a.id === 'sachen');
check(!ohneSa.leute.length && !ohneSa.weitere.length && ohneSa.stufe === 'nie' && /ab Fassung v27/.test(ohneSa.leer) && !ohneSa.zeilen.length, 'Sachen: ohne Änderungen und Zeiten leer, mit Hinweis');

const uwe = app('mahlzeit').leute.find((p) => p.name === 'Uwe');
check(uwe && uwe.wann === 'heute' && uwe.tage === 2 && uwe.notiz.includes('7 Einträge in 14 Tagen'), `Mahlzeit: Uwe heute, an 2 Tagen, 7 Einträge (${uwe && uwe.notiz.join(' · ')})`);
check(app('mahlzeit').zeilen.includes('KI: 9 Anfragen in 14 Tagen'), 'Mahlzeit: KI-Anfragen');
check(uwe.notiz.includes('vom Startbildschirm'), 'Mahlzeit: Uwe nutzt sie vom Startbildschirm');
check(leute('mahlzeit').join() === 'Uwe,Gerät n4zs' && app('mahlzeit').weitere.map((p) => p.name).join() === 'Gerät 9ifv',
  `Mahlzeit: ein Gerät, das nur einen Tag kurz offen war, steht neben Uwe unter „Weitere“ – eins mit Eintrag nicht (${leute('mahlzeit').join()} | ${app('mahlzeit').weitere.map((p) => p.name).join()})`);
const nurEins = M.auswerten({ heute: H, schilddruese: [{ wer: 'Gerät 1a2b', erstmals: H, zuletzt: H, tage: 1 }] }, H);
check(nurEins.find((a) => a.id === 'schilddruese').leute.length === 1, 'ein einziges Gerät mit einem Tag bleibt sichtbar (Schilddrüse)');

check(app('schilddruese').zuletzt === null && app('schilddruese').stufe === 'nie' && app('schilddruese').wann === 'noch nie', 'Schilddrüse ohne Gerät: „noch nie“, grau');
check(app('freizeit').leute.filter((p) => p.name === 'Tobi').length === 1, 'Freizeit: Tobi aus Widget und Raum ist eine Person');
check(app('freizeit').leute.find((p) => p.name === 'Tobi').wann === 'heute', 'Freizeit: „zuletzt in der App“ zählt');
check(app('freizeit').leute.some((p) => p.name.endsWith('Lea') && p.wann === 'vor 2 Tagen'), 'Freizeit: ein Haken zählt als benutzt');
check(app('freizeit').weitere.some((p) => p.name === 'Jan' && p.zuletzt === vor(20)), 'Freizeit: Jan über apps_tag beim Namen, vor 20 Tagen → „Weitere“');
check(app('freizeit').zeilen.includes('3 Personen im Raum'), 'Freizeit: Personen im Raum');
check(app('fragmal').zuletzt === vor(13) && app('fragmal').stufe === 'alt' && app('fragmal').leute.length === 1, 'Frag mal: zuletzt vor 13 Tagen, rot; Konto 1 (vor 14) nur unter „Weitere“');
check(app('widget').wann === 'heute' && app('widget').leute[0].notiz.some((n) => /^zuletzt um \d\d:\d\d Zahlen geholt$/.test(n)), 'Widget: heute, mit Uhrzeit');
check(app('bodycheck').stufe === 'nichts' && app('bodycheck').wann === 'nicht geteilt' && app('bodycheck').misstNichts.startsWith('Noch nichts geteilt')
  && apps[apps.length - 1].id === 'bodycheck', 'Body Check ohne geteiltes Tagebuch: „nicht geteilt“, steht unten, zählt nicht mit');
const reihe = apps.map((a) => a.id);
check(reihe.indexOf('schilddruese') > reihe.indexOf('fragmal') && reihe.indexOf('workout') < reihe.indexOf('bewerbungszentrale'), `Reihenfolge: zuletzt benutzt zuerst, nie danach (${reihe.join(', ')})`);

const zf = M.zusammenfassung(apps, H);
check(zf.satz === 'In den letzten 7 Tagen benutzt: 7 von 11 Apps.', `Zusammenfassung: ${zf.satz}`);
check(zf.still === `Still: Frag mal (seit ${M.datumKurz(vor(13))}), Schilddrüse (noch nie), Saga der Schildmaid (noch nie), Tutto (noch nie).`, `Still: ${zf.still}`);
check([0, 1, 2, 3, 7, 8].map((n) => M.stufe(vor(n), H)).join() === 'frisch,frisch,frisch,mittel,mittel,alt', 'Ampel: grün bis 2 Tage, gelb bis 7, dann rot');
check(M.wann(vor(1), H) === 'gestern' && M.wann(vor(3), H) === 'vor 3 Tagen', 'gestern, vor 3 Tagen');
check(M.dauer(3900) === '1 Std. 5 Min.' && M.dauer(600) === '10 Min.' && M.dauer(20) === 'unter 1 Min.' && M.dauer(7200) === '2 Std.', 'Dauer wie das Widget');
check(M.tagAus('2026-11-24T23:30:00Z') === '2026-11-25' && M.tagAus('2026-07-24T22:30:00Z') === '2026-07-25', 'ein Zeitpunkt zählt zum Tag in Berlin (Winter- und Sommerzeit)');
const leer = M.auswerten({ heute: H }, H);
check(leer.length === M.APPS.length && leer.every((a) => a.stufe === 'nie' || a.stufe === 'nichts'), 'leere Antwort: alle Karten, nichts kaputt');

// --- Ohne Browser: das geteilte Tagebuch aus Body Check
const T = await import(path.join(ORDNER, 'js', 'tagebuch.js'));
const mitBc = M.auswerten(zahlen(H), H, { bodycheck: geteilt(H) });
const bc = mitBc.find((a) => a.id === 'bodycheck');
const amy = bc.leute.find((p) => p.name === 'Amy');
check(!bc.misstNichts && bc.stufe === 'frisch' && bc.wann === 'heute', 'Body Check mit geteiltem Tagebuch: heute, grün');
check(amy && amy.tage === 3, `Amy an 3 der 14 Tage (Einträge heute und gestern, Tageswert vor 2; ein Tag nur mit 0 Gläsern und ein Tag in der Zukunft zählen nicht) – ${amy && amy.tage}`);
check(amy.notiz[0] === '5 Einträge in 14 Tagen' && /^aktualisiert heute um \d\d:\d\d$/.test(amy.notiz[1]), `Amy: Einträge und wann aktualisiert (${amy.notiz.join(' · ')})`);
check(M.zusammenfassung(mitBc, H).satz === 'In den letzten 7 Tagen benutzt: 8 von 12 Apps.', 'geteilt zählt Body Check mit: 8 von 12');
const tb = bc.tagebuecher[0];
check(tb.tage.map((t) => t.tag).join() === [vor(-1), vor(0), vor(1), vor(2), vor(20)].join(), 'die Tage, neuester zuerst');
const heuteTag = tb.tage.find((t) => t.tag === H);
check(/^(Mo|Di|Mi|Do|Fr|Sa|So) \d+\.\d+\.$/.test(heuteTag.kopf) && heuteTag.kopf === T.tagKopf(H), `der Tag heißt wie „Mi 25.11.“ (${heuteTag.kopf})`);
check(heuteTag.eintraege.map((e) => `${e.zeit} ${e.art}`).join(' | ') === '07:30 Mittel | 08:10 Essen | 10:00 Beschwerden', 'Einträge nach Uhrzeit');
check(heuteTag.eintraege[1].text === 'Haferflocken · Milchprodukte · Kaffee (Getränk) · Dinkel (Beilage) · Portion groß', `Essen mit Zutaten, Rolle und eigenem Auslöser (${heuteTag.eintraege[1].text})`);
check(heuteTag.eintraege[0].text === 'Ibuprofen 400 mg · mit/nach Essen', `Mittel (${heuteTag.eintraege[0].text})`);
check(heuteTag.eintraege[2].text.startsWith('Brennen, neuartig · Stärke 6/10 · '), `Beschwerden, eine unbekannte Kennung bleibt stehen (${heuteTag.eintraege[2].text})`);
check(heuteTag.werte.join(' · ') === 'Stimmung: gut · Schlaf: schlecht · Wasser: 6 Gläser' && heuteTag.notiz === 'guter Tag', `Tageswerte und Tagesnotiz (${heuteTag.werte.join(' · ')})`);
const gestern = tb.tage.find((t) => t.tag === vor(1));
check(gestern.eintraege.map((e) => `${e.zeit} ${e.art}: ${e.text}`).join(' | ') === '19:00 Stuhlgang: Typ 6: breiig · dringend | abends Aktivität: Laufen · anstrengend', `Stuhlgang und Aktivität mit Zeitknopf (${gestern.eintraege.map((e) => e.text).join(' | ')})`);
check(tb.mittel.join() === 'L-Thyroxin 50 µg morgens', 'die regelmäßigen Mittel');
check(T.tagebuchTage(null).length === 0 && T.tagebuchTage({ eintraege: [{ am: 'kaputt' }, null], tage: { x: {} } }).length === 0, 'ein kaputter Stand bricht nichts');
const zwei = M.auswerten({ heute: H }, H, { bodycheck: [...geteilt(H), { ...geteilt(H)[0], geraet: 'Gerät 9z8y', aktualisiert: `${vor(3)}T10:00:00Z`, stand: { eintraege: [] } }] });
check(zwei.find((a) => a.id === 'bodycheck').tagebuecher.length === 2, 'zwei geteilte Geräte: zwei Tagebücher');
check(M.auswerten({ heute: H }, H, { bodycheck: [{ name: 'Amy', stand: null }] }).find((a) => a.id === 'bodycheck').misstNichts, 'eine Zeile ohne Stand gilt als nicht geteilt');

// --- Ohne Browser: Uwes Werte aus Mahlzeit (Meine Apps a4)
const W = await import(path.join(ORDNER, 'js', 'werte.js'));
const mitMz = M.auswerten(zahlen(H), H, { mahlzeit: uweWerte(H) });
const mz = mitMz.find((a) => a.id === 'mahlzeit');
check(mz.werteBuecher.length === 1 && mz.werteBuecher[0].wer === 'Uwe', 'Mahlzeit: ein Verlauf für Uwe; ein Gerät nur mit Uhr-Zeilen (Test) nicht');
const wb = mz.werteBuecher[0];
check(wb.ueberblick.join(' | ') === `Gewicht am ${M.datumKurz(H)}: 124,6 kg (seit ${M.datumKurz(vor(20))}: −1,4 kg) | Blutzucker am ${M.datumKurz(vor(4))}: 140 mg/dl um 18:30, nach dem Essen · 2 Messungen | Blutdruck am ${M.datumKurz(H)}: 131/82 um 07:20 · Puls 68 · 2 Messungen | HbA1c am ${M.datumKurz(vor(9))}: 7,1 % | Schlaf am ${M.datumKurz(H)}: 7 Std. 10 Min. | Schritte am ${M.datumKurz(vor(1))}: 4.210 ⌚ | Essen am ${M.datumKurz(H)}: 1.250 kcal, 2 Einträge`,
  `Überblick: letzter Wert je Art, beim Gewicht der Unterschied (${wb.ueberblick.join(' | ')})`);
check(wb.tage.map((t) => t.tag).join() === [H, vor(1), vor(2), vor(4), vor(5), vor(9), vor(20)].join(), 'die Tage, neuester zuerst (auch ein Tag nur mit Essen)');
const t0 = wb.tage[0];
check(t0.werte.join(' | ') === 'Gewicht 124,6 kg | Blutdruck 131/82 um 07:20 · Puls 68 | Schlaf 7 Std. 10 Min.' && t0.zahlen === '1 × Sport', `heute: Werte und Zahlen des Lebenszeichens, ohne die Zahl der Einträge, wenn das Essen dasteht (${t0.werte.join(' | ')} / ${t0.zahlen})`);
check(t0.essen.map((e) => `${e.zeit}: ${e.text}`).join(' | ') === 'morgens: Haferbrei (75 g × 2) · 550 kcal 🌾 | mittags: Döner (1 Stück) · 700 kcal' && t0.kcal === 1250,
  `heute: das Essen nach Tageszeit, mit Portion, Menge, Kalorien, Hafer (${t0.essen.map((e) => e.text).join(' | ')})`);
check(wb.essenGeteilt && !M.auswerten(zahlen(H), H, { mahlzeit: uweWerte(H).map((e) => ({ ...e, essen: [] })) }).find((a) => a.id === 'mahlzeit').werteBuecher[0].essenGeteilt, 'weiß, ob das Essen geteilt ist');
const t4 = wb.tage.find((t) => t.tag === vor(4));
check(t4.werte.join(' | ') === 'Blutzucker 95 mg/dl um 07:40, nüchtern | Blutzucker 140 mg/dl um 18:30, nach dem Essen | Blutdruck 138/86 um 07:45', `zwei Blutzucker an einem Tag, nach Uhrzeit, dahinter der Blutdruck ohne Puls (${t4.werte.join(' | ')})`);
// Meine Apps a8 – Tobi, 1.12.2026: „Ja, Blutdruck auch in Meine Apps“.
check(W.wertText({ art: 'druck', wert: 135, dia: 85, puls: 72, uhr: '07:20' }) === '135/85 um 07:20 · Puls 72' && W.wertText({ art: 'druck', wert: '128', dia: '82', puls: null }) === '128/82' && W.wertText({ art: 'druck', wert: 135 }) === '', 'Blutdruck als Text: „135/85 um 07:20 · Puls 72“, ohne Puls „128/82“; ohne unteren Wert nichts');
check(![...wb.ueberblick, ...wb.tage.flatMap((t) => t.werte)].join().match(/199|undefined|null/), 'ein Blutdruck ohne unteren Wert erscheint nicht – kein „undefined“, kein „null“');
const sqlText = readFileSync(path.join(ORDNER, 'tools', 'apps-uebersicht.sql'), 'utf8');
check(/'dia', w\.dia, 'puls', w\.puls/.test(sqlText), 'mahlzeit_lesen gibt den unteren Wert und den Puls mit aus');

// a9: die Wette mit Uwe (Mahlzeit v35) – oben in der Karte, ohne Aufklappen.
const mitWette = (w) => M.auswerten(zahlen(H), H, { mahlzeit: uweWerte(H).map((e) => (e.wer === 'Uwe' ? { ...e, wette: w } : e)) }).find((a) => a.id === 'mahlzeit').zeilen;
check(mitWette({ antwort: 'nein', am: vor(2) }).includes(`💶 Wette: Uwe hat am ${M.datumKurz(vor(2))} Nein gesagt.`), 'Wette: Nein');
check(mitWette({ antwort: 'ja', am: H, start: vor(-1), ende: vor(-28), ok_tage: [], zurueck: 0 }).some((z) => z.includes('Ja gesagt') && z.includes('200 €') && z.includes(M.datumKurz(vor(-1)))), 'Wette: Ja, geht morgen los');
const lauf = mitWette({ antwort: 'ja', am: vor(6), start: vor(5), ende: vor(-22), ok_tage: [vor(5), vor(2)], zurueck: 20 });
check(lauf.includes(`💶 Wette mit Uwe: Tag 6 von 28 · 2 Tage geschafft (zuletzt ${M.datumKurz(vor(2))}) – bisher 20 € an ihn zurück.`), `Wette läuft: Tag, Tage, Betrag (${lauf.join(' | ')})`);
const aus28 = mitWette({ antwort: 'ja', am: vor(40), start: vor(39), ende: vor(12), ok_tage: [vor(30)], zurueck: 10 });
check(aus28.some((z) => z.includes('vorbei') && z.includes('1 von 28') && z.includes('10 € an ihn zurück') && z.includes('190 € bleiben bei dir')), 'Wette vorbei: Abrechnung');
check(!mitWette(null).some((z) => z.includes('Wette')), 'ohne Wette: nichts');
check(/'wette', \(/.test(sqlText) && /union select geraet from mahlzeit_wette/.test(sqlText), 'mahlzeit_lesen gibt die Wette mit aus');
const t1 = wb.tage.find((t) => t.tag === vor(1));
check(t1.werte.join(' | ') === 'Schritte 4.210 ⌚' && t1.zahlen === '3 Einträge · 3 × Hafer', `die Uhr nur, wo die App für den Tag nichts hat (${t1.werte.join(' | ')})`);
check(W.werteTage(null).length === 0 && W.werteUeberblick({ werte: [{ art: 'gewicht', tag: 'x', wert: 'y' }] }).length === 0, 'kaputte Werte brechen nichts');
check(M.auswerten({ heute: H }, H).find((a) => a.id === 'mahlzeit').werteBuecher.length === 0, 'ohne mahlzeit_lesen kein Verlauf');

// --- Ohne Browser: Uhrzeiten in Frag mal (Meine Apps a10)
// Tobi, 17.12.2026: „ich will sehen können zu welchen Uhrzeiten Amy die KI app nutzt“. amy-chat merkt sich
// seit dem 17.12. je Anfrage Zeit und Art (fragmal_nutzung); apps_uebersicht schickt sie als fragmal_zeiten.
const U = await import(path.join(ORDNER, 'js', 'uhrzeiten.js'));
/** fragmal_zeiten, wie apps_uebersicht sie schickt (Zeiten in UTC; H liegt in der Winterzeit). */
function fragmalZeiten(heute) {
  const v = (n) => vor(n, heute);
  const z = (tag, uhr, art, wer = 'Amy', konto = 1) => ({ konto, wer, zeit: `${tag}T${uhr}:00+00:00`, art });
  return [
    z(v(0), '11:54', 'offen'), z(v(0), '11:56', 'frage'), z(v(0), '12:20', 'frage'), // Berlin 12:54–13:20 · 2 Fragen
    z(v(0), '17:02', 'offen'), // 18:02 · nur geöffnet
    z(v(1), '19:30', 'offen'), z(v(1), '19:31', 'frage'), // 20:30–20:31 · 1 Frage
    z(v(3), '22:40', 'offen'), z(v(3), '22:50', 'offen'), // 23:40–23:50 · nur geöffnet
    z(v(3), '23:05', 'frage'), // 00:05 – schon der nächste Tag in Berlin
    z(v(20), '08:00', 'offen'), // älter als 14 Tage
    z(v(2), '07:00', 'frage', 'Tobi', 2),
    z(v(5), '10:00', 'offen', null, 3),
  ];
}
const fzAb = M.letzteTage(H)[0];
const ub = U.uhrzeiten(fragmalZeiten(H), H, fzAb);
check(ub.map((u) => u.wer).join() === 'Amy,Tobi,Konto 3', `je Person, zuletzt da zuerst; ohne Namen „Konto 3“ (${ub.map((u) => u.wer).join()})`);
const ua = ub[0];
check(ua.ueberblick.join(' | ') === 'Zuletzt heute um 18:02 | In 14 Tagen: 5 Besuche an 4 Tagen, 4 Fragen | Nach Tageszeit: abends 2 · nachts 2 · mittags 1',
  `Amy: Überblick (${ua.ueberblick.join(' | ')})`);
check(ua.stunden.length === 24 && [0, 12, 13, 18, 20, 23].every((h) => ua.stunden[h] === 1) && ua.stunden.reduce((a, b) => a + b, 0) === 6,
  `der Streifen 0–24 Uhr: je Stunde an wie vielen Tagen, nur die letzten 14 (${ua.stunden.join('')})`);
check(ua.tage.map((t) => t.tag).join() === [0, 1, 2, 3, 20].map((n) => vor(n)).join(), 'die Tage, neuester zuerst – 00:05 zählt zum nächsten Tag');
check(ua.tage[0].kopf === T.tagKopf(H) && ua.tage[0].summe === '2 Besuche · 2 Fragen'
  && ua.tage[0].besuche.map((b) => `${b.zeit} ${b.text}`).join(' | ') === '12:54–13:20 2 Fragen | 18:02 nur geöffnet',
  `heute: zwei Besuche, unter 30 Minuten Pause gehört zusammen (${ua.tage[0].besuche.map((b) => `${b.zeit} ${b.text}`).join(' | ')})`);
check(ua.tage[3].besuche[0].zeit === '23:40–23:50' && ua.tage[3].summe === '1 Besuch · nur geöffnet' && ua.tage[2].summe === '1 Besuch · 1 Frage', 'nur geöffnet, und eine Frage nach Mitternacht für sich');
const pausen = U.besuche(U.zeitpunkte([{ zeit: `${H}T10:00:00Z` }, { zeit: `${H}T10:29:00Z` }, { zeit: `${H}T11:00:00Z`, art: 'frage' }]));
check(pausen.length === 2 && U.besuchText(pausen[0]).zeit === '11:00–11:29' && U.besuchText(pausen[1]).text === '1 Frage', 'Besuche: 29 Minuten Pause gehört zusammen, 31 nicht');
check(U.zeitpunkte([{ zeit: '2026-07-24T22:30:00Z' }])[0].tag === '2026-07-25' && U.zeitpunkte([{ zeit: '2026-07-24T22:30:00Z' }])[0].uhr === '00:30', 'Uhrzeit in Berlin, auch in der Sommerzeit');
check(U.uhrzeiten([{ zeit: 'kaputt' }, null, { wer: 'Amy' }], H, fzAb).length === 0 && U.uhrzeiten(null, H, fzAb).length === 0, 'kaputte Zeilen brechen nichts');
check([4, 5, 11, 14, 18, 23, 0].map(U.tageszeit).join() === 'nachts,morgens,mittags,nachmittags,abends,nachts,nachts', 'Tageszeiten: morgens ab 5, mittags ab 11, nachmittags ab 14, abends ab 18, nachts ab 23');

const benannt = (heute) => ({
  ...zahlen(heute),
  fragmal_konten: zahlen(heute).fragmal_konten.map((k) => ({ ...k, wer: k.nr === 1 ? 'Amy' : 'Tobi' })),
  fragmal_zeiten: fragmalZeiten(heute),
});
const fm = M.auswerten(benannt(H), H).find((a) => a.id === 'fragmal');
const amyFm = fm.leute.find((p) => p.name === 'Amy');
check(fm.zuletzt === H && fm.stufe === 'frisch' && amyFm && amyFm.tage === 4 && amyFm.notiz[0] === 'zuletzt um 18:02', `Frag mal: Amy heute, an 4 Tagen, mit Uhrzeit (${amyFm && amyFm.notiz.join(' · ')})`);
check(fm.leute.find((p) => p.name === 'Tobi').notiz[0] === `zuletzt am ${M.datumKurz(vor(2))} um 08:00`, 'Frag mal: Tobi mit Tag und Uhrzeit');
check(![...fm.leute, ...fm.weitere].some((p) => /^Konto [12]$/.test(p.name)), 'mit Namen aus fragmal_name kein „Konto 1“ oder „Konto 2“ mehr');
check(fm.uhrBuecher.length === 3 && M.auswerten({ heute: H }, H).find((a) => a.id === 'fragmal').uhrBuecher.length === 0, 'je Person ein aufklappbarer Verlauf, ohne Zeiten keiner');
check(/'fragmal_zeiten', coalesce\(\(\s*select jsonb_agg\(jsonb_build_object\('konto', kn\.nr, 'wer', f\.name, 'zeit', z\.zeit, 'art', z\.art\)/.test(sql)
  && /from fragmal_nutzung z/.test(sql) && /create table if not exists fragmal_name/.test(sql) && /'nr', nr, 'wer', wer/.test(sql),
  'apps_uebersicht schickt fragmal_zeiten und die Namen aus fragmal_name');
check(!/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(sql), 'im SQL keine Nutzer-ID');

// --- Ohne Browser: Saga der Schildmaid (Meine Apps a11)
// Tobi, 18.12.2026: „Ich will das Wikinger Spiel, also obs genutzt wird usw auch in der Master Übersicht haben“.
// Das Spiel gleicht beim Spielen alle 25 Sekunden seinen Spielstand ab; ein Trigger merkt sich je zwei Minuten
// Uhrzeit, Spielzeit, Kapitel und Aufgabe (saga_nutzung). apps_uebersicht schickt saga und saga_zeiten.
/** saga_zeiten, wie apps_uebersicht sie schickt (UTC; H liegt in der Winterzeit, Berlin = UTC + 1). */
function sagaZeiten(heute) {
  const v = (n) => vor(n, heute);
  const z = (tag, uhr, spielzeit, ch, qi, wer = 'Amy') => ({ wer, zeit: `${tag}T${uhr}:00+00:00`, spielzeit, ch, qi });
  return [
    z(v(20), '10:00', 480, 1, 0), // älter als 14 Tage, der erste Zeitpunkt: davor ist nichts bekannt
    z(v(1), '19:00', 500, 1, 5), z(v(1), '19:20', 1700, 2, 0), // Berlin 20:00–20:20 · 20 Min. · Kapitel 1 → 2
    z(v(0), '17:00', 1760, 2, 0), z(v(0), '17:10', 2300, 2, 1), z(v(0), '17:14', 2540, 2, 2), // 18:00–18:14 · 14 Min.
    z(v(3), '08:00', 30, 1, 0, 'Spielstand 9C1D'), z(v(3), '08:05', 330, 1, 1, 'Spielstand 9C1D'),
  ];
}
const sagaStaende = (heute) => [
  { wer: 'Amy', held: 'Amy', erstellt: `${vor(20, heute)}T10:00:00Z`, geaendert: `${heute}T17:14:00Z`, fassung: 7, ch: 2, qi: 2, ruhm: 120, done: false, spielzeit: 2540.4 },
  { wer: 'Spielstand 9C1D', held: '<img src=x onerror="__boese6=1">Freya', erstellt: `${vor(3, heute)}T08:00:00Z`, geaendert: `${vor(3, heute)}T08:05:00Z`, fassung: 6, ch: 1, qi: 1, ruhm: 5, done: false, spielzeit: 330 },
];
const sz = U.uhrzeiten(sagaZeiten(H), H, fzAb, 'saga');
check(sz.map((u) => u.wer).join() === 'Amy,Spielstand 9C1D', `Saga: je Spielstand, zuletzt gespielt zuerst (${sz.map((u) => u.wer).join()})`);
const sa = sz[0];
check(sa.ueberblick.join(' | ') === 'Zuletzt heute um 18:14 | In 14 Tagen: 2-mal gespielt an 2 Tagen, zusammen 34 Min. | Nach Tageszeit: abends 2',
  `Saga: Überblick mit Spielzeit statt Fragen (${sa.ueberblick.join(' | ')})`);
check(sa.stunden[18] === 1 && sa.stunden[20] === 1 && sa.stunden.reduce((a, b) => a + b, 0) === 2, `Saga: der Streifen 0–24 Uhr (${sa.stunden.join('')})`);
const saTexte = sa.tage.map((t) => `${t.summe} – ${t.besuche.map((b) => `${b.zeit} ${b.text}`).join(' | ')}`);
check(saTexte.join(' // ') === [
  'einmal gespielt · 14 Min. – 18:00–18:14 14 Min. gespielt · Kapitel 2: Aufgabe 1 → 3',
  'einmal gespielt · 20 Min. – 20:00–20:20 20 Min. gespielt · Kapitel 1 → 2',
  'einmal gespielt · unter 1 Min. – 11:00 unter 1 Min. gespielt',
].join(' // '), `Saga: je Tag, wie lange und wie weit – gezählt ab dem Abgleich davor (${saTexte.join(' // ')})`);
check(sz[1].tage[0].besuche[0].text === '5 Min. gespielt · Kapitel 1: Aufgabe 1 → 2', `Saga: der erste Abgleich zählt erst ab da (${sz[1].tage[0].besuche[0].text})`);
const neueSaga = U.besuche(U.zeitpunkte([{ zeit: `${H}T10:00:00Z`, spielzeit: 3000, ch: 3, qi: 1 }, { zeit: `${H}T10:05:00Z`, spielzeit: 120, ch: 1, qi: 0 }]));
check(neueSaga.length === 1 && neueSaga[0].sekunden === 120 && U.besuchText(neueSaga[0], 'saga').text === '2 Min. gespielt · Kapitel 3 → 1',
  'Saga: eine neu begonnene Saga zählt ab 0, nicht rückwärts');
check(U.uhrzeiten([{ wer: 'Amy', zeit: `${H}T10:00:00Z`, spielzeit: 'kaputt', ch: null }], H, fzAb, 'saga')[0].tage[0].besuche[0].text === 'unter 1 Min. gespielt', 'Saga: kaputte Zahlen brechen nichts');
check(U.besuchText({ von: '10:00', bis: '10:00', fragen: 1, sekunden: 0 }).text === '1 Frage', 'Frag mal bleibt bei Fragen');

// --- Ohne Browser: wann die Sachen-App offen ist (Meine Apps a15)
// Tobi, 21.12.2026: „Marielle war drin aber hier wirds nicht angezeigt“ – die Karte kannte nur Änderungen
// (aus Tobis Boxenstopp). Seit Sachen v27 meldet die App selbst, wann sie offen ist (sachen_nutzung, je
// zwei Minuten eine Zeile); apps_uebersicht schickt sachen_zeiten. Erfundene Zeiten.
/** sachen_zeiten, wie apps_uebersicht sie schickt (UTC; Berlin = UTC + 1). */
function sachenZeiten(heute) {
  const v = (n) => vor(n, heute);
  const z = (tag, uhr, wer = 'Marielle') => ({ wer, zeit: `${tag}T${uhr}:00+00:00` });
  return [
    z(v(0), '17:00'), z(v(0), '17:02'), z(v(0), '17:04'), z(v(0), '17:12'), // Berlin 18:00–18:12 · 12 Min. offen
    z(v(2), '08:30'), // 09:30 · kurz geöffnet
    z(v(1), '19:00', 'Amy'), z(v(1), '19:02', 'Amy'),
    z(v(0), '10:00', 'Tobi'),
  ];
}
const xz = U.uhrzeiten(sachenZeiten(H), H, fzAb, 'sachen');
check(xz.map((u) => u.wer).join() === 'Marielle,Tobi,Amy', `Sachen: je Person, zuletzt offen zuerst (${xz.map((u) => u.wer).join()})`);
check(xz[0].ueberblick.join(' | ') === 'Zuletzt heute um 18:12 | In 14 Tagen: 2 Besuche an 2 Tagen, zusammen 12 Min. offen | Nach Tageszeit: morgens 1 · abends 1',
  `Sachen: Überblick mit „offen“ statt Fragen (${xz[0].ueberblick.join(' | ')})`);
const xzTexte = xz[0].tage.map((t) => `${t.summe} – ${t.besuche.map((b) => `${b.zeit} ${b.text}`).join(' | ')}`);
check(xzTexte.join(' // ') === '1 Besuch · 12 Min. offen – 18:00–18:12 12 Min. offen // 1 Besuch · kurz geöffnet – 09:30 kurz geöffnet',
  `Sachen: je Tag, wie lange offen – ein einzelner Zeitpunkt „kurz geöffnet“ (${xzTexte.join(' // ')})`);
check(xz[1].ueberblick[1] === 'In 14 Tagen: 1 Besuch an 1 Tag' && xz[2].tage[0].besuche[0].text === '2 Min. offen', `Sachen: ohne Dauer kein „zusammen“ (${xz[1].ueberblick[1]}; ${xz[2].tage[0].besuche[0].text})`);
check(xz[0].stunden[18] === 1 && xz[0].stunden[9] === 1 && xz[0].stunden.reduce((a, b) => a + b, 0) === 2, `Sachen: der Streifen 0–24 Uhr (${xz[0].stunden.join('')})`);
const mitSachen = M.auswerten({ ...zahlen(H), sachen_zeiten: sachenZeiten(H) }, H).find((a) => a.id === 'sachen');
const marX = mitSachen.leute.find((p) => p.name === 'Marielle');
const amyX = mitSachen.leute.find((p) => p.name === 'Amy');
const tobiX = mitSachen.leute.find((p) => p.name === 'Tobi');
check(marX && marX.wann === 'heute' && marX.tage === 3 && marX.notiz.join(' · ') === 'zuletzt um 18:12 · 2 Änderungen in 14 Tagen · eigene Sachen',
  `Sachen: Marielle heute offen, an 3 Tagen (offen oder geändert), mit Uhrzeit und Änderungen (${marX && `${marX.wann} · ${marX.tage} · ${marX.notiz.join(' · ')}`})`);
check(amyX && amyX.tage === 3 && amyX.notiz[0] === `zuletzt am ${M.datumKurz(vor(1))} um 20:02`, `Sachen: Amy, zuletzt gestern offen (${amyX && amyX.notiz.join(' · ')})`);
check(tobiX && tobiX.link && tobiX.link.href === '../Boxenstopp/#dashboard=Tobi' && marX.link.href === '../Boxenstopp/#dashboard=Marielle', 'Sachen: auch wer nur geöffnet hat, bekommt „Eingetragenes ansehen“');
check(mitSachen.uhrBuecher.length === 3 && M.auswerten({ heute: H }, H).find((a) => a.id === 'sachen').uhrBuecher.length === 0, 'Sachen: je Person ein aufklappbarer Verlauf, ohne Zeiten keiner');
const nurOffen = M.auswerten({ heute: H, sachen_zeiten: [{ wer: 'Marielle', zeit: `${H}T09:00:00Z` }] }, H).find((a) => a.id === 'sachen');
check(nurOffen.stufe === 'frisch' && nurOffen.leute.length === 1 && nurOffen.leute[0].notiz[0] === 'zuletzt um 10:00', 'Sachen: nur geöffnet, nichts geändert – steht trotzdem da (das fehlte Tobi)');
check(/'sachen_zeiten', coalesce\(\(/.test(sql) && /from sachen_nutzung n where n\.zeit >= ab/.test(sql)
  && /create table if not exists sachen_nutzung/.test(sql) && /create or replace function sachen_lebenszeichen\(p_geraet text, p_wer text, p_zeiten jsonb\)/.test(sql)
  && /grant execute on function sachen_lebenszeichen\(text, text, jsonb\) to anon/.test(sql),
  'apps_uebersicht schickt sachen_zeiten, sachen_lebenszeichen nimmt sie an');
const lzSql = sql.slice(sql.indexOf('create or replace function sachen_lebenszeichen'));
check(/on conflict \(geraet, eimer\) do nothing/.test(lzSql) && /interval '30 days'/.test(lzSql) && /\^\[a-z0-9\]\{16,40\}\$/.test(lzSql), 'sachen_lebenszeichen: nichts doppelt, nur 30 Tage zurück, Kennung geprüft');

// --- Ohne Browser: was in der Sachen-App passiert (Meine Apps a16)
// Tobi, 25.12.2026, mit einem Bild von „Uhrzeiten von Marielle“: „Kann man nicht machen dass ich genau sehen
// kann was sie so macht?“ Nach „Okay“ in der App (Sachen v29) schickt apps_uebersicht sachen_tun. Erfunden.
/** sachen_tun, wie apps_uebersicht sie schickt (UTC; Berlin = UTC + 1). */
function sachenTun(heute) {
  const t = (uhr, was, name = '', mehr = '', tag = vor(0, heute)) => ({ wer: 'Marielle', zeit: `${tag}T${uhr}+00:00`, was, name, mehr });
  return [
    t('17:01:00', 'alle'),
    t('17:02:00', 'liste', 'Schuhe'),
    t('17:03:00', 'sache', 'Rote Stiefel', 'Schuhe'),
    t('17:03:30', 'sache', 'Rote Stiefel', 'Schuhe'), // dasselbe noch einmal: eine Zeile
    t('17:05:00', 'geaendert', 'Rote Stiefel', 'Notiz, Foto'),
    t('17:06:00', 'neu', 'Lederjacke', 'Jacken'),
    t('17:08:00', 'weg', 'Alte Mütze', 'Mützen'),
    t('17:09:00', 'liste_neu', 'Taschen'),
    t('17:10:00', 'filter', 'Only', 'Marke'),
    t('17:11:00', 'kaputt', 'gibt es nicht'), // unbekannt: zählt nicht als Zeile
    t('12:00:00', 'sache', '<img src=x onerror=window.__boese7=1>', ''), // allein: ein eigener Besuch
  ];
}
check(typeof U.tunText === 'function' && typeof U.tunZeilen === 'function', 'Sachen: tunText und tunZeilen gibt es');
const tz = typeof U.tunText === 'function' ? U.uhrzeiten([...sachenZeiten(H), ...sachenTun(H)], H, fzAb, 'sachen') : [];
const tzMar = tz.find((u) => u.wer === 'Marielle');
const tzBesuch = tzMar ? tzMar.tage[0].besuche.find((b) => b.zeit === '18:00–18:12') : null;
const tzZeilen = tzBesuch && tzBesuch.tun ? tzBesuch.tun.map((z) => `${z.zeit} ${z.text}`) : [];
check(tzZeilen.join(' | ') === '18:01 alle Listen angesehen | 18:02 Liste „Schuhe“ geöffnet | 18:03 „Rote Stiefel“ angesehen · Schuhe | 18:05 „Rote Stiefel“ geändert: Notiz, Foto | 18:06 neu: „Lederjacke“ · Jacken | 18:08 „Alte Mütze“ gelöscht · Mützen | 18:09 Liste „Taschen“ angelegt | 18:10 Marke „Only“ angesehen',
  `Sachen: unter dem Besuch, was passiert ist – mit Uhrzeit, Doppeltes einmal, Unbekanntes nicht (${tzZeilen.join(' | ')})`);
check(tzBesuch && tzBesuch.text === '12 Min. offen · 4 Änderungen', `Sachen: der Besuch zählt die Änderungen (${tzBesuch && tzBesuch.text})`);
check(tzMar && tzMar.ueberblick.join(' | ') === 'Zuletzt heute um 18:12 | In 14 Tagen: 3 Besuche an 2 Tagen, zusammen 12 Min. offen, 4 Änderungen | Nach Tageszeit: morgens 1 · mittags 1 · abends 1',
  `Sachen: Überblick mit Änderungen, ein Schritt ohne Lebenszeichen ist ein eigener Besuch (${tzMar && tzMar.ueberblick.join(' | ')})`);
check(tzMar && tzMar.tage[0].summe === '2 Besuche · 12 Min. offen · 4 Änderungen', `Sachen: je Tag mit Änderungen (${tzMar && tzMar.tage[0].summe})`);
const tzAllein = tzMar ? tzMar.tage[0].besuche.find((b) => b.zeit === '13:00') : null;
check(tzAllein && tzAllein.text === 'kurz geöffnet' && tzAllein.tun.length === 1 && tzAllein.tun[0].text === '„<img src=x onerror=window.__boese7=1>“ angesehen', 'Sachen: der Name bleibt Text (die Ansicht setzt ihn mit esc)');
const vieleTun = Array.from({ length: 50 }, (_, i) => ({ uhr: '10:00', was: 'liste', name: `Liste ${i}` }));
const viele = typeof U.tunZeilen === 'function' ? U.tunZeilen({ tun: vieleTun }) : [];
check(viele.length === 40 && viele.at(-1).text === '+ 11 weitere' && viele[38].text === 'Liste „Liste 38“ geöffnet', `Sachen: höchstens 40 Zeilen je Besuch, dann „+ N weitere“ (${viele.length}, ${viele.at(-1) && viele.at(-1).text})`);
check(U.uhrzeiten(sachenZeiten(H), H, fzAb, 'sachen')[0].tage[0].besuche.every((b) => Array.isArray(b.tun) && !b.tun.length), 'Sachen: ohne „Okay“ (kein sachen_tun) bleibt es bei den Uhrzeiten');
const mitTun = M.auswerten({ ...zahlen(H), sachen_zeiten: sachenZeiten(H), sachen_tun: sachenTun(H) }, H).find((a) => a.id === 'sachen');
const mitTunMar = mitTun.uhrBuecher.find((u) => u.wer === 'Marielle');
check(mitTunMar && mitTunMar.tage[0].besuche.some((b) => b.tun && b.tun.length === 8), 'auswerten: sachen_tun kommt zu den Uhrzeiten von Marielle');
check(M.auswerten({ heute: H, sachen_tun: 'kaputt' }, H).find((a) => a.id === 'sachen').uhrBuecher.length === 0, 'auswerten: kaputtes sachen_tun bricht nichts');
const tunSql = sql.slice(sql.indexOf('create or replace function sachen_tun_melden'));
check(/'sachen_tun', coalesce\(\(/.test(sql) && /from sachen_tun where zeit >= ab order by zeit desc limit 3000/.test(sql)
  && /create table if not exists sachen_tun \(/.test(sql) && /alter table sachen_tun enable row level security/.test(sql)
  && /grant execute on function sachen_tun_melden\(text, text, jsonb\) to anon/.test(sql) && /grant execute on function sachen_tun_loeschen\(text\) to anon/.test(sql),
  'apps_uebersicht schickt sachen_tun; sachen_tun_melden nimmt an, sachen_tun_loeschen löscht („Lieber nicht“)');
check(/on conflict \(geraet, nr\) do nothing/.test(tunSql) && /interval '30 days'/.test(tunSql) && /t\.was in \('alle', 'liste', 'sache', 'filter', 'neu', 'geaendert', 'weg', 'liste_neu', 'liste_geaendert', 'liste_weg'\)/.test(tunSql)
  && /, 80\) name/.test(tunSql) && /, 120\) mehr/.test(tunSql),
  'sachen_tun_melden: nichts doppelt, nur 30 Tage zurück, nur bekannte Arten, Namen gekürzt');

const mitSaga = M.auswerten({ ...benannt(H), saga: sagaStaende(H), saga_zeiten: sagaZeiten(H) }, H);
const sg = mitSaga.find((a) => a.id === 'saga');
const amySg = sg.leute.find((p) => p.name === 'Amy');
check(sg.zuletzt === H && sg.stufe === 'frisch' && amySg && amySg.tage === 2, `Saga: heute gespielt, Amy an 2 von 14 Tagen (${amySg && amySg.tage})`);
check(amySg.notiz.join(' · ') === 'zuletzt um 18:14 · Kapitel 2 von 5 (Jugend), Aufgabe 3 · 42 Min. gespielt · Version 7', `Saga: in der Zeile, wie weit (${amySg.notiz.join(' · ')})`);
const andererSg = sg.leute.find((p) => p.name === 'Spielstand 9C1D');
check(andererSg && andererSg.notiz.includes('Heldin „<img src=x onerror="__boese6=1">Freya“'), 'Saga: ohne Namen „Spielstand 9C1D“, mit dem Namen der Heldin');
check(M.sagaStand({ done: true, ch: 5, qi: 3, spielzeit: 7200 }).join(' · ') === 'Saga vollendet · 2 Std. gespielt' && M.sagaStand(null).length === 0
  && M.sagaStand({ ch: 'x', qi: -1, spielzeit: 'y', fassung: '' }).length === 0, 'Saga: vollendet, und Kaputtes zeigt nichts');
check(sg.uhrBuecher.length === 2 && M.auswerten({ heute: H }, H).find((a) => a.id === 'saga').uhrBuecher.length === 0, 'Saga: je Spielstand ein aufklappbarer Verlauf, ohne Zeiten keiner');
const leerSaga = M.auswerten({ heute: H }, H).find((a) => a.id === 'saga');
check(leerSaga.stufe === 'nie' && leerSaga.wann === 'noch nie' && leerSaga.leer.startsWith('Noch auf keinem Gerät gespielt'), 'Saga ohne Spielstand: „noch nie“, mit Erklärung');
check(M.APPS.find((a) => a.id === 'saga').pfad === '../Saga/', 'Saga: „Öffnen“ führt ins Spiel');
check(/'saga', coalesce\(\(\s*select jsonb_agg\(jsonb_build_object\('wer', apps_wer\('saga', encode\(s\.code_hash, 'hex'\)\)/.test(sql)
  && /'saga_zeiten', coalesce\(\(/.test(sql) && /from saga_nutzung n where n\.zeit >= ab/.test(sql)
  && /create table if not exists saga_nutzung/.test(sql) && /create table if not exists saga_name/.test(sql)
  && /create trigger saga_nutzung after insert or update on saga_spielstaende/.test(sql)
  && /when app = 'saga' then coalesce\(\(select n\.name from saga_name n/.test(sql),
  'apps_uebersicht schickt saga und saga_zeiten, ein Trigger merkt sich die Zeiten, Namen aus saga_name');
const sagaTrigger = sql.slice(sql.indexOf('create or replace function saga_nutzung_merken'), sql.indexOf('create trigger saga_nutzung'));
check(/exception when others then/.test(sagaTrigger) && /return null;/.test(sagaTrigger), 'der Trigger fängt jeden eigenen Fehler ab – das Speichern im Spiel geht immer durch');
check(!/[0-9a-f]{64}/i.test(sql) && !/'[A-HJ-NP-Z2-9]{12}'/.test(sql), 'im SQL kein Spiel-Code und kein Hash');

// --- Ohne Browser: Tutto (Meine Apps a17)
// Tobi, 30.12.2026: „Außerdem will ich die Nutzung im Detail unter meine Apps sehen können“. Tutto (ab Fassung
// t3) fragt jeden einmal „Darf Tobi sehen, wie du spielst?“. Erst nach „Okay“ – und von Tobis eigenen Geräten –
// kommen Name, Zeitpunkte mit Ort (tutto_zeiten) und was passiert (tutto_tun); von allen anderen nur Zahlen je
// Tag ohne Namen (tutto_tage). Erfundene Zeiten (UTC; Berlin = UTC + 1).
const KIM_BOESE = '<img src=x onerror="window.__boese8=1">Kim';
function tuttoDaten(heute) {
  const z = (n, uhr) => `${vor(n, heute)}T${uhr}:00Z`;
  return {
    tutto: [
      { wer: 'Tobi', fassung: 't3', als_app: true, erstmals: z(3, '09:00'), zuletzt: z(0, '17:26') },
      { wer: KIM_BOESE, fassung: 't3', als_app: false, erstmals: z(1, '19:00'), zuletzt: z(1, '19:10') },
      { wer: 'Gerät 3F2A', fassung: 'kaputt<b>', als_app: false, erstmals: z(20, '08:00'), zuletzt: z(20, '08:00') },
    ],
    tutto_zeiten: [
      ...['17:00', '17:02', '17:04'].map((u) => ({ wer: 'Tobi', zeit: z(0, u), wo: 'start' })),
      ...['17:04', '17:06'].map((u) => ({ wer: 'Tobi', zeit: z(0, u), wo: 'lobby' })),
      ...['17:06', '17:08', '17:10', '17:12', '17:14', '17:16', '17:18', '17:20'].map((u) => ({ wer: 'Tobi', zeit: z(0, u), wo: 'tisch' })),
      ...['17:22', '17:24', '17:26'].map((u) => ({ wer: 'Tobi', zeit: z(0, u), wo: 'training' })),
      { wer: 'Tobi', zeit: z(1, '06:30'), wo: 'start' },
      { wer: 'Tobi', zeit: z(1, '06:31'), wo: 'keller' },
      ...['19:00', '19:02', '19:10'].map((u) => ({ wer: KIM_BOESE, zeit: z(1, u), wo: 'tisch' })),
      { wer: 'Gerät 3F2A', zeit: z(20, '08:00'), wo: 'start' },
    ],
    tutto_tun: [
      { wer: 'Tobi', zeit: z(0, '17:04'), was: 'tisch_neu', mehr: '' },
      { wer: 'Tobi', zeit: z(0, '17:06'), was: 'partie_start', mehr: '3 am Tisch, davon 1 Bot' },
      { wer: 'Tobi', zeit: z(0, '17:20'), was: 'partie_ende', mehr: 'gewonnen · 6.200 Punkte · 3 am Tisch, davon 1 Bot · 14 Runden' },
      { wer: 'Tobi', zeit: z(0, '17:26'), was: 'training_ende', mehr: 'verloren · 4.300 : 6.150 · 13 Runden · 14 von 18 Entscheidungen optimal' },
      { wer: 'Tobi', zeit: z(0, '17:26'), was: 'geheim', mehr: 'gibt es nicht' },
      { wer: KIM_BOESE, zeit: z(1, '19:00'), was: 'tisch_dazu', mehr: '' },
      { wer: KIM_BOESE, zeit: z(1, '19:10'), was: 'partie_ende', mehr: 'Platz 2 von 3 · 3.000 Punkte · 3 am Tisch, davon 1 Bot · 6 Runden' },
    ],
    tutto_tage: [
      { tag: vor(0, heute), offen: 3, training: 2, partien: 1 },
      { tag: vor(1, heute), offen: 4, training: 0, partien: 1 },
      { tag: vor(5, heute), offen: 1, training: 1, partien: 0 },
      { tag: vor(30, heute), offen: 2, training: 0, partien: 0 },
      { tag: vor(-1, heute), offen: 9, training: 9, partien: 9 },
      { tag: vor(7, heute), offen: 0, training: 0, partien: 0 },
      'kaputt',
    ],
  };
}
const mitTutto = M.auswerten({ ...zahlen(H), ...tuttoDaten(H) }, H);
const tt = mitTutto.find((a) => a.id === 'tutto');
check(tt && tt.zuletzt === H && tt.stufe === 'frisch' && tt.wann === 'heute', 'Tutto: heute benutzt, grün');
check(tt.streifen.filter((t) => t.an).map((t) => t.tag).join() === [vor(5), vor(1), vor(0)].join() && tt.aktiv === 3,
  `Tutto: Kästchen an den Tagen mit Namen und an dem Tag, an dem nur ohne Namen gespielt wurde – nicht an einem Tag mit lauter Nullen (${tt.streifen.filter((t) => t.an).map((t) => t.tag).join()})`);
check(tt.leute.map((p) => p.name).join('|') === `Tobi|${KIM_BOESE}` && tt.weitere.map((p) => p.name).join() === 'Gerät 3F2A', `Tutto: Tobi und Kim, das Gerät von vor 20 Tagen unter „Weitere“ (${tt.leute.map((p) => p.name).join('|')})`);
const tobiTt = tt.leute[0];
check(tobiTt.tage === 2 && tobiTt.notiz.join(' · ') === 'zuletzt um 18:26 · 1 Partie am Tisch (1 gewonnen) in 14 Tagen · 1 Spiel gegen Bots in 14 Tagen · als App installiert · Fassung t3',
  `Tutto: Tobi an 2 Tagen, in der Zeile Uhrzeit, Partien, Spiele gegen Bots, installiert, Fassung (${tobiTt.notiz.join(' · ')})`);
check(tt.leute[1].notiz.join(' · ') === `zuletzt am ${M.datumKurz(vor(1))} um 20:10 · 1 Partie am Tisch in 14 Tagen · Fassung t3`, `Tutto: Kim mit ihrer Partie, ohne „gewonnen“ (${tt.leute[1].notiz.join(' · ')})`);
check(!tt.weitere[0].notiz.some((n) => n.includes('kaputt')), 'Tutto: eine Fassung, die keine ist, steht nicht da');
check(tt.zeilen.join() === 'Alle Geräte zusammen, ohne Namen – in 14 Tagen: an 3 Tagen geöffnet (höchstens 4 Geräte am Tag) · 2 Partien am Tisch · 3 Spiele gegen Bots',
  `Tutto: die Zahlen ohne Namen in einer Zeile – nur die 14 Tage, nichts aus der Zukunft (${tt.zeilen.join()})`);
check(!('tageOhneNamen' in tt), 'Tutto: die Tage ohne Namen bleiben im Modell und hängen an keiner Person');
const tobiUb = tt.uhrBuecher.find((u) => u.wer === 'Tobi');
check(tobiUb.ueberblick.join(' | ') === 'Zuletzt heute um 18:26 | In 14 Tagen: 2 Besuche an 2 Tagen, zusammen 27 Min. offen | Zu Ende gespielt: 1 Partie am Tisch (1 gewonnen) · 1 Spiel gegen Bots | Nach Tageszeit: morgens 1 · abends 1',
  `Tutto: Überblick mit Besuchen, Dauer und dem, was zu Ende gespielt wurde (${tobiUb.ueberblick.join(' | ')})`);
const tobiHeute = tobiUb.tage[0];
check(tobiHeute.summe === '1 Besuch · 26 Min. offen · 1 Partie am Tisch (1 gewonnen) · 1 Spiel gegen Bots' && tobiHeute.besuche[0].zeit === '18:00–18:26' && tobiHeute.besuche[0].text === '26 Min. offen · Lobby, am Tisch, gegen Bots',
  `Tutto: ein Besuch sagt, wie lange und wo – die Startseite zählt nicht als Ort (${tobiHeute.summe} / ${tobiHeute.besuche[0].text})`);
check(tobiHeute.besuche[0].tun.map((t) => `${t.zeit} ${t.text}`).join(' | ') === '18:04 Tisch aufgemacht | 18:06 Partie gestartet · 3 am Tisch, davon 1 Bot | 18:20 Partie beendet: gewonnen · 6.200 Punkte · 3 am Tisch, davon 1 Bot · 14 Runden | 18:26 Spiel gegen Bots beendet: verloren · 4.300 : 6.150 · 13 Runden · 14 von 18 Entscheidungen optimal',
  'Tutto: unter dem Besuch, was passiert ist – ein unbekanntes Ereignis steht nicht da');
check(tobiUb.tage[1].besuche[0].text === '1 Min. offen · nur die Startseite' && tobiUb.tage[1].summe === '1 Besuch · 1 Min. offen', `Tutto: nur geöffnet heißt „nur die Startseite“, ein unbekannter Ort steht nirgends (${tobiUb.tage[1].besuche[0].text})`);
const kimUb = tt.uhrBuecher.find((u) => u.wer === KIM_BOESE);
check(kimUb.tage[0].besuche[0].text === '10 Min. offen · am Tisch' && kimUb.tage[0].besuche[0].tun.map((t) => t.text).join(' | ') === 'an einen Tisch gesetzt | Partie beendet: Platz 2 von 3 · 3.000 Punkte · 3 am Tisch, davon 1 Bot · 6 Runden',
  'Tutto: Kim – dazugesetzt, ihr Platz und ihre Punkte');
check(['tisch_neu', 'tisch_dazu', 'partie_start', 'partie_ende', 'training_ende', 'installiert', 'unbekannt'].map((was) => U.tunText({ was, mehr: 'x' })).join(' | ')
  === 'Tisch aufgemacht | an einen Tisch gesetzt | Partie gestartet · x | Partie beendet: x | Spiel gegen Bots beendet: x | als App installiert | ', 'Tutto: jedes Ereignis als Satz, Unbekanntes als nichts');
check(U.orteText({ orte: ['start', 'tisch', 'lobby'] }) === 'am Tisch, Lobby' && U.orteText({ orte: ['start'] }) === 'nur die Startseite' && U.orteText({ orte: [] }) === '' && U.orteText({}) === '', 'Tutto: Orte in der Reihenfolge des Besuchs');
check(U.tunText({ was: 'training_ende', mehr: 'Platz 3 von 4 · 2.300 Punkte · gegen 3 Bots · 9 Runden · Stufe Leicht' }) === 'Spiel gegen Bots beendet: Platz 3 von 4 · 2.300 Punkte · gegen 3 Bots · 9 Runden · Stufe Leicht'
  && JSON.stringify(U.tuttoZahlen([{ tun: [{ was: 'training_ende', mehr: 'Platz 3 von 4 · 2.300 Punkte' }, { was: 'training_ende', mehr: 'gewonnen · 6.050 Punkte · gegen 3 Bots' }] }])) === '{"partien":0,"siege":0,"trainings":2,"trainingSiege":1}', 'Tutto: Spiel gegen mehrere Bots (Tutto t4) – mit Platz und Stufe, gewonnen zählt als Sieg');
const gezaehlt = U.tuttoZahlen([{ tun: [{ was: 'partie_ende', mehr: 'gewonnen · 6.000 Punkte' }, { was: 'partie_ende', mehr: 'Platz 3 von 4' }, { was: 'training_ende', mehr: 'gewonnen · 6.000 : 0' }, { was: 'training_ende', mehr: 'verloren' }, { was: 'partie_start', mehr: 'gewonnen' }] }, {}]);
check(JSON.stringify(gezaehlt) === '{"partien":2,"siege":1,"trainings":2,"trainingSiege":1}' && U.tuttoZahlenText(gezaehlt).join(' · ') === '2 Partien am Tisch (1 gewonnen) · 2 Spiele gegen Bots (1 gewonnen)' && U.tuttoZahlenText(U.tuttoZahlen([])).length === 0,
  'Tutto: gezählt wird, was zu Ende ging – gewonnen nur, wenn es so dasteht');
const nurZahlen = M.auswerten({ heute: H, tutto_tage: [{ tag: vor(2), offen: 2, training: 0, partien: 1 }] }, H).find((a) => a.id === 'tutto');
check(nurZahlen.zuletzt === vor(2) && nurZahlen.wann === 'vor 2 Tagen' && !nurZahlen.leute.length && nurZahlen.aktiv === 1 && nurZahlen.leer.startsWith('Mit Namen ist noch niemand da')
  && nurZahlen.zeilen[0] === 'Alle Geräte zusammen, ohne Namen – in 14 Tagen: an 1 Tag geöffnet (höchstens 2 Geräte am Tag) · 1 Partie am Tisch · 0 Spiele gegen Bots',
  'Tutto ohne ein „Okay“: Die Karte zeigt, dass gespielt wird – ohne einen Namen');
const leerTutto = M.auswerten({ heute: H }, H).find((a) => a.id === 'tutto');
check(leerTutto.stufe === 'nie' && leerTutto.wann === 'noch nie' && leerTutto.leer.startsWith('Noch nichts angekommen') && !leerTutto.zeilen.length && !leerTutto.uhrBuecher.length, 'Tutto ohne alles: „noch nie“, mit Erklärung');
check(M.auswerten({ heute: H, tutto: 'x', tutto_zeiten: 5, tutto_tun: null, tutto_tage: { a: 1 } }, H).find((a) => a.id === 'tutto').stufe === 'nie', 'Tutto: Kaputtes bricht nichts');
check(M.APPS.find((a) => a.id === 'tutto').pfad === '../Tutto/' && /„Okay“/.test(M.APPS.find((a) => a.id === 'tutto').quelle), 'Tutto: „Öffnen“ führt in die App, und die Quelle sagt, wessen Zeiten hier stehen');
check(/'tutto', coalesce\(\(\s*select jsonb_agg\(jsonb_build_object\('wer', apps_wer\('tutto', g\.geraet, g\.wer\)/.test(sql)
  && /'tutto_zeiten', coalesce\(\(/.test(sql) && /from tutto_nutzung x join tutto_geraet g on g\.geraet = x\.geraet\s+where x\.zeit >= ab order by x\.zeit desc limit 3000/.test(sql)
  && /'tutto_tun', coalesce\(\(/.test(sql) && /from tutto_tun x join tutto_geraet g on g\.geraet = x\.geraet\s+where x\.zeit >= ab order by x\.zeit desc limit 1000/.test(sql)
  && /'tutto_tage', coalesce\(\(/.test(sql) && /from tutto_tage where tag >= ab/.test(sql),
  'apps_uebersicht schickt tutto, tutto_zeiten, tutto_tun (die neuesten Zeilen) und tutto_tage');
check(/when app = 'tutto' then coalesce\(nullif\(btrim\(name\), ''\), 'Gerät ' \|\| upper\(left\(md5\(kennung\), 4\)\)\)/.test(sql), 'Tutto: der Name, den das Gerät meldet – sonst vier Zeichen einer Prüfsumme, nie die Kennung');
check(!/tutto_tisch|tutto_da\b|tutto_gezaehlt/.test(sql) && !/'geraet', [gnxt]\.geraet/.test(sql), 'Tutto: Die Übersicht liest keine Tische und keine Codes, und keine Kennung geht hinaus');
// Tutto erkennt Tobis Geräte daran, dass hier das Passwort liegt (Repo Tutto, js/app.js: TOBIS_ZEICHEN) – nur
// dort gibt es den Coach, und nur dort fragt Tutto nicht. Wer den Schlüssel umbenennt, muss Tutto nachziehen.
check(/const PASS = 'apps\.pass\.v1';/.test(readFileSync(path.join(ORDNER, 'js', 'app.js'), 'utf8')), 'das Passwort liegt unter apps.pass.v1 – daran erkennt Tutto Tobis Geräte');

// --- Im Browser
const PORT = 8146;
const BASIS = `http://127.0.0.1:${PORT}`;
const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
let server = await starte(PORT, 0);
const aus = () => new Promise((fertig) => { server.closeAllConnections(); server.close(() => fertig()); });

const browser = await chromium.launch();
const fehler = [];
const aufrufe = [];
let modus = 'gut';
let modusBc = 'geteilt';
let modusMz = 'gut';
let modusFz = false;
let verzoegern = 0;
const zaehle = (f) => aufrufe.filter((a) => a.url.endsWith(`/rpc/${f}`)).length;

async function kontext() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE' });
  await ctx.route('https://vjyohppohmvhhxgwouti.supabase.co/**', async (route) => {
    const req = route.request();
    aufrufe.push({ url: req.url(), body: req.postData(), kopf: req.headers() });
    if (modus === 'weg') { await route.abort('internetdisconnected'); return; }
    if (verzoegern) await new Promise((r) => setTimeout(r, verzoegern));
    const { pass } = JSON.parse(req.postData() || '{}');
    if (pass !== 'geheim') {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'nope' }) });
      return;
    }
    if (req.url().endsWith('/rpc/mahlzeit_lesen')) {
      if (modusMz === 'kaputt') { await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' }); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(uweWerte(heute)) });
      return;
    }
    if (req.url().endsWith('/rpc/bodycheck_lesen')) {
      if (modusBc === 'kaputt') { await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' }); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(modusBc === 'leer' ? [] : geteilt(heute)) });
      return;
    }
    const antwort = modusFz ? benannt(heute) : zahlen(heute);
    if (modusFz) antwort.fragmal_zeiten.forEach((z) => { if (z.konto === 3) z.wer = '<img src=x onerror="window.__boese5=1">Lea'; });
    if (modusFz) Object.assign(antwort, { saga: sagaStaende(heute), saga_zeiten: sagaZeiten(heute), sachen_zeiten: sachenZeiten(heute), sachen_tun: sachenTun(heute), ...tuttoDaten(heute) });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(antwort) });
  });
  return ctx;
}
const seite = async (ctx) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => fehler.push(e.message));
  return p;
};

// 1. Anmelden
const ctx = await kontext();
const page = await seite(ctx);
await page.goto(`${BASIS}/`, { waitUntil: 'networkidle' });
check(await page.title() === 'Meine Apps', 'die Seite heißt „Meine Apps“');
check(await page.locator('#pass').isVisible(), 'ohne Anmeldung: das Passwortfeld');
check((await page.locator('#anmelden').textContent()).includes('Vergessen? Sag Claude Bescheid'), 'unter dem Feld: was tun, wenn das Passwort weg ist');
check(aufrufe.length === 0, 'ohne Passwort geht keine Anfrage hinaus');
await page.fill('#pass', 'falsch');
await page.click('#anmelden button');
await page.waitForSelector('#fehler:has-text("Falsches Passwort.")');
check(true, 'falsches Passwort: „Falsches Passwort.“');
check(await page.evaluate(() => localStorage.getItem('apps.pass.v1')) === null, 'ein falsches Passwort wird nicht gemerkt');
await page.fill('#pass', 'geheim');
await page.click('#anmelden button');
await page.waitForSelector('article.app[data-app="workout"]');
const karten = await page.locator('article.app').evaluateAll((els) => els.map((e) => e.dataset.app));
check(karten.length === 12 && karten[0] === 'workout' && karten[2] === 'sachen' && karten[9] === 'schilddruese' && karten[10] === 'saga' && karten[11] === 'tutto', `je App eine Karte, zuletzt benutzt zuerst (${karten.join(', ')})`);
const anfrage = aufrufe.filter((a) => a.url.endsWith('/rest/v1/rpc/apps_uebersicht')).pop();
const anfrageBc = aufrufe.filter((a) => a.url.endsWith('/rest/v1/rpc/bodycheck_lesen')).pop();
check(anfrage && anfrage.kopf.apikey && !anfrage.kopf.authorization, 'ein Aufruf an apps_uebersicht, nur mit apikey');
check(anfrageBc && JSON.parse(anfrageBc.body).pass === 'geheim' && !anfrageBc.kopf.authorization, 'und einer an bodycheck_lesen, mit demselben Passwort');
const anfrageMz = aufrufe.filter((a) => a.url.endsWith('/rest/v1/rpc/mahlzeit_lesen')).pop();
check(anfrageMz && JSON.parse(anfrageMz.body).pass === 'geheim' && !anfrageMz.kopf.authorization, 'und einer an mahlzeit_lesen, mit demselben Passwort');
const mzKarte = page.locator('article[data-app="mahlzeit"]');
check(await mzKarte.locator('details.tagebuch > summary').textContent() === 'Werte von Uwe' && !(await mzKarte.locator('details.tagebuch').evaluate((d) => d.open)), 'Mahlzeit: „Werte von Uwe“, zugeklappt');
await mzKarte.locator('details.tagebuch > summary').click();
const mzText = await mzKarte.locator('details.tagebuch').innerText();
check(mzText.includes(`Gewicht am ${M.datumKurz(heute)}: 124,6 kg`) && mzText.includes('Blutzucker 95 mg/dl um 07:40, nüchtern') && mzText.includes('1.250 kcal gegessen · 1 × Sport') && mzText.includes('Schritte 4.210 ⌚'),
  'aufgeklappt: Überblick, Werte je Tag, Zahlen des Lebenszeichens, die Uhr');
check(mzText.includes('Haferbrei (75 g × 2) · 550 kcal 🌾') && mzText.includes('Döner (1 Stück) · 700 kcal') && !mzText.includes('noch nicht geteilt'), 'aufgeklappt: Uwes Essen je Tag');
check(await page.evaluate(() => !window.__boese3) && mzText.includes('<img src=x'), 'Namen von Essen stehen als Text da, nicht als HTML');
check(await mzKarte.locator('details.aeltere summary').textContent() === 'Ältere Tage (1)', 'Mahlzeit: ältere Tage zugeklappt darunter');
check(mzText.includes(`Blutdruck am ${M.datumKurz(heute)}: 131/82 um 07:20 · Puls 68 · 2 Messungen`) && mzText.includes('Blutdruck 138/86 um 07:45'), 'aufgeklappt: der Blutdruck im Überblick und je Tag');
check(!/(zu hoch|zu niedrig|gut|schlecht|erhöht|normal)/i.test(mzText), 'die Werte werden nicht bewertet');
check(await page.locator('.satz').textContent() === 'In den letzten 7 Tagen benutzt: 8 von 12 Apps.', 'oben der Satz, wie viele benutzt werden');
const workout = page.locator('article[data-app="workout"]');
check(await workout.locator('.pille').textContent() === 'heute' && await workout.evaluate((e) => e.classList.contains('stufe-frisch')), 'Workout: Pille „heute“, grün');
check((await workout.locator('.leute li').first().textContent()).includes('Tobi') && (await workout.locator('.leute li').first().textContent()).includes('an 5 von 14 Tagen'), 'Workout: Tobi an 5 von 14 Tagen');
check(await workout.locator('.streifen i').count() === 14 && await workout.locator('.streifen i.an').count() === 5, 'Workout: 14 Kästchen, 5 davon an');
check((await workout.locator('details.weitere').textContent()).includes('Amy'), 'Workout: Amy unter „Weitere“');
check((await page.locator('article[data-app="schilddruese"]').textContent()).includes('Noch kein Gerät hat sich gemeldet.'), 'Schilddrüse: „Noch kein Gerät hat sich gemeldet.“');
const bcKarte = page.locator('article[data-app="bodycheck"]');
check((await bcKarte.locator('.pille').textContent()) === 'heute' && (await bcKarte.locator('.leute li').first().textContent()).includes('aktualisiert heute um'), 'Body Check: heute, „aktualisiert heute um …“');
check(await bcKarte.locator('details.tagebuch summary').first().textContent() === 'Tagebuch von Amy' && !(await bcKarte.locator('details.tagebuch').evaluate((d) => d.open)), 'das Tagebuch ist zugeklappt: „Tagebuch von Amy“');
await bcKarte.locator('details.tagebuch > summary').click();
const tbText = await bcKarte.locator('details.tagebuch').innerText();
check(tbText.includes('Haferflocken · Milchprodukte · Kaffee (Getränk)') && tbText.includes('Stimmung: gut') && tbText.includes('Regelmäßig: L-Thyroxin 50 µg morgens'), 'aufgeklappt: Tage mit Einträgen, Tageswerten und Mitteln');
const koepfe = await bcKarte.locator('details.tagebuch > section.tag h3').allTextContents();
check(koepfe.join() === [vor(-1, heute), heute, vor(1, heute), vor(2, heute)].map(T.tagKopf).join(), `je Tag ein Kopf, neuester zuerst (${koepfe.join(', ')})`);
check(await bcKarte.locator('details.aeltere summary').textContent() === 'Ältere Tage (1)' && !tbText.includes('Lange her'), 'Ältere Tage zugeklappt darunter');
check(await page.evaluate(() => !window.__boese2) && tbText.includes('<img src=x'), 'Notizen stehen als Text da, nicht als HTML');
await page.click('#neu');
await page.waitForFunction(() => !document.querySelector('#stand').textContent.includes('lädt'));
check(await bcKarte.locator('details.tagebuch').evaluate((d) => d.open), 'nach dem Nachladen bleibt das Tagebuch aufgeklappt');
const boxText = await page.locator('article[data-app="boxenstopp"]').textContent();
check(boxText.includes('Amy') && boxText.includes('Marielle') && boxText.includes('Änderungen in 14 Tagen'), 'Boxenstopp zeigt Amy und Marielle');
const saText = await page.locator('article[data-app="sachen"]').textContent();
check(saText.includes('Amy') && saText.includes('5 Änderungen in 14 Tagen') && saText.includes('eigene Sachen'), 'a13: Karte Sachen mit Amy und Marielle');
check(await page.locator('article[data-app="sachen"] a[href="../Boxenstopp/sachen/"]').count() === 1, 'a13: die Karte Sachen verlinkt die Sachen-App');
// a14: je Person ein Tipp ins Boxenstopp-Dashboard, in ihren Reiter (Boxenstopp v114: #dashboard=<Name>)
const ansehen = await page.locator('article[data-app="sachen"] ul.leute a.ansehen').evaluateAll((as) => as.map((a) => `${a.closest('li').querySelector('b').textContent}|${a.getAttribute('href')}|${a.textContent}`));
check(ansehen.join() === 'Amy|../Boxenstopp/#dashboard=Amy|Eingetragenes ansehen,Marielle|../Boxenstopp/#dashboard=Marielle|Eingetragenes ansehen', `a14: „Eingetragenes ansehen“ bei Amy und Marielle (${ansehen.join(' ; ')})`);
check(await page.locator('article[data-app="boxenstopp"] a.ansehen').count() === 0, 'a14: auf der Karte Boxenstopp kein solcher Link');
check((await page.locator('article[data-app="mahlzeit"]').textContent()).includes('Uwe'), 'Mahlzeit: Uwe');
const widget = page.locator('article[data-app="widget"]');
check(await widget.locator('.streifen').count() === 0 && !(await widget.textContent()).includes('von 14 Tagen'), 'Widget: kein Streifen – der Server kennt nur den letzten Abruf');
check((await page.locator('article[data-app="freizeit"] details.weitere summary').textContent()) === 'Weitere: Jan', '„Weitere“ nennt die Namen');
check(await page.evaluate(() => !window.__boese) && (await page.locator('article[data-app="freizeit"]').textContent()).includes('<img'), 'Namen stehen als Text da, nicht als HTML');
check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'auf dem Handy kein Wischen zur Seite');
check(await page.evaluate(() => localStorage.getItem('apps.pass.v1')) === '"geheim"', 'das richtige Passwort bleibt auf dem Gerät');
const stand1 = await page.evaluate(() => JSON.parse(localStorage.getItem('apps.stand.v1')));
check(stand1 && stand1.daten && stand1.daten.heute === heute && stand1.geholt > 0, 'der Stand liegt im Speicher dieses Geräts');
check((await page.locator('#stand').textContent()).startsWith('Stand: heute '), `darunter, von wann (${await page.locator('#stand').textContent()})`);

// Frag mal (a10): die Uhrzeiten je Person, zugeklappt
modusFz = true;
await page.click('#neu');
await page.waitForFunction(() => !document.querySelector('#stand').textContent.includes('lädt'));
const fmKarte = page.locator('article[data-app="fragmal"]');
const fmErwartet = U.uhrzeiten(fragmalZeiten(heute), heute, M.letzteTage(heute)[0])[0];
check(await fmKarte.locator('details.uhrzeiten > summary').first().textContent() === 'Uhrzeiten von Amy'
  && !(await fmKarte.locator('details.uhrzeiten').first().evaluate((d) => d.open)), 'Frag mal: „Uhrzeiten von Amy“, zugeklappt');
check((await fmKarte.locator('.leute li').first().textContent()).includes(`Amy`) && (await fmKarte.locator('.leute li').first().textContent()).includes(`zuletzt um ${fmErwartet.zuletzt.uhr}`), 'in der Zeile die Uhrzeit des letzten Besuchs');
await fmKarte.locator('details.uhrzeiten > summary').first().click();
const fmDetails = fmKarte.locator('details.uhrzeiten').first();
const fmText = await fmDetails.innerText();
check(fmErwartet.ueberblick.every((z) => fmText.includes(z)) && fmText.includes(fmErwartet.tage[0].besuche[0].zeit) && fmText.includes('nur geöffnet'),
  'aufgeklappt: Überblick und die Besuche je Tag');
check(await fmDetails.locator('.stunden i').count() === 24 && await fmDetails.locator('.stunden i.an').count() === fmErwartet.stunden.filter((n) => n).length, 'aufgeklappt: 24 Kästchen, je Stunde eins');
check(await fmDetails.locator('details.aeltere summary').textContent() === 'Ältere Tage (1)', 'ältere Tage zugeklappt darunter');
check(await page.evaluate(() => !window.__boese5) && (await fmKarte.innerText()).includes('<img src=x'), 'Namen stehen als Text da, nicht als HTML');

// Saga (a11): wie weit in der Zeile, die Spielzeiten zugeklappt darunter
const sgKarte = page.locator('article[data-app="saga"]');
const sgErwartet = U.uhrzeiten(sagaZeiten(heute), heute, M.letzteTage(heute)[0], 'saga')[0];
const sgZeile = await sgKarte.locator('.leute li').first().textContent();
check(sgZeile.includes('Amy') && sgZeile.includes(`zuletzt um ${sgErwartet.zuletzt.uhr}`) && sgZeile.includes('Kapitel 2 von 5 (Jugend), Aufgabe 3') && sgZeile.includes('42 Min. gespielt'),
  `Saga: Amy mit Uhrzeit und wie weit (${sgZeile.replace(/\s+/g, ' ').trim()})`);
check(await sgKarte.locator('details.uhrzeiten > summary').first().textContent() === 'Spielzeiten von Amy'
  && !(await sgKarte.locator('details.uhrzeiten').first().evaluate((d) => d.open)), 'Saga: „Spielzeiten von Amy“, zugeklappt');
await sgKarte.locator('details.uhrzeiten > summary').first().click();
const sgText = await sgKarte.locator('details.uhrzeiten').first().innerText();
check(sgErwartet.ueberblick.every((z) => sgText.includes(z)) && sgText.includes(sgErwartet.tage[0].besuche[0].text) && sgText.includes('Kapitel 1 → 2'),
  'Saga aufgeklappt: Überblick, und je Besuch, wie lange und wie weit');
check(await sgKarte.locator('a[href="../Saga/"]').count() === 1, 'Saga: „Öffnen“ führt ins Spiel');
check(await page.evaluate(() => !window.__boese6) && (await sgKarte.innerText()).includes('<img src=x'), 'Saga: der Name der Heldin steht als Text da, nicht als HTML');
// Sachen (a15): wann die App offen ist, zugeklappt je Person
const xzKarte = page.locator('article[data-app="sachen"]');
const xzErwartet = U.uhrzeiten([...sachenZeiten(heute), ...sachenTun(heute)], heute, M.letzteTage(heute)[0], 'sachen');
const xzSummaries = await xzKarte.locator('details.uhrzeiten > summary').allTextContents();
check(xzSummaries.join() === xzErwartet.map((u) => (u.wer === 'Marielle' ? 'Was Marielle macht' : `Uhrzeiten von ${u.wer}`)).join() && !(await xzKarte.locator('details.uhrzeiten').first().evaluate((d) => d.open)),
  `Sachen: „Was Marielle macht“ (mit sachen_tun), sonst „Uhrzeiten von …“, zugeklappt (${xzSummaries.join(', ')})`);
const marZeile = await xzKarte.locator('.leute li', { hasText: 'Marielle' }).first().textContent();
check(marZeile.includes(`zuletzt um ${xzErwartet[0].zuletzt.uhr}`) && marZeile.includes('Eingetragenes ansehen'), `Sachen: Marielle mit Uhrzeit und dem Tipp ins Dashboard (${marZeile.replace(/\s+/g, ' ').trim()})`);
await xzKarte.locator('details.uhrzeiten > summary').first().click();
const xzText = await xzKarte.locator('details.uhrzeiten').first().innerText();
check(xzErwartet[0].ueberblick.every((z) => xzText.includes(z)) && xzText.includes('12 Min. offen') && xzText.includes('kurz geöffnet'), 'Sachen aufgeklappt: Überblick und je Besuch, wie lange offen');
check(xzText.includes('„Rote Stiefel“ geändert: Notiz, Foto') && xzText.includes('neu: „Lederjacke“ · Jacken') && await xzKarte.locator('details.uhrzeiten').first().locator('ul.tun li').count() === 9,
  'Sachen aufgeklappt (a16): unter dem Besuch, was Marielle gemacht hat');
check(await page.evaluate(() => !window.__boese7) && xzText.includes('<img src=x'), 'Sachen: Namen aus sachen_tun stehen als Text da, nicht als HTML');
const amyXz = await xzKarte.locator('details.uhrzeiten', { hasText: 'Uhrzeiten von Amy' }).first();
await amyXz.locator('summary').click();
check((await amyXz.innerText()).includes('sobald Amy dort „Okay“ gesagt hat'), 'Sachen: ohne sachen_tun steht, wann es mehr gibt');
check(await xzKarte.locator('details.uhrzeiten').first().getAttribute('data-key') === `xz:${xzErwartet[0].wer}`, 'Sachen: eigener Schlüssel fürs Aufgeklappt-Bleiben');
// Tutto (a17): wer „Okay“ gesagt hat, mit Spielzeiten; dazu die Zahlen ohne Namen
const ttKarte = page.locator('article[data-app="tutto"]');
const ttErwartet = U.uhrzeiten([...tuttoDaten(heute).tutto_zeiten, ...tuttoDaten(heute).tutto_tun], heute, M.letzteTage(heute)[0], 'tutto');
check(await ttKarte.locator('.pille').textContent() === 'heute' && await ttKarte.evaluate((e) => e.classList.contains('stufe-frisch')) && await ttKarte.locator('.streifen i.an').count() === 3, 'Tutto: Pille „heute“, grün, drei Kästchen an');
const ttZeile = (await ttKarte.locator('.leute li').first().textContent()).replace(/\s+/g, ' ').trim();
check(ttZeile.startsWith('Tobi') && ttZeile.includes(`zuletzt um ${ttErwartet[0].zuletzt.uhr}`) && ttZeile.includes('1 Partie am Tisch (1 gewonnen) in 14 Tagen') && ttZeile.includes('als App installiert') && ttZeile.includes('Fassung t3'), `Tutto: Tobi in der Zeile (${ttZeile})`);
check((await ttKarte.locator('p.zeile').first().textContent()).startsWith('Alle Geräte zusammen, ohne Namen – in 14 Tagen: an 3 Tagen geöffnet'), 'Tutto: darunter die Zahlen ohne Namen');
const ttSummaries = await ttKarte.locator('details.uhrzeiten > summary').allTextContents();
check(ttSummaries.join(' | ') === ttErwartet.map((u) => `Spielzeiten von ${u.wer}`).join(' | ') && ttSummaries.length === 3 && !(await ttKarte.locator('details.uhrzeiten').first().evaluate((d) => d.open)), `Tutto: „Spielzeiten von …“ je Person, zugeklappt (${ttSummaries.length})`);
await ttKarte.locator('details.uhrzeiten > summary').first().click();
const ttText = await ttKarte.locator('details.uhrzeiten').first().innerText();
check(ttErwartet[0].ueberblick.every((z) => ttText.includes(z)) && ttText.includes(ttErwartet[0].tage[0].besuche[0].text) && ttText.includes('Lobby, am Tisch, gegen Bots'), 'Tutto aufgeklappt: Überblick und je Besuch, wie lange und wo');
check(ttText.includes('Partie beendet: gewonnen · 6.200 Punkte') && ttText.includes('Spiel gegen Bots beendet: verloren · 4.300 : 6.150') && await ttKarte.locator('details.uhrzeiten').first().locator('ul.tun li').count() === 4, 'Tutto aufgeklappt: unter dem Besuch, was passiert ist');
check(await ttKarte.locator('details.uhrzeiten').first().locator('.stunden i').count() === 24 && await ttKarte.locator('details.uhrzeiten').first().getAttribute('data-key') === 'tz:Tobi', 'Tutto: der Streifen 0–24 Uhr und ein eigener Schlüssel fürs Aufgeklappt-Bleiben');
check(await page.evaluate(() => !window.__boese8) && (await ttKarte.innerText()).includes('<img src=x'), 'Tutto: ein Name aus der App steht als Text da, nicht als HTML');
check(await ttKarte.locator('a[href="../Tutto/"]').count() === 1 && (await ttKarte.locator('.quelle').textContent()).includes('„Okay“'), 'Tutto: „Öffnen“ führt in die App; die Quelle sagt, wessen Zeiten hier stehen');
check((await page.locator('.fuss').textContent()).includes('Tutto fragt jeden einmal'), 'unten steht, dass Tutto jeden fragt');
check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'mit den Uhrzeiten kein Wischen zur Seite');
modusFz = false;
await page.click('#neu');
await page.waitForFunction(() => !document.querySelector('#stand').textContent.includes('lädt'));

// 2. Neu geöffnet: sofort der letzte Stand, dann aufgefrischt
await page.evaluate(() => navigator.serviceWorker.ready);
const vorher = zaehle('apps_uebersicht');
verzoegern = 1500;
await page.reload({ waitUntil: 'domcontentloaded' });
const sofort = await page.waitForFunction(() => document.querySelectorAll('article.app').length === 12
  && document.querySelector('#stand').textContent.includes('lädt'), null, { timeout: 1000 }).then(() => true).catch(() => false);
for (let i = 0; i < 20 && zaehle('apps_uebersicht') === vorher; i++) await new Promise((r) => setTimeout(r, 50));
check(sofort && zaehle('apps_uebersicht') === vorher + 1, 'neu geöffnet: der letzte Stand steht sofort da, während der Server noch antwortet');
await page.waitForFunction(() => !document.querySelector('#stand').textContent.includes('lädt'));
verzoegern = 0;
check(await page.evaluate(() => !!navigator.serviceWorker.controller), 'der eigene Worker steuert die Seite');

// 3. Ohne Netz
await aus();
modus = 'weg';
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#stand.warn');
const ohne = await page.locator('#stand').textContent();
check(ohne.startsWith('Ohne Netz – Stand von heute ') && ohne.includes('sobald Netz da ist'), `ohne Netz: die Seite geht auf, mit dem letzten Stand (${ohne})`);
check(await page.locator('article.app').count() === 12, 'ohne Netz: alle Karten da');
check(await page.locator('article[data-app="bodycheck"] details.tagebuch').count() === 1, 'ohne Netz: das Tagebuch auch');
check(await page.locator('article[data-app="mahlzeit"] details.tagebuch').count() === 1, 'ohne Netz: Uwes Werte auch');
const vorOnline = zaehle('apps_uebersicht');
server = await starte(PORT, 0);
modus = 'gut';
await page.evaluate(() => window.dispatchEvent(new Event('online')));
await page.waitForFunction(() => !document.querySelector('#stand').classList.contains('warn') && !document.querySelector('#stand').textContent.includes('lädt'));
check(zaehle('apps_uebersicht') === vorOnline + 1, 'mit `online` holt die Seite von selbst nach – einmal');

// Das Tagebuch lässt sich nicht holen: der Rest frisch, das Tagebuch bleibt
modusBc = 'kaputt';
modusMz = 'kaputt';
await page.click('#neu');
await page.waitForFunction(() => !document.querySelector('#stand').textContent.includes('lädt'));
const kaputt = await page.locator('article[data-app="bodycheck"]').innerText();
check(kaputt.includes('Tagebuch von Amy') && kaputt.includes('Das Tagebuch ließ sich gerade nicht holen – hier steht der Stand von heute'), 'Tagebuch nicht abrufbar: der letzte Stand bleibt, mit Hinweis');
const mzKaputt = await page.locator('article[data-app="mahlzeit"]').innerText();
check(mzKaputt.includes('Werte von Uwe') && mzKaputt.includes('Die Werte ließen sich gerade nicht holen – hier steht der Stand von heute'), 'Uwes Werte nicht abrufbar: der letzte Stand bleibt, mit Hinweis');
modusMz = 'gut';
// Amy beendet das Teilen: beim nächsten Laden ist es auch hier weg
modusBc = 'leer';
await page.click('#neu');
await page.waitForFunction(() => !document.querySelector('#stand').textContent.includes('lädt'));
check(await page.locator('article[data-app="bodycheck"] .pille').textContent() === 'nicht geteilt'
  && await page.locator('article[data-app="bodycheck"] details.tagebuch').count() === 0
  && !(await page.evaluate(() => localStorage.getItem('apps.stand.v1'))).includes('Haferflocken'), 'Teilen beendet: kein Tagebuch mehr, auch nicht im Speicher');
modusBc = 'geteilt';

// Abmelden
await page.click('#abmelden');
check(await page.locator('#pass').isVisible() && await page.evaluate(() => localStorage.getItem('apps.pass.v1') === null && localStorage.getItem('apps.stand.v1') === null), 'Abmelden: Passwort und Stand sind vom Gerät');
await ctx.close();

// 4. Zum ersten Öffnen ohne Netz
const ctx2 = await kontext();
const p2 = await seite(ctx2);
await p2.goto(`${BASIS}/`, { waitUntil: 'networkidle' });
modus = 'weg';
await p2.fill('#pass', 'geheim');
await p2.click('#anmelden button');
await p2.waitForSelector('#fehler:has-text("Netz")');
check((await p2.locator('#fehler').textContent()) === 'Zum ersten Öffnen braucht die Übersicht Netz.', 'zum ersten Öffnen ohne Netz: ein Satz, dass es Netz braucht');
modus = 'gut';
await ctx2.close();

// a12: Eine neue Fassung kommt von selbst. Tobi, 18.12.2026: „Ich seh noch nichts in der Master übersicht“ –
// die installierte App blieb im Speicher und zeigte nach dem Zurückholen weiter a10, ohne die Saga-Karte.
// Nachgestellt auf einer Kopie: geöffnet, dann liegt auf dem Server eine neue Fassung, dann kommt man zurück.
{
  const kopie = mkdtempSync(path.join(tmpdir(), 'meineapps-'));
  for (const f of ['index.html', 'sw.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'js', 'css']) {
    if (existsSync(path.join(ORDNER, f))) cpSync(path.join(ORDNER, f), path.join(kopie, f), { recursive: true });
  }
  const P2 = PORT + 1;
  const server2 = await starte(P2, 0, kopie);
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx3.route('https://vjyohppohmvhhxgwouti.supabase.co/**', (r) => r.abort());
  const p3 = await ctx3.newPage();
  p3.on('pageerror', (e) => fehler.push(String(e)));
  await p3.goto(`http://127.0.0.1:${P2}/`);
  await p3.evaluate(() => navigator.serviceWorker.ready);
  await p3.reload();
  await p3.waitForFunction(() => !!navigator.serviceWorker.controller);
  const fassungJetzt = () => p3.evaluate(async () => (await import('./js/app.js')).FASSUNG);
  check(await fassungJetzt() === fassung, `Kopie läuft mit ${fassung}`);
  const ersetze = (datei, alt, neu) => writeFileSync(path.join(kopie, datei), readFileSync(path.join(kopie, datei), 'utf8').replace(alt, neu));
  ersetze('sw.js', `const VERSION = '${version}'`, "const VERSION = 'neu1'");
  ersetze('js/app.js', `export const FASSUNG = '${fassung}'`, "export const FASSUNG = 'neu1'");
  ersetze('index.html', `fassung: '${fassung}'`, "fassung: 'neu1'");
  await p3.evaluate(() => { window.__nochDieAlte = true; document.dispatchEvent(new Event('visibilitychange')); });
  const neuGeladen = await p3.waitForFunction(() => !window.__nochDieAlte, null, { timeout: 15000 }).then(() => true).catch(() => false);
  check(neuGeladen && await fassungJetzt() === 'neu1', 'zurück in der App: die neue Fassung kommt von selbst, ohne zweimal öffnen');
  // … aber nicht, während das Passwort getippt wird
  ersetze('sw.js', "const VERSION = 'neu1'", "const VERSION = 'neu2'");
  ersetze('js/app.js', "export const FASSUNG = 'neu1'", "export const FASSUNG = 'neu2'");
  ersetze('index.html', "fassung: 'neu1'", "fassung: 'neu2'");
  await p3.fill('#pass', 'halb getippt');
  await p3.evaluate(async () => { window.__nochDieAlte = true; await (await navigator.serviceWorker.getRegistration()).update(); });
  await p3.waitForFunction(() => caches.has('meineapps-neu2'), null, { timeout: 15000 }).catch(() => {});
  await p3.waitForTimeout(1500);
  check(await p3.evaluate(() => window.__nochDieAlte === true) && await p3.inputValue('#pass') === 'halb getippt', 'beim Tippen des Passworts lädt nichts neu');
  await ctx3.close();
  await new Promise((fertig) => { server2.closeAllConnections(); server2.close(() => fertig()); });
  rmSync(kopie, { recursive: true, force: true });
}

check(!fehler.length, `keine Fehler in der Seite${fehler.length ? `: ${fehler.join(' | ')}` : ''}`);
await browser.close();
await aus();
ende();
