/*
 * Meine Apps – aus den Zahlen des Servers wird je App: wer sie benutzt hat,
 * wann zuletzt, an welchen der letzten 14 Tage und wie lange.
 *
 * Tobi, 25.11.2026: „Können wir mir nicht mal ne masterübersicht aus allen
 * meinen Apps bauen damit ich seh ob die genutzt werden?“
 *
 * Reine Funktionen ohne Seite und ohne Netz – tests/test-apps.mjs prüft sie
 * direkt in Node. Was der Server schickt, beschreibt tools/apps-uebersicht.sql
 * (apps_uebersicht). Ein Tag ist immer ein Tag in Berlin, als „JJJJ-MM-TT“.
 */

import { tagebuchTage, standardMittel } from './tagebuch.js';
import { werteTage, werteUeberblick } from './werte.js';
import { uhrzeiten, werVon, spielDauer } from './uhrzeiten.js';

/** So viele Tage zeigt der Streifen je App. */
export const TAGE = 14;

/**
 * Alle Apps, auch die, die nichts melden. `pfad` ist relativ zu /Apps/
 * (alle liegen auf finanzdienste.github.io); `blind` sagt, was die Übersicht
 * nicht sehen kann, `misstNichts`, warum sie gar nichts sieht. Body Check
 * sieht nur, was jemand dort ausdrücklich teilt (`ungeteilt`, solange nichts
 * geteilt ist).
 */
/** Liste in boxenstopp_aktiv, die zur Sachen-App gehört (Boxenstopp v113, `SACHEN` in js/gaeste.js dort). */
export const SACHEN = 'sachen:';

export const APPS = [
  {
    id: 'workout', name: 'Workout', pfad: '../Workout/', farbe: '#e8743b',
    quelle: 'Bildschirmzeit-Widget und Rückkanal der App',
  },
  {
    id: 'boxenstopp', name: 'Boxenstopp', pfad: '../Boxenstopp/', farbe: '#2e8b57',
    quelle: 'Bildschirmzeit-Widget, wer in den Listen etwas ändert (aus deinem Boxenstopp) und KI-Anfragen',
  },
  {
    // a13: Amys Sachen-App (unter Boxenstopp, eigene App auf dem Handy). Bis
    // dahin zählten ihre Änderungen bei Boxenstopp mit. Seit a15 meldet sie
    // selbst, wann sie offen ist (Sachen v27, sachen_zeiten), seit a16 nach
    // „Okay“ auch, was darin passiert (Sachen v29, sachen_tun).
    id: 'sachen', name: 'Sachen', pfad: '../Boxenstopp/sachen/', farbe: '#E0457F',
    quelle: 'wann die Sachen-App offen ist und – nach „Okay“ – was darin passiert (die App selbst, ab Sachen v27 und v29), wer dort etwas ändert (aus deinem Boxenstopp)',
    leer: 'Noch nichts angekommen. Die Sachen-App meldet ab Fassung v27, wann sie offen ist – das Handy holt sie beim nächsten Öffnen.',
  },
  {
    id: 'bewerbungszentrale', name: 'Bewerbungszentrale', pfad: '../Bewerbungszentrale/', farbe: '#3b6fd4',
    quelle: 'Bildschirmzeit-Widget',
  },
  {
    id: 'freizeit', name: 'Freizeit', pfad: '../Freizeit/', farbe: '#d9a21b',
    quelle: 'Bildschirmzeit-Widget, „zuletzt in der App“ und Haken der Eingeladenen',
  },
  {
    id: 'mahlzeit', name: 'Mahlzeit', pfad: '../Workout/mahlzeit/', farbe: '#2e7d4f',
    quelle: 'Lebenszeichen der App, Uwes Werte und – nach seinem „Ja“ – sein Essen',
  },
  {
    id: 'schilddruese', name: 'Schilddrüse', pfad: '../Workout/schilddruese/', farbe: '#8a5cc2',
    quelle: 'tägliches Lebenszeichen der App',
    leer: 'Noch kein Gerät hat sich gemeldet.',
  },
  {
    id: 'fragmal', name: 'Frag mal', pfad: '../Amy/', farbe: '#c2477a',
    quelle: 'Anmeldungen, Uhrzeiten (geöffnet und gefragt, seit 17.12.2026) und Antworten (aus den Kosten)',
  },
  {
    id: 'saga', name: 'Saga der Schildmaid', pfad: '../Saga/', farbe: '#a33b2b',
    quelle: 'Spielstand-Abgleich des Spiels (wie weit; wann und wie lange gespielt, seit 18.12.2026)',
    leer: 'Noch auf keinem Gerät gespielt. Sobald das Spiel ab Version 5 mit Netz läuft, steht hier, wann und wie weit.',
  },
  {
    // a17: Tutto, das Würfelspiel für die Familie (Repo Finanzdienste/Tutto). Die App zählt ohne Namen, an
    // welchen Tagen sie auf wie vielen Geräten offen ist und wie viele Partien zu Ende gehen (tutto_tage). Mit
    // Namen – wann, wie lange, wo und wie die Partien ausgehen – meldet ein Gerät erst, wenn sein Besitzer in
    // Tutto „Okay“ gesagt hat (die App fragt jeden einmal); Tobis eigene Geräte melden immer.
    id: 'tutto', name: 'Tutto', pfad: '../Tutto/', farbe: '#2743c9',
    quelle: 'die App selbst (ab Fassung t3): Zahlen ohne Namen von jedem Gerät; wer wann wie spielt, nur von denen, die in Tutto „Okay“ gesagt haben, und von deinen Geräten',
    leer: 'Noch nichts angekommen. Tutto meldet ab Fassung t3 – die Handys holen sie beim nächsten Öffnen.',
  },
  {
    id: 'widget', name: 'Bildschirmzeit-Widget', pfad: null, farbe: '#455a64',
    quelle: 'wann das Widget zuletzt Zahlen geholt hat',
    // Der Server kennt nur den letzten Abruf, keinen Verlauf: kein Streifen.
    nurZuletzt: true,
  },
  {
    id: 'bodycheck', name: 'Body Check', pfad: '../Bauchbuch/', farbe: '#b0603a',
    quelle: 'geteiltes Tagebuch – nur nach „Ja, teilen“ in Body Check',
    ungeteilt: 'Noch nichts geteilt. Body Check schickt das Tagebuch erst, wenn in der App „Ja, teilen“ getippt wurde.',
  },
];

/* ------------------------------------------------------------------ *
 * Tage
 * ------------------------------------------------------------------ */

const BERLIN = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
const UHR = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });

/** Zeitpunkt (ISO) oder Tag → Tag in Berlin; Unbrauchbares → null. */
export function tagAus(wert) {
  if (!wert || typeof wert !== 'string') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(wert)) return wert;
  const d = new Date(wert);
  return Number.isNaN(d.getTime()) ? null : BERLIN.format(d);
}

/** Uhrzeit in Berlin, „14:05“. */
export function uhrAus(wert) {
  const d = new Date(wert);
  return Number.isNaN(d.getTime()) ? '' : UHR.format(d);
}

const ms = (tag) => Date.parse(`${tag}T00:00:00Z`);

/** Ganze Tage von `tag` bis `heute` (gestern = 1). */
export function abstand(tag, heute) {
  return Math.round((ms(heute) - ms(tag)) / 86400000);
}

/** Die letzten `n` Tage bis einschließlich heute, ältester zuerst. */
export function letzteTage(heute, n = TAGE) {
  const t0 = ms(heute);
  return Array.from({ length: n }, (_, i) => new Date(t0 - (n - 1 - i) * 86400000).toISOString().slice(0, 10));
}

/** „23.11.“ */
export function datumKurz(tag) {
  const [, m, d] = tag.split('-');
  return `${Number(d)}.${Number(m)}.`;
}

/** „heute“, „gestern“, „vor 3 Tagen“, „noch nie“. */
export function wann(tag, heute) {
  if (!tag) return 'noch nie';
  const d = abstand(tag, heute);
  if (d <= 0) return 'heute';
  if (d === 1) return 'gestern';
  return `vor ${d} Tagen`;
}

/** „1 Std. 5 Min.“, „12 Min.“, „unter 1 Min.“ – wie das Widget. */
export function dauer(sekunden) {
  const min = Math.round(sekunden / 60);
  if (min < 1) return 'unter 1 Min.';
  const std = Math.floor(min / 60);
  const rest = min % 60;
  if (!std) return `${min} Min.`;
  return rest ? `${std} Std. ${rest} Min.` : `${std} Std.`;
}

/* ------------------------------------------------------------------ *
 * Auswerten
 * ------------------------------------------------------------------ */

/**
 * Wie frisch: „frisch“ (bis 2 Tage), „mittel“ (bis 7), „alt“, „nie“ oder
 * „nichts“ (misst nichts).
 */
export function stufe(zuletzt, heute) {
  if (!zuletzt) return 'nie';
  const d = abstand(zuletzt, heute);
  if (d <= 2) return 'frisch';
  if (d <= 7) return 'mittel';
  return 'alt';
}

const zahl = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const text = (x) => (x === null || x === undefined ? '' : String(x).trim());
const liste = (x) => (Array.isArray(x) ? x : []);
const mehrzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

/*
 * Die Wette mit Uwe (Mahlzeit v35): 200 € Einsatz, 10 € zurück je Tag mit
 * 5 Portionen Obst und Gemüse und 10.000 Schritten, 28 Tage ab dem Tag nach
 * seinem Ja. Die Tage zählt Mahlzeit auf seinem Handy (mahlzeit_wette).
 */
export const WETTE_EINSATZ = 200;
export const WETTE_TAGE = 28;

export function wetteZeile(wer, w, heute) {
  if (!w || typeof w !== 'object') return '';
  const am = tagAus(w.am);
  if (w.antwort === 'nein') return `💶 Wette: ${wer} hat ${am ? `am ${datumKurz(am)} ` : ''}Nein gesagt.`;
  if (w.antwort !== 'ja') return '';
  const start = tagAus(w.start);
  const ende = tagAus(w.ende);
  if (!start || !ende) return '';
  const ok = liste(w.ok_tage).map(tagAus).filter(Boolean);
  const zurueck = Math.max(0, Math.min(WETTE_EINSATZ, Math.round(zahl(w.zurueck))));
  if (heute < start) return `💶 Wette: ${wer} hat ${am ? `am ${datumKurz(am)} ` : ''}Ja gesagt – er überweist dir ${WETTE_EINSATZ} €, los geht’s am ${datumKurz(start)}.`;
  if (heute > ende) return `💶 Wette mit ${wer} vorbei (${datumKurz(ende)}): ${ok.length} von ${WETTE_TAGE} Tagen geschafft – ${zurueck} € an ihn zurück, ${WETTE_EINSATZ - zurueck} € bleiben bei dir.`;
  const tagNr = Math.min(WETTE_TAGE, Math.round((Date.parse(heute) - Date.parse(start)) / 864e5) + 1);
  const zuletzt = ok.length ? ` (zuletzt ${datumKurz(ok.at(-1))})` : '';
  return `💶 Wette mit ${wer}: Tag ${tagNr} von ${WETTE_TAGE} · ${mehrzahl(ok.length, 'Tag', 'Tage')} geschafft${zuletzt} – bisher ${zurueck} € an ihn zurück.`;
}

/*
 * Saga der Schildmaid (a11): die Kapitel wie in js/quests.js im Repo Saga.
 * Kapitel zählen ab 1, Aufgaben (qi) ab 0.
 */
export const SAGA_KAPITEL = { 1: 'Kindheit', 2: 'Jugend', 3: 'Die junge Kriegerin', 4: 'Die Schildmaid', 5: 'Die Legende' };

/** „Kapitel 2 von 5 (Jugend), Aufgabe 3“ · „1 Std. 5 Min. gespielt“ · „Heldin „Amy““ · „Version 6“. */
export function sagaStand(z) {
  if (!z || typeof z !== 'object') return [];
  const out = [];
  const ch = Number(z.ch);
  const qi = Number(z.qi);
  if (z.done === true) out.push('Saga vollendet');
  else if (Number.isInteger(ch) && ch >= 1) {
    const titel = SAGA_KAPITEL[ch];
    out.push(`Kapitel ${ch} von 5${titel ? ` (${titel})` : ''}${Number.isInteger(qi) && qi >= 0 ? `, Aufgabe ${qi + 1}` : ''}`);
  }
  const s = Number(z.spielzeit);
  if (Number.isFinite(s) && s > 0) out.push(`${spielDauer(s)} gespielt`);
  const held = text(z.held).slice(0, 40);
  if (held && held !== text(z.wer)) out.push(`Heldin „${held}“`);
  if (Number.isInteger(Number(z.fassung)) && Number(z.fassung) > 0) out.push(`Version ${Number(z.fassung)}`);
  return out;
}

/**
 * Aus der Antwort von apps_uebersicht() je App:
 *   { app, zuletzt, stufe, wann, streifen: [{ tag, an, sekunden }], aktiv,
 *     leute: [{ name, zuletzt, wann, tage, sekunden, notiz }], weitere,
 *     zeilen: [Text], ...App-Angaben }
 * Sortiert: zuletzt benutzt zuerst, nie benutzt danach, „misst nichts“ ans Ende.
 */
export function auswerten(daten, heute = tagAus(daten && daten.heute) || tagAus(new Date().toISOString()), { bodycheck = [], mahlzeit = [] } = {}) {
  const d = daten || {};
  const fenster = letzteTage(heute);
  const imFenster = new Set(fenster);
  const ab = fenster[0];
  const apps = new Map(APPS.map((a) => [a.id, { ...a, leute: new Map(), zeilen: [] }]));

  const person = (app, name) => {
    const a = apps.get(app);
    if (!a || !name) return null;
    let p = a.leute.get(name);
    if (!p) {
      p = { name, tage: new Set(), sekunden: 0, zuletzt: null, notiz: [] };
      a.leute.set(name, p);
    }
    return p;
  };
  const merke = (p, tag) => {
    if (!p || !tag || tag > heute) return;
    if (tag >= ab) p.tage.add(tag);
    if (!p.zuletzt || tag > p.zuletzt) p.zuletzt = tag;
  };
  const sekundenJeTag = new Map();

  // Bildschirmzeit aus Tobis Widget: Sekunden je App und Tag.
  liste(d.bildschirmzeit).forEach((z) => {
    const s = zahl(z.sekunden);
    const tag = tagAus(z.tag);
    if (!apps.has(z.app) || !tag || s <= 0) return;
    const p = person(z.app, 'Tobi');
    merke(p, tag);
    if (imFenster.has(tag)) {
      p.sekunden += s;
      const k = `${z.app}|${tag}`;
      sekundenJeTag.set(k, (sekundenJeTag.get(k) || 0) + s);
    }
  });

  // Freizeit: Namen zu den Kennungen, dann „zuletzt in der App“ und Haken.
  const freizeitName = new Map();
  liste(d.freizeit).forEach((z) => { if (z.wer) freizeitName.set(z.wer, z.name || 'ohne Namen'); });

  // Tage aus apps_tag (Workout, Schilddrüse, Freizeit).
  liste(d.tage).forEach((z) => {
    const name = z.app === 'freizeit' ? freizeitName.get(z.wer) : z.wer;
    merke(person(z.app, name), tagAus(z.tag));
  });

  // Workout: je Name, mit letztem Training.
  liste(d.workout).forEach((z) => {
    const p = person('workout', z.wer);
    merke(p, tagAus(z.gesehen));
    if (!p) return;
    if (z.trainiert) {
      merke(p, tagAus(z.trainiert));
      p.notiz.push(`zuletzt trainiert am ${datumKurz(tagAus(z.trainiert))}`);
    }
    if (zahl(z.geraete) > 1) p.notiz.push(mehrzahl(zahl(z.geraete), 'Gerät', 'Geräte'));
  });

  // Schilddrüse: je Gerät.
  liste(d.schilddruese).forEach((z) => {
    const p = person('schilddruese', z.wer);
    merke(p, tagAus(z.zuletzt));
    if (p && z.erstmals) p.notiz.push(`an ${mehrzahl(zahl(z.tage), 'Tag', 'Tagen')} seit ${datumKurz(tagAus(z.erstmals))}`);
  });

  // Mahlzeit: ein Lebenszeichen je Gerät und Tag.
  const essen = new Map();
  const startbildschirm = new Set();
  liste(d.mahlzeit).forEach((z) => {
    const p = person('mahlzeit', z.wer);
    const tag = tagAus(z.tag);
    merke(p, tag);
    if (p && imFenster.has(tag)) essen.set(p, (essen.get(p) || 0) + zahl(z.essen));
    if (p && z.als_app) startbildschirm.add(p);
  });
  essen.forEach((n, p) => { if (n) p.notiz.push(`${mehrzahl(n, 'Eintrag', 'Einträge')} in ${TAGE} Tagen`); });
  startbildschirm.forEach((p) => p.notiz.push('vom Startbildschirm'));
  // Uwes Werte (mahlzeit_lesen, Meine Apps a4): je Gerät mit Werten ein
  // aufklappbarer Verlauf, dazu je Tag die Zahlen des Lebenszeichens. Ein
  // Gerät, das nur Uhr-Zeilen hat und nicht Uwe ist, war ein Test.
  // Die Wette (Mahlzeit v35, Meine Apps a9): oben in der Karte, was Uwe
  // geantwortet hat und was Tobi ihm zurückzahlt – ohne Aufklappen.
  liste(mahlzeit).forEach((e) => {
    const z = e && e.wer && wetteZeile(e.wer, e.wette, heute);
    if (z) apps.get('mahlzeit').zeilen.push(z);
  });
  apps.get('mahlzeit').werteBuecher = liste(mahlzeit)
    .filter((e) => e && e.wer && (liste(e.werte).length || liste(e.essen).length || (e.wer === 'Uwe' && liste(e.uhr).length)))
    .map((e) => ({
      wer: text(e.wer),
      essenGeteilt: liste(e.essen).length > 0,
      ueberblick: werteUeberblick(e),
      tage: werteTage(e, liste(d.mahlzeit).filter((z) => z && z.wer === e.wer)),
    }));
  const ki = liste(d.mahlzeit_ki).filter((z) => imFenster.has(tagAus(z.tag))).reduce((s, z) => s + zahl(z.n), 0);
  if (ki) apps.get('mahlzeit').zeilen.push(`KI: ${mehrzahl(ki, 'Anfrage', 'Anfragen')} in ${TAGE} Tagen`);

  // Freizeit: wer dabei ist.
  liste(d.freizeit).forEach((z) => {
    const p = person('freizeit', z.name || 'ohne Namen');
    [z.angelegt, z.offen, z.bock].forEach((t) => merke(p, tagAus(t)));
  });
  const leuteFreizeit = liste(d.freizeit).length;
  if (leuteFreizeit) apps.get('freizeit').zeilen.push(`${mehrzahl(leuteFreizeit, 'Person', 'Personen')} im Raum`);

  // Frag mal: Konten (Anmelden und Weiterlaufen der Sitzung) und Chats. Seit
  // a10 mit Namen (fragmal_name), sonst „Konto 1“.
  liste(d.fragmal_konten).forEach((z) => merke(person('fragmal', text(z.wer) || `Konto ${z.nr}`), tagAus(z.zuletzt)));
  const kiBox = { n: 0, zuletzt: null };
  const chats = new Map();
  liste(d.fragmal).forEach((z) => {
    const tag = tagAus(z.tag);
    if (z.app === 'fragmal') {
      const p = person('fragmal', werVon(z));
      merke(p, tag);
      if (p && imFenster.has(tag)) chats.set(p, (chats.get(p) || 0) + zahl(z.n));
    } else if (z.app === 'boxenstopp' && tag) {
      if (imFenster.has(tag)) kiBox.n += zahl(z.n);
      if (!kiBox.zuletzt || tag > kiBox.zuletzt) kiBox.zuletzt = tag;
    }
  });
  chats.forEach((n, p) => p.notiz.push(`${mehrzahl(n, 'Antwort', 'Antworten')} in ${TAGE} Tagen`));
  // Uhrzeiten (a10): wann geöffnet und wann gefragt wurde (fragmal_zeiten) –
  // je Person aufklappbar, in der Zeile die Uhrzeit des letzten Besuchs.
  const fm = apps.get('fragmal');
  fm.uhrBuecher = uhrzeiten(d.fragmal_zeiten, heute, ab);
  fm.uhrBuecher.forEach((u) => {
    const p = person('fragmal', u.wer);
    u.tage.forEach((t) => merke(p, t.tag));
    if (p) p.notiz.unshift(`zuletzt ${u.zuletzt.tag === heute ? '' : `am ${datumKurz(u.zuletzt.tag)} `}um ${u.zuletzt.uhr}`);
  });
  // Saga (a11): je Spielstand, wie weit (saga), und wann gespielt wurde
  // (saga_zeiten) – aufklappbar wie die Uhrzeiten in Frag mal.
  liste(d.saga).forEach((z) => {
    const p = person('saga', text(z.wer));
    merke(p, tagAus(z.geaendert));
    if (p) p.notiz.push(...sagaStand(z));
  });
  const sg = apps.get('saga');
  sg.uhrBuecher = uhrzeiten(d.saga_zeiten, heute, ab, 'saga');
  sg.uhrBuecher.forEach((u) => {
    const p = person('saga', u.wer);
    u.tage.forEach((t) => merke(p, t.tag));
    if (p) p.notiz.unshift(`zuletzt ${u.zuletzt.tag === heute ? '' : `am ${datumKurz(u.zuletzt.tag)} `}um ${u.zuletzt.uhr}`);
  });

  // Tutto (a17): je Gerät, dessen Besitzer „Okay“ gesagt hat (und Tobis eigene), wann zuletzt, welche Fassung
  // und ob installiert (tutto); wann und wo gespielt wird (tutto_zeiten) und was passiert (tutto_tun) –
  // aufklappbar wie die Uhrzeiten in Frag mal. Dazu ohne Namen die Zahlen je Tag (tutto_tage): Sie lassen die
  // Kästchen der Karte auch an Tagen leuchten, an denen nur jemand ohne „Okay“ gespielt hat.
  const tu = apps.get('tutto');
  liste(d.tutto).forEach((z) => {
    const p = person('tutto', text(z.wer));
    merke(p, tagAus(z.zuletzt));
    if (!p) return;
    const fassung = text(z.fassung);
    if (z.als_app === true && !p.notiz.includes('als App installiert')) p.notiz.push('als App installiert');
    if (/^[a-z]\d{1,4}$/.test(fassung) && !p.notiz.some((n) => n.startsWith('Fassung '))) p.notiz.push(`Fassung ${fassung}`);
  });
  tu.uhrBuecher = uhrzeiten([...liste(d.tutto_zeiten), ...liste(d.tutto_tun)], heute, ab, 'tutto');
  tu.uhrBuecher.forEach((u) => {
    const p = person('tutto', u.wer);
    u.tage.forEach((t) => merke(p, t.tag));
    if (!p) return;
    p.notiz.unshift(`zuletzt ${u.zuletzt.tag === heute ? '' : `am ${datumKurz(u.zuletzt.tag)} `}um ${u.zuletzt.uhr}`, ...liste(u.gespielt).map((g) => `${g} in ${TAGE} Tagen`));
  });
  const tuttoTage = liste(d.tutto_tage)
    .map((z) => ({ tag: tagAus(z.tag), offen: zahl(z.offen), training: zahl(z.training), partien: zahl(z.partien) }))
    .filter((z) => z.tag && z.tag <= heute && (z.offen > 0 || z.training > 0 || z.partien > 0));
  tu.tageOhneNamen = new Set(tuttoTage.map((z) => z.tag));
  // Gespielt wird, aber mit Namen ist noch niemand da: Das ist kein „noch nichts angekommen“.
  if (tuttoTage.length) tu.leer = 'Mit Namen ist noch niemand da. Tutto fragt jeden einmal, ob du sehen darfst, wie er spielt – wer „Okay“ sagt, steht hier.';
  const tuttoFenster = tuttoTage.filter((z) => imFenster.has(z.tag));
  if (tuttoFenster.length) {
    const summe = (k) => tuttoFenster.reduce((n, z) => n + z[k], 0);
    const offenTage = tuttoFenster.filter((z) => z.offen > 0);
    const meiste = Math.max(0, ...offenTage.map((z) => z.offen));
    tu.zeilen.push(`Alle Geräte zusammen, ohne Namen – in ${TAGE} Tagen: ${[
      offenTage.length ? `an ${mehrzahl(offenTage.length, 'Tag', 'Tagen')} geöffnet (höchstens ${mehrzahl(meiste, 'Gerät', 'Geräte')} am Tag)` : '',
      `${mehrzahl(summe('partien'), 'Partie', 'Partien')} am Tisch`,
      `${mehrzahl(summe('training'), 'Spiel', 'Spiele')} gegen Bots`,
    ].filter(Boolean).join(' · ')}`);
  }

  if (kiBox.zuletzt) {
    apps.get('boxenstopp').zeilen.push(kiBox.n
      ? `KI: ${mehrzahl(kiBox.n, 'Anfrage', 'Anfragen')} in ${TAGE} Tagen, zuletzt ${wann(kiBox.zuletzt, heute)}`
      : `KI: zuletzt am ${datumKurz(kiBox.zuletzt)}`);
  }

  // Boxenstopp (a7): wer an welchem Tag in den Listen etwas geändert hat – aus
  // dem Dashboard auf Tobis Handy (boxenstopp_aktiv). Öffnen allein sieht man
  // dort nicht, nur Ändern. Seit a13 (Boxenstopp v113) kommen die Sachen für
  // sich, als Liste „sachen:haupt“ oder „sachen:gast:<Name>“ – eigene Karte.
  const aenderungen = new Map();
  liste(d.boxenstopp).forEach((z) => {
    const lst = String(z.liste || '');
    const sachen = lst.startsWith(SACHEN);
    const p = person(sachen ? 'sachen' : 'boxenstopp', text(z.wer));
    const tag = tagAus(z.tag);
    merke(p, tag);
    if (p && imFenster.has(tag)) aenderungen.set(p, (aenderungen.get(p) || 0) + zahl(z.anzahl));
    // a14: von der Karte Sachen ein Tipp ins Boxenstopp-Dashboard, in den Reiter dieser Person (v114)
    if (p && sachen) p.link = { href: `../Boxenstopp/#dashboard=${encodeURIComponent(p.name)}`, text: 'Eingetragenes ansehen' };
    const eigene = sachen ? 'eigene Sachen' : 'eigene Liste';
    if (p && (sachen ? lst.slice(SACHEN.length) : lst).startsWith('gast:') && !p.notiz.includes(eigene)) p.notiz.push(eigene);
  });
  aenderungen.forEach((n, p) => { if (n) p.notiz.unshift(`${mehrzahl(n, 'Änderung', 'Änderungen')} in ${TAGE} Tagen`); });

  // Sachen (a15): wann die App offen ist (sachen_zeiten, von der App selbst) –
  // aufklappbar wie die Uhrzeiten in Frag mal, mit dem Tipp ins Dashboard.
  // Seit a16 dazu, was darin passiert (sachen_tun, nur nach „Okay“ in der App).
  const sa = apps.get('sachen');
  const sachenZeilen = [...(Array.isArray(d.sachen_zeiten) ? d.sachen_zeiten : []), ...(Array.isArray(d.sachen_tun) ? d.sachen_tun : [])];
  sa.uhrBuecher = uhrzeiten(sachenZeilen, heute, ab, 'sachen');
  sa.uhrBuecher.forEach((u) => {
    const p = person('sachen', u.wer);
    u.tage.forEach((t) => merke(p, t.tag));
    if (!p) return;
    p.notiz.unshift(`zuletzt ${u.zuletzt.tag === heute ? '' : `am ${datumKurz(u.zuletzt.tag)} `}um ${u.zuletzt.uhr}`);
    p.link = { href: `../Boxenstopp/#dashboard=${encodeURIComponent(p.name)}`, text: 'Eingetragenes ansehen' };
  });

  const boxStand = tagAus(d.boxenstopp_stand);
  if (!boxStand) {
    apps.get('boxenstopp').zeilen.push('Wer in den Listen etwas ändert, meldet Boxenstopp auf deinem Handy (ab Fassung v100) – noch nichts angekommen.');
  } else if (abstand(boxStand, heute) > 2) {
    const alt = `zuletzt abgeglichen am ${datumKurz(boxStand)} – das kommt, sobald Boxenstopp auf deinem Handy offen ist.`;
    apps.get('boxenstopp').zeilen.push(`Listen ${alt}`);
    apps.get('sachen').zeilen.push(`Änderungen ${alt}`);
  }

  // Das Widget: wann es zuletzt Zahlen geholt hat.
  if (d.widget) {
    const p = person('widget', 'Tobi');
    merke(p, tagAus(d.widget));
    if (p && tagAus(d.widget) === heute) p.notiz.push(`zuletzt um ${uhrAus(d.widget)} Zahlen geholt`);
  }

  // Body Check: je geteiltem Gerät das Tagebuch (bodycheck_lesen). Benutzt
  // ist ein Tag, an dem etwas eingetragen ist; dazu der Tag der letzten
  // Aktualisierung (die App schickt nur, wenn sich etwas geändert hat).
  const bc = apps.get('bodycheck');
  const geteilt = liste(bodycheck).filter((z) => z && z.stand && typeof z.stand === 'object');
  if (!geteilt.length) bc.misstNichts = bc.ungeteilt;
  bc.tagebuecher = geteilt.map((z) => {
    const name = text(z.name) || 'ohne Namen';
    const p = person('bodycheck', name);
    const tage = tagebuchTage(z.stand);
    merke(p, tagAus(z.aktualisiert));
    tage.forEach((t) => merke(p, t.tag));
    return { name, geraet: text(z.geraet), aktualisiert: z.aktualisiert || null, fassung: text(z.fassung), tage, mittel: standardMittel(z.stand), person: p };
  });
  bc.tagebuecher.forEach((t) => {
    const n = t.tage.filter((x) => imFenster.has(x.tag)).reduce((s, x) => s + x.eintraege.length, 0);
    if (n) t.person.notiz.push(`${mehrzahl(n, 'Eintrag', 'Einträge')} in ${TAGE} Tagen`);
    if (t.aktualisiert) {
      const tag = tagAus(t.aktualisiert);
      t.person.notiz.push(`aktualisiert ${tag === heute ? 'heute' : `am ${datumKurz(tag)}`} um ${uhrAus(t.aktualisiert)}`);
    }
    if (bc.tagebuecher.length > 1 && t.geraet) t.person.notiz.push(t.geraet);
    delete t.person;
  });

  const ergebnis = [...apps.values()].map((a) => {
    const leute = [...a.leute.values()]
      .map((p) => ({
        name: p.name,
        zuletzt: p.zuletzt,
        wann: wann(p.zuletzt, heute),
        tage: p.tage.size,
        sekunden: p.sekunden,
        notiz: p.notiz,
        link: p.link || null,
      }))
      .sort((x, y) => (y.zuletzt || '').localeCompare(x.zuletzt || '') || y.tage - x.tage || x.name.localeCompare(y.name, 'de'));
    // Tage ohne Namen (Tutto, a17) zählen für „zuletzt“ und die Kästchen mit, gehören aber zu niemandem.
    const ohneNamen = a.tageOhneNamen || new Set();
    const zuletzt = [...ohneNamen].reduce((m, t) => (!m || t > m ? t : m), leute.reduce((m, p) => (p.zuletzt && (!m || p.zuletzt > m) ? p.zuletzt : m), null));
    const streifen = fenster.map((tag) => ({
      tag,
      an: ohneNamen.has(tag) || [...a.leute.values()].some((p) => p.tage.has(tag)),
      sekunden: sekundenJeTag.get(`${a.id}|${tag}`) || 0,
    }));
    // Ein Gerät ohne Namen, das nur an einem Tag kurz da war und sonst nichts
    // getan hat (meist ein Test oder ein Ausprobieren), steht neben jemandem,
    // der die App wirklich benutzt, unter „Weitere“.
    const stamm = leute.some((p) => p.tage >= 2);
    const nebenbei = (p) => stamm && p.name.startsWith('Gerät ') && p.tage <= 1 && !p.notiz.length;
    const { tageOhneNamen, ...rest } = a;
    void tageOhneNamen;
    return {
      ...rest,
      leute: leute.filter((p) => p.tage && !nebenbei(p)),
      weitere: leute.filter((p) => !p.tage || nebenbei(p)),
      zuletzt,
      stufe: a.misstNichts ? 'nichts' : stufe(zuletzt, heute),
      wann: a.misstNichts ? (a.ungeteilt ? 'nicht geteilt' : 'misst nichts') : wann(zuletzt, heute),
      streifen,
      aktiv: streifen.filter((t) => t.an).length,
    };
  });

  const rang = (a) => (a.misstNichts ? 2 : a.zuletzt ? 0 : 1);
  return ergebnis.sort((x, y) => rang(x) - rang(y)
    || (y.zuletzt || '').localeCompare(x.zuletzt || '')
    || APPS.findIndex((a) => a.id === x.id) - APPS.findIndex((a) => a.id === y.id));
}

/**
 * Der Satz ganz oben: wie viele Apps in den letzten 7 Tagen benutzt wurden,
 * und welche still sind – mit dem Tag, seit dem.
 */
export function zusammenfassung(apps, heute) {
  const gemessen = apps.filter((a) => !a.misstNichts);
  const benutzt = gemessen.filter((a) => a.zuletzt && abstand(a.zuletzt, heute) <= 7);
  const still = gemessen.filter((a) => !a.zuletzt || abstand(a.zuletzt, heute) > 7)
    .map((a) => (a.zuletzt ? `${a.name} (seit ${datumKurz(a.zuletzt)})` : `${a.name} (noch nie)`));
  return {
    satz: `In den letzten 7 Tagen benutzt: ${benutzt.length} von ${gemessen.length} Apps.`,
    still: still.length ? `Still: ${still.join(', ')}.` : 'Keine ist still.',
  };
}
