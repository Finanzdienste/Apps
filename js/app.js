/*
 * Meine Apps – die Seite.
 *
 * Holt mit einem Aufruf alles, was die Apps melden (apps_uebersicht in Tobis
 * Supabase-Projekt, tools/apps-uebersicht.sql), und zeigt je App, wer sie wann
 * benutzt hat. Das Passwort ist dasselbe wie für die Übersicht der
 * Workout-App.
 *
 * Offline zuerst: Der letzte Stand liegt im Speicher dieses Geräts und steht
 * sofort da – ohne Netz mit „Ohne Netz – Stand von …“. Sobald Netz da ist
 * (Ereignis `online`, Zurückkommen in die App, „Neu laden“), holt die Seite
 * von selbst nach. Es gibt nichts zu senden, also auch nichts vorzumerken.
 *
 * Dazu, mit demselben Passwort, das Tagebuch, das jemand in Body Check mit
 * Tobi teilt (bodycheck_lesen, Meine Apps a3). Es liegt mit im Stand dieses
 * Geräts; wird das Teilen beendet, ist es beim nächsten Laden auch hier weg.
 * Ebenso Uwes Werte aus Mahlzeit (mahlzeit_lesen, Meine Apps a4). Die
 * Uhrzeiten in Frag mal (a10) kommen mit apps_uebersicht.
 */
import { auswerten, zusammenfassung, dauer, datumKurz, tagAus, uhrAus, letzteTage, TAGE } from './modell.js';

export const FASSUNG = 'a20';

const SERVER = {
  url: 'https://vjyohppohmvhhxgwouti.supabase.co',
  // Öffentlich: Damit kommt man nur an Funktionen, und diese will ein Passwort.
  key: 'sb_publishable_wTUNShIKMFjCOmZzQuuN-A_vFHPkKUI',
};
const STAND = 'apps.stand.v1';
const PASS = 'apps.pass.v1';
const FRISCH_GENUG = 2 * 60 * 1000;

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const lesen = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const schreiben = (k, v) => {
  try {
    if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch { return false; /* gesperrter oder voller Speicher: dann eben ohne Gedächtnis */ }
};

/** Der Stand, den die Seite zeigt – aus dem Speicher oder frisch geholt. */
let aktuell = lesen(STAND);
let laeuft = null;
let hinweis = '';

/* ------------------------------------------------------------------ *
 * Holen
 * ------------------------------------------------------------------ */

class FalschesPasswort extends Error {}

async function abrufen(funktion, pass, gueltig) {
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), 15000);
  try {
    const res = await fetch(`${SERVER.url}/rest/v1/rpc/${funktion}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SERVER.key },
      body: JSON.stringify({ pass }),
      signal: abbruch.signal,
      cache: 'no-store',
    });
    const text = await res.text();
    let daten = null;
    try { daten = JSON.parse(text); } catch { /* bleibt null */ }
    if (!res.ok) {
      if (daten && daten.message === 'nope') throw new FalschesPasswort('Falsches Passwort.');
      throw new Error(`Der Server antwortet nicht wie erwartet (${res.status}).`);
    }
    if (!gueltig(daten)) throw new Error('Die Antwort ist unvollständig.');
    return daten;
  } finally {
    clearTimeout(uhr);
  }
}

/** Holt neu; `pass` nur beim Anmelden, sonst das gemerkte. */
function holen(pass) {
  const wort = pass || lesen(PASS);
  if (!wort) { zeichnen(); return Promise.resolve(); }
  if (laeuft) return laeuft;
  hinweis = 'Lädt …';
  zeichnen();
  // Das Tagebuch für sich: Geht es nicht (Funktion fehlt, Server hakt), bleibt
  // der Rest der Übersicht frisch und das Tagebuch auf seinem letzten Stand.
  // Ebenso Uwes Werte.
  const fuer = (funktion) => abrufen(funktion, wort, Array.isArray).then((liste) => ({ liste }), (fehler) => ({ fehler }));
  laeuft = Promise.all([abrufen('apps_uebersicht', wort, (d) => !!(d && typeof d === 'object' && d.heute)), fuer('bodycheck_lesen'), fuer('mahlzeit_lesen')])
    .then(([daten, bc, mz]) => {
      const jetzt = Date.now();
      const vorher = aktuell || {};
      aktuell = {
        daten,
        geholt: jetzt,
        ...(bc.liste
          ? { bodycheck: bc.liste, bodycheckGeholt: jetzt }
          : { bodycheck: vorher.bodycheck || [], bodycheckGeholt: vorher.bodycheckGeholt || null, bodycheckFehler: true }),
        ...(mz.liste
          ? { mahlzeit: mz.liste, mahlzeitGeholt: jetzt }
          : { mahlzeit: vorher.mahlzeit || [], mahlzeitGeholt: vorher.mahlzeitGeholt || null, mahlzeitFehler: true }),
      };
      schreiben(PASS, wort);
      schreiben(STAND, aktuell);
      hinweis = '';
    })
    .catch((e) => {
      if (e instanceof FalschesPasswort) {
        schreiben(PASS, null);
        hinweis = e.message;
      } else if (!navigator.onLine || e.name === 'AbortError' || e instanceof TypeError) {
        hinweis = 'ohne-netz';
      } else {
        hinweis = e.message || 'Hat nicht geklappt.';
      }
    })
    .finally(() => {
      laeuft = null;
      zeichnen();
    });
  return laeuft;
}

/* ------------------------------------------------------------------ *
 * Zeichnen
 * ------------------------------------------------------------------ */

function wannGeholt(geholt) {
  const tag = tagAus(new Date(geholt).toISOString());
  const heute = tagAus(new Date().toISOString());
  const uhr = uhrAus(new Date(geholt).toISOString());
  return tag === heute ? `heute ${uhr}` : `${datumKurz(tag)} ${uhr}`;
}

function streifen(app) {
  const kaestchen = app.streifen.map((t) => {
    const titel = `${datumKurz(t.tag)}${t.an ? `: benutzt${t.sekunden ? `, ${dauer(t.sekunden)}` : ''}` : ''}`;
    return `<i class="${t.an ? 'an' : ''}" title="${esc(titel)}"></i>`;
  }).join('');
  return `<div class="streifen" role="img" aria-label="${esc(`An ${app.aktiv} der letzten ${TAGE} Tage benutzt`)}">${kaestchen}</div>
    <div class="streifen-fuss"><span>vor 2 Wochen</span><span>heute</span></div>`;
}

function personZeile(p, nurZuletzt) {
  const teile = [p.wann];
  if (p.tage && !nurZuletzt) teile.push(`an ${p.tage} von ${TAGE} Tagen`);
  if (p.sekunden) teile.push(dauer(p.sekunden));
  teile.push(...p.notiz);
  const link = p.link ? ` · <a class="ansehen" href="${esc(p.link.href)}">${esc(p.link.text)}</a>` : '';
  return `<li><b>${esc(p.name)}</b> <span>${esc(teile.join(' · '))}${link}</span></li>`;
}

function tagebuchHtml(app, heute) {
  if (!app.tagebuecher || !app.tagebuecher.length) return '';
  const ab = letzteTage(heute)[0];
  const tagHtml = (t) => `<section class="tag">
      <h3>${esc(t.kopf)}</h3>
      ${t.werte.length ? `<p class="tageswerte">${esc(t.werte.join(' · '))}</p>` : ''}
      ${t.notiz ? `<p class="tagesnotiz">${esc(`„${t.notiz}“`)}</p>` : ''}
      ${t.eintraege.length ? `<ul class="eintraege">${t.eintraege.map((e) => `<li><span class="zeit">${esc(e.zeit)}</span><span><b>${esc(e.art)}</b>${e.text ? ` ${esc(e.text)}` : ''}</span></li>`).join('')}</ul>` : ''}
    </section>`;
  return app.tagebuecher.map((tb) => {
    const titel = `Tagebuch von ${tb.name}${app.tagebuecher.length > 1 && tb.geraet ? ` (${tb.geraet})` : ''}`;
    const neu = tb.tage.filter((t) => t.tag >= ab && t.tag <= heute);
    const alt = tb.tage.filter((t) => t.tag < ab);
    const spaeter = tb.tage.filter((t) => t.tag > heute);
    const mittel = tb.mittel.length ? `<p class="zeile">Regelmäßig: ${esc(tb.mittel.join(' · '))}</p>` : '';
    const leer = !tb.tage.length ? '<p class="leise">Noch nichts eingetragen.</p>' : '';
    const juengst = !neu.length && tb.tage.length ? `<p class="leise">In den letzten ${TAGE} Tagen nichts eingetragen.</p>` : '';
    return `<details class="tagebuch" data-key="${esc(`tb:${tb.geraet}`)}">
        <summary>${esc(titel)}</summary>
        ${mittel}${leer}${juengst}
        ${[...spaeter, ...neu].map(tagHtml).join('')}
        ${alt.length ? `<details class="aeltere" data-key="${esc(`alt:${tb.geraet}`)}"><summary>${esc(`Ältere Tage (${alt.length})`)}</summary>${alt.map(tagHtml).join('')}</details>` : ''}
      </details>`;
  }).join('');
}

function werteHtml(app, heute) {
  if (!app.werteBuecher || !app.werteBuecher.length) return '';
  const ab = letzteTage(heute)[0];
  const tagHtml = (t) => `<section class="tag">
      <h3>${esc(t.kopf)}</h3>
      ${t.essen.length || t.zahlen ? `<p class="tageswerte">${esc([t.essen.length ? `${Math.round(t.kcal).toLocaleString('de-DE')} kcal gegessen` : '', t.zahlen].filter(Boolean).join(' · '))}</p>` : ''}
      ${t.werte.length ? `<ul class="werte-liste">${t.werte.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
      ${t.essen.length ? `<ul class="eintraege essen">${t.essen.map((e) => `<li><span class="zeit">${esc(e.zeit)}</span><span>${esc(e.text)}</span></li>`).join('')}</ul>` : ''}
    </section>`;
  return app.werteBuecher.map((wb) => {
    const neu = wb.tage.filter((t) => t.tag >= ab);
    const alt = wb.tage.filter((t) => t.tag < ab);
    return `<details class="tagebuch" data-key="${esc(`mz:${wb.wer}`)}">
        <summary>${esc(`Werte von ${wb.wer}`)}</summary>
        ${wb.ueberblick.map((z) => `<p class="zeile">${esc(z)}</p>`).join('')}
        ${wb.essenGeteilt ? '' : `<p class="leise klein">${esc(`Sein Essen ist noch nicht geteilt: Mahlzeit fragt ${wb.wer} einmal, ob du es sehen darfst. Erst nach „Ja, darf er“ steht es hier.`)}</p>`}
        ${!neu.length ? `<p class="leise">In den letzten ${TAGE} Tagen nichts.</p>` : ''}
        ${neu.map(tagHtml).join('')}
        ${alt.length ? `<details class="aeltere" data-key="${esc(`mzalt:${wb.wer}`)}"><summary>${esc(`Ältere Tage (${alt.length})`)}</summary>${alt.map(tagHtml).join('')}</details>` : ''}
      </details>`;
  }).join('');
}

/* Frag mal (a10), Saga (a11), Sachen (a15, a16 mit dem, was passiert) und Tutto (a17): je Person die Uhrzeiten – oben der Streifen
 * 0–24 Uhr (je Stunde: an wie vielen der letzten 14 Tage), darunter die
 * Besuche je Tag; bei Saga, wie lange und wie weit gespielt wurde. */
function uhrzeitenHtml(app, heute) {
  if (!app.uhrBuecher || !app.uhrBuecher.length) return '';
  const ab = letzteTage(heute)[0];
  const saga = app.id === 'saga';
  const tutto = app.id === 'tutto';
  const k = saga ? 'sz' : app.id === 'sachen' ? 'xz' : tutto ? 'tz' : 'fz';
  const tagHtml = (t) => `<section class="tag">
      <h3>${esc(t.kopf)}</h3>
      <p class="tageswerte">${esc(t.summe)}</p>
      <ul class="eintraege besuche">${t.besuche.map((b) => `<li><span class="zeit">${esc(b.zeit)}</span><span>${esc(b.text)}${b.tun && b.tun.length ? `<ul class="tun">${b.tun.map((z) => `<li><span class="zeit">${esc(z.zeit)}</span><span>${esc(z.text)}</span></li>`).join('')}</ul>` : ''}</span></li>`).join('')}</ul>
    </section>`;
  const sachen = app.id === 'sachen';
  return app.uhrBuecher.map((ub) => {
    // a16: Sachen mit dem, was passiert (sachen_tun) – „Was Marielle macht“
    const mitTun = sachen && ub.tage.some((t) => t.besuche.some((b) => b.tun && b.tun.length));
    const max = Math.max(1, ...ub.stunden);
    const zellen = ub.stunden.map((n, h) => {
      const titel = `${h}–${h + 1} Uhr${n ? `: an ${n} ${n === 1 ? 'Tag' : 'Tagen'}` : ''}`;
      return `<i class="${n ? 'an' : ''}" style="--anteil:${(n / max).toFixed(2)}" title="${esc(titel)}"></i>`;
    }).join('');
    const neu = ub.tage.filter((t) => t.tag >= ab);
    const alt = ub.tage.filter((t) => t.tag < ab);
    return `<details class="tagebuch uhrzeiten" data-key="${esc(`${k}:${ub.wer}`)}">
        <summary>${esc(mitTun ? `Was ${ub.wer} macht` : `${saga || tutto ? 'Spielzeiten' : 'Uhrzeiten'} von ${ub.wer}`)}</summary>
        ${ub.ueberblick.map((z) => `<p class="zeile">${esc(z)}</p>`).join('')}
        ${sachen && !mitTun ? `<p class="leise klein">${esc(`Was ${ub.wer} in der App öffnet und ändert, steht hier, sobald ${ub.wer} dort „Okay“ gesagt hat – die App fragt einmal (ab Fassung v29).`)}</p>` : ''}
        <div class="stunden" role="img" aria-label="${esc(`Zu welchen Uhrzeiten ${ub.wer} ${app.name} in den letzten ${TAGE} Tagen ${saga ? 'gespielt' : 'benutzt'} hat`)}">${zellen}</div>
        <div class="stunden-fuss"><span>0 Uhr</span><span>6</span><span>12</span><span>18</span></div>
        ${!neu.length ? `<p class="leise">In den letzten ${TAGE} Tagen nicht.</p>` : ''}
        ${neu.map(tagHtml).join('')}
        ${alt.length ? `<details class="aeltere" data-key="${esc(`${k}alt:${ub.wer}`)}"><summary>${esc(`Ältere Tage (${alt.length})`)}</summary>${alt.map(tagHtml).join('')}</details>` : ''}
      </details>`;
  }).join('');
}

function karte(app, heute) {
  const symbol = app.pfad ? `<img class="symbol-bild" alt="" src="${esc(`${app.pfad}icon-192.png`)}">` : '';
  const kopf = `<header>
      <span class="symbol" style="--farbe:${esc(app.farbe)}" aria-hidden="true"><b>${esc(app.name[0])}</b>${symbol}</span>
      <h2>${esc(app.name)}</h2>
      <span class="pille">${esc(app.wann)}</span>
    </header>`;
  if (app.misstNichts) {
    const fehlt = app.id === 'bodycheck' && aktuell && aktuell.bodycheckFehler
      ? '<p class="blind">Ob etwas geteilt ist, ließ sich gerade nicht nachsehen.</p>' : '';
    return `<article class="app stufe-nichts" data-app="${esc(app.id)}">${kopf}<p class="leise">${esc(app.misstNichts)}</p>${fehlt}</article>`;
  }
  const leute = app.leute.length ? `<ul class="leute">${app.leute.map((p) => personZeile(p, app.nurZuletzt)).join('')}</ul>` : '';
  const namen = [...new Set(app.weitere.map((p) => p.name))];
  const kurz = namen.length > 3 ? `${namen.slice(0, 3).join(', ')} und ${namen.length - 3} mehr` : namen.join(', ');
  const weitere = app.weitere.length
    ? `<details class="weitere" data-key="${esc(`w:${app.id}`)}"><summary>${esc(`${app.leute.length ? 'Weitere' : 'Früher'}: ${kurz}`)}</summary>
        <ul class="leute">${app.weitere.map((p) => `<li><b>${esc(p.name)}</b> <span>${esc(p.zuletzt ? `zuletzt am ${datumKurz(p.zuletzt)}` : 'noch nie')}${p.notiz.length ? esc(` · ${p.notiz.join(' · ')}`) : ''}</span></li>`).join('')}</ul>
      </details>`
    : '';
  const leer = !app.leute.length && !app.weitere.length ? `<p class="leise">${esc(app.leer || 'Noch nichts gemeldet.')}</p>` : '';
  const zeilen = app.zeilen.map((z) => `<p class="zeile">${esc(z)}</p>`).join('');
  const tagebuch = tagebuchHtml(app, heute) + werteHtml(app, heute) + uhrzeitenHtml(app, heute);
  const tbFehler = app.id === 'bodycheck' && aktuell && aktuell.bodycheckFehler
    ? `<p class="blind">${esc(`Das Tagebuch ließ sich gerade nicht holen${aktuell.bodycheckGeholt ? ` – hier steht der Stand von ${wannGeholt(aktuell.bodycheckGeholt)}` : ''}.`)}</p>`
    : '';
  const mzFehler = app.id === 'mahlzeit' && aktuell && aktuell.mahlzeitFehler
    ? `<p class="blind">${esc(`Die Werte ließen sich gerade nicht holen${aktuell.mahlzeitGeholt ? ` – hier steht der Stand von ${wannGeholt(aktuell.mahlzeitGeholt)}` : ''}.`)}</p>`
    : '';
  const blind = app.blind ? `<p class="blind">${esc(app.blind)}</p>` : '';
  const oeffnen = app.pfad ? ` · <a href="${esc(app.pfad)}">Öffnen</a>` : '';
  return `<article class="app stufe-${esc(app.stufe)}" data-app="${esc(app.id)}">
      ${kopf}
      ${app.nurZuletzt ? '' : streifen(app)}
      ${leute}${leer}${weitere}${zeilen}${tagebuch}${tbFehler}${mzFehler}${blind}
      <p class="quelle">Gemessen über ${esc(app.quelle)}${oeffnen}</p>
    </article>`;
}

function anmeldung() {
  const fehler = hinweis && hinweis !== 'Lädt …' && hinweis !== 'ohne-netz' ? hinweis : '';
  const offline = hinweis === 'ohne-netz' ? 'Zum ersten Öffnen braucht die Übersicht Netz.' : '';
  return `<form id="anmelden" class="karte" novalidate>
      <label class="feld"><span>Passwort</span>
        <input type="password" id="pass" name="pass" autocomplete="current-password" required>
        <span class="leise klein">Dasselbe wie für die Übersicht in der Workout-App. Es bleibt auf diesem Gerät.
          Vergessen? Sag Claude Bescheid – es setzt ein neues.</span>
      </label>
      <button type="submit" class="knopf" ${hinweis === 'Lädt …' ? 'disabled' : ''}>${hinweis === 'Lädt …' ? 'Lädt …' : 'Öffnen'}</button>
      <p class="fehler" id="fehler" role="alert">${esc(fehler || offline)}</p>
    </form>`;
}

function zeichnen() {
  const stand = aktuell;
  const angemeldet = !!lesen(PASS);
  const haupt = $('#inhalt');
  if (!stand || !stand.daten || (!angemeldet && hinweis !== 'Lädt …' && !laeuft)) {
    haupt.innerHTML = anmeldung();
    const form = $('#anmelden');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const wort = $('#pass').value.trim();
      if (wort) holen(wort);
    });
    return;
  }
  const heute = tagAus(new Date().toISOString());
  const apps = auswerten(stand.daten, heute, { bodycheck: stand.bodycheck || [], mahlzeit: stand.mahlzeit || [] });
  const { satz, still } = zusammenfassung(apps, heute);
  let standText = `Stand: ${wannGeholt(stand.geholt)}`;
  let standArt = '';
  if (hinweis === 'Lädt …') standText += ' · lädt …';
  else if (hinweis === 'ohne-netz') { standText = `Ohne Netz – Stand von ${wannGeholt(stand.geholt)}. Lädt von selbst, sobald Netz da ist.`; standArt = 'warn'; }
  else if (hinweis) { standText += ` · ${hinweis}`; standArt = 'warn'; }
  // Was aufgeklappt war (das Tagebuch, „Weitere“), bleibt es nach dem Nachladen.
  const offen = new Set([...haupt.querySelectorAll('details[open][data-key]')].map((d) => d.dataset.key));
  haupt.innerHTML = `
    <section class="kopf-karte">
      <p class="satz">${esc(satz)}</p>
      <p class="leise">${esc(still)}</p>
      <p id="stand" class="stand ${standArt}" aria-live="polite">${esc(standText)}</p>
      <div class="knoepfe">
        <button type="button" class="knopf klein" id="neu">Neu laden</button>
        <button type="button" class="knopf klein leise-knopf" id="abmelden">Abmelden</button>
      </div>
    </section>
    <section id="apps">${apps.map((a) => karte(a, heute)).join('')}</section>
    <p class="leise klein fuss">Je App: wer sie an welchem der letzten ${TAGE} Tage benutzt hat. Grün bis 2 Tage, gelb bis 7, rot länger. „Tobi“ kommt vom Bildschirmzeit-Widget. Werte und Einträge stehen hier nur, wo jemand zugestimmt hat: Uwes Werte aus Mahlzeit, das in Body Check geteilte Tagebuch. Dass du die Uhrzeiten in Frag mal siehst, sagt die App Amy; dass du siehst, wann und wie weit in Saga gespielt wird, steht im Spiel unter „Auf allen Geräten spielen“. Tutto fragt jeden einmal, ob du sehen darfst, wie er spielt – mit Namen steht hier nur, wer „Okay“ gesagt hat; von allen anderen kommen nur Zahlen ohne Namen.</p>`;
  haupt.querySelectorAll('details[data-key]').forEach((d) => { if (offen.has(d.dataset.key)) d.open = true; });
  $('#neu').addEventListener('click', () => holen());
  $('#abmelden').addEventListener('click', () => {
    schreiben(PASS, null);
    schreiben(STAND, null);
    aktuell = null;
    hinweis = '';
    zeichnen();
  });
  // Fehlt das Symbol einer App (nie gesehen, ohne Netz), bleibt der Buchstabe.
  document.querySelectorAll('.symbol-bild').forEach((img) => {
    const weg = () => img.remove();
    if (img.complete && !img.naturalWidth) weg(); else img.addEventListener('error', weg, { once: true });
  });
}

/* ------------------------------------------------------------------ *
 * Start
 * ------------------------------------------------------------------ */

function veraltet() {
  const stand = aktuell;
  return !stand || !stand.geholt || Date.now() - stand.geholt > FRISCH_GENUG;
}

zeichnen();
holen();
window.addEventListener('online', () => holen());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && veraltet()) holen();
});

/*
 * Neue Fassung (a12). Tobi, 18.12.2026, nach a11 (Saga): „Ich seh noch nichts
 * in der Master übersicht“. Die installierte App blieb im Speicher; holte er
 * sie nur nach vorn, lud nichts neu, und der Browser sah nicht nach einer
 * neuen Fassung. Und selbst wenn: Die Module kamen beim ersten Öffnen noch
 * aus dem alten Vorrat, die neue Fassung erst beim übernächsten Öffnen.
 * Jetzt wie in Mahlzeit (v23, Repo Workout): beim Zurückkommen und wenn das
 * Netz wiederkommt selbst nachsehen, höchstens alle zehn Minuten; übernimmt
 * ein neuer Worker (skipWaiting, clients.claim), lädt die Seite einmal neu –
 * nur nicht, während jemand das Passwort tippt.
 */
if ('serviceWorker' in navigator) {
  const warGesteuert = !!navigator.serviceWorker.controller;
  let neuLaden = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!warGesteuert || neuLaden) return;
    const pass = document.getElementById('pass');
    if (pass && pass.value) return;
    neuLaden = true;
    location.reload();
  });
  navigator.serviceWorker.register('./sw.js').catch(() => { /* ohne Worker eben ohne Vorrat */ });
  let zuletztNachgesehen = -Infinity;
  const nachNeuemSehen = () => {
    if (performance.now() - zuletztNachgesehen < 10 * 60 * 1000) return;
    zuletztNachgesehen = performance.now();
    Promise.resolve().then(() => navigator.serviceWorker.getRegistration()).then((r) => r && r.update()).catch(() => {});
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') nachNeuemSehen(); });
  window.addEventListener('online', nachNeuemSehen);
}

/*
 * Bis hierher gekommen: Diese Fassung läuft. Damit weiß index.html beim
 * nächsten Start, dass Seite und Code zusammenpassen, und dass die App selbst
 * entscheidet, wann sie für eine neue Fassung neu lädt.
 */
if (window.SEITE) window.SEITE.laeuft = true;
try { localStorage.setItem('apps.fassung', FASSUNG); } catch { /* dann sieht sie eben jedes Mal nach */ }
