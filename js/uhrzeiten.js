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
 * Seit a16 auch, was in der Sachen-App passiert: Tobi, 25.12.2026, mit einem
 * Bild von „Uhrzeiten von Marielle“: „Kann man nicht machen dass ich genau
 * sehen kann was sie so macht?“ Nach ihrem „Okay“ in der App (Boxenstopp
 * sachen/tun.js, Sachen v29) kommen Zeilen aus sachen_tun dazu – mit `was`
 * (alle, liste, sache, filter, neu, geaendert, weg, liste_neu,
 * liste_geaendert, liste_weg), `name` und `mehr`. Sie zählen wie Zeitpunkte
 * (die App ist ja offen) und stehen unter ihrem Besuch, je eine Zeile mit
 * Uhrzeit („18:03 Liste „Schuhe“ geöffnet“, „18:05 „Lederjacke“ geändert:
 * Notiz, Foto“). Was zweimal hintereinander gleich ist, steht einmal.
 *
 * Seit a17 auch für Tutto (`art = 'tutto'`): Tobi, 30.12.2026: „Außerdem will
 * ich die Nutzung im Detail unter meine Apps sehen können“. Tutto (ab Fassung
 * t3, js/melden.js dort) fragt jeden einmal „Darf Tobi sehen, wie du spielst?“;
 * erst nach „Okay“ – und von Tobis eigenen Geräten – kommen Zeitpunkte aus
 * tutto_nutzung (je zwei Minuten und Ort eine Zeile, mit `wo`: start, lobby,
 * tisch, training) und Zeilen aus tutto_tun (`was`: tisch_neu, tisch_dazu,
 * partie_start, partie_ende, training_ende, installiert; `mehr` ist der fertige
 * Text aus der App, nur mit dem Eigenen – Platz, Punkte, nie die der anderen).
 * Ein Besuch sagt, wie lange die App offen war und wo („25 Min. offen · am
 * Tisch, gegen Bots“), darunter, was passiert ist („18:20 Partie beendet:
 * gewonnen · 6.200 Punkte …“).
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
/** Ab so vielen Zeilen in einem Besuch steht der Rest als „+ N weitere“. */
export const TUN_MAX = 40;

/** Was Ändern ist (zählt im Überblick als „Änderungen“). */
const AENDERN = new Set(['neu', 'geaendert', 'weg', 'liste_neu', 'liste_geaendert', 'liste_weg']);

const anf = (x) => `„${text(x) || 'ohne Namen'}“`;
/** Eine Zeile aus sachen_tun als Satz – nur Text, die Ansicht setzt ihn mit esc(). */
export function tunText({ was, name, mehr }) {
  const m = text(mehr);
  switch (was) {
    case 'alle': return 'alle Listen angesehen';
    case 'liste': return `Liste ${anf(name)} geöffnet`;
    case 'sache': return `${anf(name)} angesehen${m ? ` · ${m}` : ''}`;
    case 'filter': return `${m || 'Auswahl'} ${anf(name)} angesehen`;
    case 'neu': return `neu: ${anf(name)}${m ? ` · ${m}` : ''}`;
    case 'geaendert': return `${anf(name)} geändert${m ? `: ${m}` : ''}`;
    case 'weg': return `${anf(name)} gelöscht${m ? ` · ${m}` : ''}`;
    case 'liste_neu': return `Liste ${anf(name)} angelegt`;
    case 'liste_geaendert': return `Liste ${anf(name)} geändert${m ? `: ${m}` : ''}`;
    case 'liste_weg': return `Liste ${anf(name)} gelöscht`;
    // Tutto (a17): `mehr` kommt fertig aus der App
    case 'tisch_neu': return 'Tisch aufgemacht';
    case 'tisch_dazu': return 'an einen Tisch gesetzt';
    case 'partie_start': return `Partie gestartet${m ? ` · ${m}` : ''}`;
    case 'partie_ende': return `Partie beendet${m ? `: ${m}` : ''}`;
    // In Tutto heißt es seit t4 „Gegen Bots“; `training` ist nur noch der Name im Code und in den Tabellen (a18).
    case 'training_ende': return `Spiel gegen Bots beendet${m ? `: ${m}` : ''}`;
    case 'installiert': return 'als App installiert';
    default: return '';
  }
}

const kurz = (tag) => {
  const [, m, d] = tag.split('-');
  return `${Number(d)}.${Number(m)}.`;
};

/** Wessen Zeile: der Name aus fragmal_name, sonst „Konto 1“. */
export function werVon(z) {
  return text(z && z.wer) || (z && z.konto ? `Konto ${z.konto}` : 'ohne Konto');
}

/** Tutto: wo jemand in der App ist – so steht es im Besuch. Die Startseite allein heißt „nur die Startseite“. */
export const TUTTO_ORTE = { lobby: 'Lobby', tisch: 'am Tisch', training: 'gegen Bots' };
/** Tutto: „am Tisch, gegen Bots“ – in der Reihenfolge, in der die Orte im Besuch vorkamen. */
export function orteText(b) {
  const orte = (b.orte || []).map((o) => TUTTO_ORTE[o]).filter(Boolean);
  if (orte.length) return orte.join(', ');
  return (b.orte || []).includes('start') ? 'nur die Startseite' : '';
}
/** Tutto: Partien am Tisch und Spiele gegen Bots, die in diesen Besuchen zu Ende gingen – { partien, siege, trainings, trainingSiege }. */
export function tuttoZahlen(besuchsListe) {
  const z = { partien: 0, siege: 0, trainings: 0, trainingSiege: 0 };
  besuchsListe.forEach((b) => (b.tun || []).forEach((t) => {
    const gewonnen = /^gewonnen\b/.test(t.mehr || '');
    if (t.was === 'partie_ende') { z.partien++; if (gewonnen) z.siege++; }
    if (t.was === 'training_ende') { z.trainings++; if (gewonnen) z.trainingSiege++; }
  }));
  return z;
}
/** Tutto: „2 Partien am Tisch (1 gewonnen)“ und „1 Spiel gegen Bots“ – nur, was es gab. */
export function tuttoZahlenText(z) {
  const out = [];
  if (z.partien) out.push(`${mehrzahl(z.partien, 'Partie', 'Partien')} am Tisch${z.siege ? ` (${z.siege} gewonnen)` : ''}`);
  if (z.trainings) out.push(`${mehrzahl(z.trainings, 'Spiel', 'Spiele')} gegen Bots${z.trainingSiege ? ` (${z.trainingSiege} gewonnen)` : ''}`);
  return out;
}

/**
 * Zeilen aus fragmal_zeiten oder saga_zeiten → sortierte Zeitpunkte
 * { ms, tag, uhr, stunde, frage, spielzeit, ch, qi, tun, wo } (spielzeit, ch, qi
 * nur bei Saga, sonst null; tun nur bei Zeilen aus sachen_tun und tutto_tun:
 * { was, name, mehr }, sonst null; wo nur bei Zeilen aus tutto_zeiten).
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
        tun: typeof z.was === 'string' && tunText(z) ? { was: z.was, name: text(z.name), mehr: text(z.mehr) } : null,
        wo: typeof z.wo === 'string' ? z.wo : '',
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.ms - b.ms);
}

/**
 * Zeitpunkte → Besuche { tag, von, bis, stunde, fragen, sekunden, start, ende,
 * ms0, ms1, tun } (ms0/ms1: erster und letzter Zeitpunkt – die Sachen-App rechnet
 * daraus, wie lange sie offen war; tun: was dabei passiert ist, [{ uhr, was,
 * name, mehr }]).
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
      b = { tag: p.tag, von: p.uhr, bis: p.uhr, stunde: p.stunde, fragen: 0, sekunden: 0, start, ende: start, ms0: p.ms, ms1: p.ms, tun: [], orte: [] };
      out.push(b);
    }
    if (p.wo && !b.orte.includes(p.wo)) b.orte.push(p.wo);
    b.bis = p.uhr;
    b.ms1 = p.ms;
    if (p.frage) b.fragen++;
    if (p.tun) b.tun.push({ uhr: p.uhr, ...p.tun });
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

/** Sachen: wie lange offen, aus dem ersten und letzten Zeitpunkt des Besuchs. */
export const offenSekunden = (b) => Math.max(0, ((b.ms1 || 0) - (b.ms0 || 0)) / 1000);

/** Sachen: wie oft in einem Besuch etwas angelegt, geändert oder gelöscht wurde. */
export const aenderungenIn = (b) => (b.tun || []).filter((t) => AENDERN.has(t.was)).length;

/**
 * Sachen: was im Besuch passiert ist, als Zeilen { zeit, text } – was zweimal
 * hintereinander gleich ist, einmal; mehr als TUN_MAX: der Rest als „+ N weitere“.
 */
export function tunZeilen(b) {
  const zeilen = [];
  (b.tun || []).forEach((t) => {
    const satz = tunText(t);
    if (satz && zeilen.at(-1)?.text !== satz) zeilen.push({ zeit: t.uhr, text: satz });
  });
  if (zeilen.length <= TUN_MAX) return zeilen;
  const rest = zeilen.length - TUN_MAX + 1;
  return [...zeilen.slice(0, TUN_MAX - 1), { zeit: '', text: `+ ${rest} weitere` }];
}

/**
 * „12:54–13:20“ und „2 Fragen“ oder „nur geöffnet“ – bei Saga
 * „31 Min. gespielt · Kapitel 2: Aufgabe 3 → 5“, bei Sachen „12 Min. offen ·
 * 2 Änderungen“ und darunter, was passiert ist (`tun`).
 */
export function besuchText(b, art = 'fragmal') {
  const zeit = b.von === b.bis ? b.von : `${b.von}–${b.bis}`;
  if (art === 'sachen') {
    const n = aenderungenIn(b);
    const offen = b.ms1 > b.ms0 ? `${spielDauer(offenSekunden(b))} offen` : 'kurz geöffnet';
    return { zeit, text: `${offen}${n ? ` · ${mehrzahl(n, 'Änderung', 'Änderungen')}` : ''}`, tun: tunZeilen(b) };
  }
  if (art === 'saga') {
    const weiter = weiterText(b.start, b.ende);
    return { zeit, text: `${spielDauer(b.sekunden)} gespielt${weiter ? ` · ${weiter}` : ''}` };
  }
  if (art === 'tutto') {
    const offen = b.ms1 > b.ms0 ? `${spielDauer(offenSekunden(b))} offen` : 'kurz geöffnet';
    return { zeit, text: [offen, orteText(b)].filter(Boolean).join(' · '), tun: tunZeilen(b) };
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
  const tutto = art === 'tutto';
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
      const geaendert = imFenster.reduce((s, b) => s + aenderungenIn(b), 0);
      ueberblick.push(saga
        ? `In 14 Tagen: ${mal(imFenster.length)} gespielt an ${mehrzahl(tage, 'Tag', 'Tagen')}, zusammen ${spielDauer(sekunden)}`
        : sachen ? `In 14 Tagen: ${mehrzahl(imFenster.length, 'Besuch', 'Besuche')} an ${mehrzahl(tage, 'Tag', 'Tagen')}${offen ? `, zusammen ${spielDauer(offen)} offen` : ''}${geaendert ? `, ${mehrzahl(geaendert, 'Änderung', 'Änderungen')}` : ''}`
        : tutto ? `In 14 Tagen: ${mehrzahl(imFenster.length, 'Besuch', 'Besuche')} an ${mehrzahl(tage, 'Tag', 'Tagen')}${offen ? `, zusammen ${spielDauer(offen)} offen` : ''}`
        : `In 14 Tagen: ${mehrzahl(imFenster.length, 'Besuch', 'Besuche')} an ${mehrzahl(tage, 'Tag', 'Tagen')}, ${fragen ? mehrzahl(fragen, 'Frage', 'Fragen') : 'keine Frage'}`);
      if (tutto) {
        const gespielt = tuttoZahlenText(tuttoZahlen(imFenster));
        if (gespielt.length) ueberblick.push(`Zu Ende gespielt: ${gespielt.join(' · ')}`);
      }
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
        t = { tag: b.tag, kopf: tagKopf(b.tag), besuche: [], fragen: 0, sekunden: 0, offen: 0, geaendert: 0, roh: [] };
        tage.push(t);
      }
      t.besuche.push(besuchText(b, art));
      t.roh.push(b);
      t.fragen += b.fragen;
      t.sekunden += b.sekunden;
      t.offen += offenSekunden(b);
      t.geaendert += aenderungenIn(b);
    }
    tage.forEach((t) => {
      t.summe = saga
        ? `${mal(t.besuche.length)} gespielt · ${spielDauer(t.sekunden)}`
        : sachen ? `${mehrzahl(t.besuche.length, 'Besuch', 'Besuche')} · ${t.offen ? `${spielDauer(t.offen)} offen` : 'kurz geöffnet'}${t.geaendert ? ` · ${mehrzahl(t.geaendert, 'Änderung', 'Änderungen')}` : ''}`
        : tutto ? [`${mehrzahl(t.besuche.length, 'Besuch', 'Besuche')}`, t.offen ? `${spielDauer(t.offen)} offen` : 'kurz geöffnet', ...tuttoZahlenText(tuttoZahlen(t.roh))].join(' · ')
        : `${mehrzahl(t.besuche.length, 'Besuch', 'Besuche')} · ${t.fragen ? mehrzahl(t.fragen, 'Frage', 'Fragen') : 'nur geöffnet'}`;
      delete t.roh;
      delete t.fragen;
      delete t.sekunden;
      delete t.offen;
      delete t.geaendert;
    });
    return {
      wer, zuletzt: { tag: letzter.tag, uhr: letzter.uhr }, ueberblick, stunden, tage: tage.reverse(),
      // Tutto: für die Zeile der Person – „2 Partien am Tisch (1 gewonnen)“, „1 Spiel gegen Bots“ in 14 Tagen
      ...(tutto ? { gespielt: tuttoZahlenText(tuttoZahlen(imFenster)) } : {}),
    };
  }).filter(Boolean)
    .sort((x, y) => (y.zuletzt.tag + y.zuletzt.uhr).localeCompare(x.zuletzt.tag + x.zuletzt.uhr));
}
