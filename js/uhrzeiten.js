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
const kurz = (tag) => {
  const [, m, d] = tag.split('-');
  return `${Number(d)}.${Number(m)}.`;
};

/** Wessen Zeile: der Name aus fragmal_name, sonst „Konto 1“. */
export function werVon(z) {
  return text(z && z.wer) || (z && z.konto ? `Konto ${z.konto}` : 'ohne Konto');
}

/** Zeilen aus fragmal_zeiten → sortierte Zeitpunkte { ms, tag, uhr, stunde, frage }. */
export function zeitpunkte(zeilen) {
  return liste(zeilen)
    .map((z) => {
      const ms = Date.parse(z && z.zeit);
      if (!Number.isFinite(ms)) return null;
      const d = new Date(ms);
      const uhr = UHR.format(d);
      return { ms, tag: TAG.format(d), uhr, stunde: Number(uhr.slice(0, 2)), frage: z.art === 'frage' };
    })
    .filter(Boolean)
    .sort((a, b) => a.ms - b.ms);
}

/** Zeitpunkte → Besuche { tag, von, bis, stunde, fragen }. */
export function besuche(punkte) {
  const out = [];
  let bisMs = 0;
  for (const p of punkte) {
    const b = out.at(-1);
    if (b && b.tag === p.tag && p.ms - bisMs < PAUSE_MIN * 60000) {
      b.bis = p.uhr;
      if (p.frage) b.fragen++;
    } else {
      out.push({ tag: p.tag, von: p.uhr, bis: p.uhr, stunde: p.stunde, fragen: p.frage ? 1 : 0 });
    }
    bisMs = p.ms;
  }
  return out;
}

/** „12:54–13:20“ und „2 Fragen“ oder „nur geöffnet“. */
export function besuchText(b) {
  return {
    zeit: b.von === b.bis ? b.von : `${b.von}–${b.bis}`,
    text: b.fragen ? mehrzahl(b.fragen, 'Frage', 'Fragen') : 'nur geöffnet',
  };
}

/**
 * Je Person (neueste zuerst):
 *   { wer, zuletzt: { tag, uhr }, ueberblick: [Text], stunden: [24 Zahlen],
 *     tage: [{ tag, kopf, summe, besuche: [{ zeit, text }] }] }
 * `ab` ist der erste Tag des Fensters (14 Tage); stunden und Überblick zählen
 * nur darin, die Tage reichen so weit zurück, wie der Server schickt.
 */
export function uhrzeiten(zeilen, heute, ab) {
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
      ueberblick.push(`In 14 Tagen: ${mehrzahl(imFenster.length, 'Besuch', 'Besuche')} an ${mehrzahl(tage, 'Tag', 'Tagen')}, ${fragen ? mehrzahl(fragen, 'Frage', 'Fragen') : 'keine Frage'}`);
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
        t = { tag: b.tag, kopf: tagKopf(b.tag), besuche: [], fragen: 0 };
        tage.push(t);
      }
      t.besuche.push(besuchText(b));
      t.fragen += b.fragen;
    }
    tage.forEach((t) => {
      t.summe = `${mehrzahl(t.besuche.length, 'Besuch', 'Besuche')} · ${t.fragen ? mehrzahl(t.fragen, 'Frage', 'Fragen') : 'nur geöffnet'}`;
      delete t.fragen;
    });
    return { wer, zuletzt: { tag: letzter.tag, uhr: letzter.uhr }, ueberblick, stunden, tage: tage.reverse() };
  }).filter(Boolean)
    .sort((x, y) => (y.zuletzt.tag + y.zuletzt.uhr).localeCompare(x.zuletzt.tag + x.zuletzt.uhr));
}
