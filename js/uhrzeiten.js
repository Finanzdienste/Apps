/*
 * Wann Frag mal benutzt wird – Uhrzeiten je Person (Meine Apps a10).
 *
 * Tobi, 17.12.2026: „ich will sehen können zu welchen Uhrzeiten Amy die KI
 * app nutzt“. Bis dahin kannte die Übersicht nur den Tag der letzten
 * Anmeldung und die Tage mit Antworten (aus den Kosten). Seit dem 17.12.
 * merkt sich die Funktion amy-chat (Repo Finanzdienste/Amy) je angemeldeter
 * Anfrage Zeit und Art: „offen“ (die App fragt beim Start und beim
 * Zurückkommen ihr Guthaben ab) oder „frage“. Kein Text, kein Modell. Frag
 * mal sagt Amy einmal und in den Einstellungen, dass Tobi die Uhrzeiten sieht.
 *
 * Aus den Zeitpunkten werden Besuche: Was am selben Tag weniger als
 * 30 Minuten auseinanderliegt, gehört zusammen („12:54–13:20 · 2 Fragen“,
 * „18:02 · nur geöffnet“). Dazu je Stunde des Tages, an wie vielen der
 * letzten 14 Tage jemand in dieser Stunde da war – der Streifen 0–24 Uhr –,
 * und die Besuche nach Tageszeit.
 *
 * Seit a11 dasselbe für Saga der Schildmaid (`art = 'saga'`): Tobi, 18.12.2026:
 * „Ich will das Wikinger Spiel, also obs genutzt wird usw auch in der Master
 * Übersicht haben“. Dort ist ein Zeitpunkt ein Abgleich des Spielstands (beim
 * Spielen alle 25 Sekunden, je zwei Minuten eine Zeile in saga_nutzung) mit
 * der Spielzeit des Spielstands, Kapitel und Aufgabe. Ein Besuch sagt dann,
 * wie lange gespielt wurde und wie weit es ging („31 Min. gespielt · Kapitel
 * 2: Aufgabe 3 → 5“) statt der Fragen.
 *
 * Seit a15 auch für die Sachen-App (`art = 'sachen'`): Tobi, 21.12.2026:
 * „Marielle war drin aber hier wirds nicht angezeigt“. Die App meldet selbst,
 * wann sie offen ist (Boxenstopp sachen/lebenszeichen.js, Sachen v27): beim
 * Öffnen, beim Zurückkommen und alle zwei Minuten, solange sie vorn ist – je
 * zwei Minuten eine Zeile in sachen_nutzung. Ein Besuch sagt, wie lange sie
 * offen war („18:02–18:14 · 12 Min. offen“, ein einzelner Zeitpunkt „kurz
 * geöffnet“).
 *
 * Reine Funktionen; tests/test-apps.mjs prüft sie in Node. Uhrzeiten und
 * Tage immer in Berlin.
 */
import { tagKopf } from './tagebuch.js';

/** Längere Pausen trennen zwei Besuche. */
export const PAUSE_MIN = 30;

const TAG = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
const UHR = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Tageszeiten nach Stunde, in dieser Reihenfolge bei Gleichstand. */
const TAGESZEITEN = [
  ['morgens', 5, 11],
  ['mittags', 11, 14],
  ['nachmittags', 14, 18],
  ['abends', 18, 23],
  ['nachts', 23, 29], // 23 bis 5 Uhr
];
export function tageszeit(stunde) {
  const h = stunde < 5 ? stunde + 24 : stunde;
  return TAGESZEITEN.find(([, von, bis]) => h >= von && h < bis)[0];
}

const liste = (x) => (Array.isArray(x) ? x : []);
const text = (x) => (x === null || x === undefined ? '' : String(x).trim());
const mehrzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
const zahl = (x) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
const mal = (n) => (n === 1 ? 'einmal' : `${n}-mal`);
/** „1 Std. 5 Min.“, „12 Min.“, „unter 1 Min.“ – wie dauer() in modell.js. */
export function spielDauer(sekunden) {
  const min = Math.round(sekunden / 60);
  if (min < 1) return 'unter 1 Min.';
  const std = Math.floor(min / 60);
  const rest = min % 60;
  if (!std) return `${min} Min.`;
  return rest ? `${std} Std. ${rest} Min.` : `${std} Std.`;
}
const kurz = (tag) => {
  const [, m, d] = tag.split('-');
  return `${Number(d)}.${Number(m)}.`;
};

/** Wessen Zeile: der Name aus fragmal_name, sonst „Konto 1“. */
export function werVon(z) {
  return text(z && z.wer) || (z && z.konto ? `Konto ${z.konto}` : 'ohne Konto');
}

/**
 * Zeilen aus fragmal_zeiten oder saga_zeiten → sortierte Zeitpunkte
 * { ms, tag, uhr, stunde, frage, spielzeit, ch, qi } (die letzten drei nur bei
 * Saga, sonst null).
 */
export function zeitpunkte(zeilen) {
  return liste(zeilen)
    .map((z) => {
      const ms = Date.parse(z && z.zeit);
      if (!Number.isFinite(ms)) return null;
      const d = new Date(ms);
      const uhr = UHR.format(d);
      return {
        ms, tag: TAG.format(d), uhr, stunde: Number(uhr.slice(0, 2)), frage: z.art === 'frage',
        spielzeit: zahl(z.spielzeit), ch: zahl(z.ch), qi: zahl(z.qi),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.ms - b.ms);
}

/**
 * Zeitpunkte → Besuche { tag, von, bis, stunde, fragen, sekunden, start, ende,
 * ms0, ms1 } (ms0/ms1: erster und letzter Zeitpunkt – die Sachen-App rechnet
 * daraus, wie lange sie offen war).
 *
 * Saga: `sekunden` ist die gespielte Zeit – um wie viel die Spielzeit des
 * Spielstands seit dem Zeitpunkt davor gewachsen ist. Fällt sie (eine neue
 * Saga beginnt bei 0), zählt der neue Wert. Vor dem ersten Zeitpunkt ist
 * nichts bekannt; der erste Besuch zählt erst ab da. `start` und `ende` sind
 * Kapitel und Aufgabe vor und nach dem Besuch ({ ch, qi } oder null).
 */
export function besuche(punkte) {
  const out = [];
  let bisMs = 0;
  let vorher = null;
  for (const p of punkte) {
    let b = out.at(-1);
    if (!(b && b.tag === p.tag && p.ms - bisMs < PAUSE_MIN * 60000)) {
      const start = vorher && vorher.ch !== null ? { ch: vorher.ch, qi: vorher.qi } : (p.ch !== null ? { ch: p.ch, qi: p.qi } : null);
      b = { tag: p.tag, von: p.uhr, bis: p.uhr, stunde: p.stunde, fragen: 0, sekunden: 0, start, ende: start, ms0: p.ms, ms1: p.ms };
      out.push(b);
    }
    b.bis = p.uhr;
    b.ms1 = p.ms;
    if (p.frage) b.fragen++;
    if (p.spielzeit !== null && vorher && vorher.spielzeit !== null) {
      b.sekunden += p.spielzeit >= vorher.spielzeit ? p.spielzeit - vorher.spielzeit : p.spielzeit;
    }
    if (p.ch !== null) b.ende = { ch: p.ch, qi: p.qi };
    bisMs = p.ms;
    vorher = p;
  }
  return out;
}

/** Saga: „Kapitel 2: Aufgabe 3 → 5“, „Kapitel 1 → 2“ oder nichts. */
export function weiterText(start, ende) {
  if (!start || !ende || ende.ch === null) return '';
  if (ende.ch !== start.ch) return `Kapitel ${start.ch} → ${ende.ch}`;
  if (ende.qi !== null && start.qi !== null && ende.qi !== start.qi) return `Kapitel ${ende.ch}: Aufgabe ${start.qi + 1} → ${ende.qi + 1}`;
  return '';
}

/**
 * „12:54–13:20“ und „2 Fragen“ oder „nur geöffnet“ – bei Saga
 * „31 Min. gespielt · Kapitel 2: Aufgabe 3 → 5“.
 */
/** Sachen: wie lange offen, aus dem ersten und letzten Zeitpunkt des Besuchs. */
export const offenSekunden = (b) => Math.max(0, ((b.ms1 || 0) - (b.ms0 || 0)) / 1000);

export function besuchText(b, art = 'fragmal') {
  const zeit = b.von === b.bis ? b.von : `${b.von}–${b.bis}`;
  if (art === 'sachen') return { zeit, text: b.ms1 > b.ms0 ? `${spielDauer(offenSekunden(b))} offen` : 'kurz geöffnet' };
  if (art === 'saga') {
    const weiter = weiterText(b.start, b.ende);
    return { zeit, text: `${spielDauer(b.sekunden)} gespielt${weiter ? ` · ${weiter}` : ''}` };
  }
  return { zeit, text: b.fragen ? mehrzahl(b.fragen, 'Frage', 'Fragen') : 'nur geöffnet' };
}

/**
 * Je Person (neueste zuerst):
 *   { wer, zuletzt: { tag, uhr }, ueberblick: [Text], stunden: [24 Zahlen],
 *     tage: [{ tag, kopf, summe, besuche: [{ zeit, text }] }] }
 * `ab` ist der erste Tag des Fensters (14 Tage); stunden und Überblick zählen
 * nur darin, die Tage reichen so weit zurück, wie der Server schickt.
 */
export function uhrzeiten(zeilen, heute, ab, art = 'fragmal') {
  const saga = art === 'saga';
  const sachen = art === 'sachen';
  const nachWer = new Map();
  liste(zeilen).forEach((z) => {
    const wer = werVon(z);
    if (!nachWer.has(wer)) nachWer.set(wer, []);
    nachWer.get(wer).push(z);
  });
  return [...nachWer.entries()].map(([wer, eigene]) => {
    const punkte = zeitpunkte(eigene).filter((p) => p.tag <= heute);
    if (!punkte.length) return null;
    const alle = besuche(punkte);
    const imFenster = alle.filter((b) => b.tag >= ab);
    const punkteFenster = punkte.filter((p) => p.tag >= ab);

    const stundenTage = Array.from({ length: 24 }, () => new Set());
    punkteFenster.forEach((p) => stundenTage[p.stunde].add(p.tag));
    const stunden = stundenTage.map((s) => s.size);

    const letzter = punkte.at(-1);
    const ueberblick = [`Zuletzt ${letzter.tag === heute ? 'heute' : `am ${kurz(letzter.tag)}`} um ${letzter.uhr}`];
    if (imFenster.length) {
      const tage = new Set(imFenster.map((b) => b.tag)).size;
      const fragen = imFenster.reduce((s, b) => s + b.fragen, 0);
      const sekunden = imFenster.reduce((s, b) => s + b.sekunden, 0);
      const offen = imFenster.reduce((s, b) => s + offenSekunden(b), 0);
      ueberblick.push(saga
        ? `In 14 Tagen: ${mal(imFenster.length)} gespielt an ${mehrzahl(tage, 'Tag', 'Tagen')}, zusammen ${spielDauer(sekunden)}`
        : sachen ? `In 14 Tagen: ${mehrzahl(imFenster.length, 'Besuch', 'Besuche')} an ${mehrzahl(tage, 'Tag', 'Tagen')}${offen ? `, zusammen ${spielDauer(offen)} offen` : ''}`
        : `In 14 Tagen: ${mehrzahl(imFenster.length, 'Besuch', 'Besuche')} an ${mehrzahl(tage, 'Tag', 'Tagen')}, ${fragen ? mehrzahl(fragen, 'Frage', 'Fragen') : 'keine Frage'}`);
      const zaehler = new Map();
      imFenster.forEach((b) => zaehler.set(tageszeit(b.stunde), (zaehler.get(tageszeit(b.stunde)) || 0) + 1));
      const reihe = TAGESZEITEN.map(([name]) => name);
      const sortiert = [...zaehler.entries()].sort((x, y) => y[1] - x[1] || reihe.indexOf(x[0]) - reihe.indexOf(y[0]));
      ueberblick.push(`Nach Tageszeit: ${sortiert.map(([name, n]) => `${name} ${n}`).join(' · ')}`);
    }

    const tage = [];
    for (const b of alle) {
      let t = tage.at(-1);
      if (!t || t.tag !== b.tag) {
        t = { tag: b.tag, kopf: tagKopf(b.tag), besuche: [], fragen: 0, sekunden: 0, offen: 0 };
        tage.push(t);
      }
      t.besuche.push(besuchText(b, art));
      t.fragen += b.fragen;
      t.sekunden += b.sekunden;
      t.offen += offenSekunden(b);
    }
    tage.forEach((t) => {
      t.summe = saga
        ? `${mal(t.besuche.length)} gespielt · ${spielDauer(t.sekunden)}`
        : sachen ? `${mehrzahl(t.besuche.length, 'Besuch', 'Besuche')} · ${t.offen ? `${spielDauer(t.offen)} offen` : 'kurz geöffnet'}`
        : `${mehrzahl(t.besuche.length, 'Besuch', 'Besuche')} · ${t.fragen ? mehrzahl(t.fragen, 'Frage', 'Fragen') : 'nur geöffnet'}`;
      delete t.fragen;
      delete t.sekunden;
      delete t.offen;
    });
    return { wer, zuletzt: { tag: letzter.tag, uhr: letzter.uhr }, ueberblick, stunden, tage: tage.reverse() };
  }).filter(Boolean)
    .sort((x, y) => (y.zuletzt.tag + y.zuletzt.uhr).localeCompare(x.zuletzt.tag + x.zuletzt.uhr));
}
