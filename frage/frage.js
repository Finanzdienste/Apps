/*
 * Fragebogen: ein Link, ein paar Fragen zum Antippen – ohne Konto, ohne App.
 *
 * Tobi, 30.12.2026: „Lass ihr mal nen link schicken bei dem sie fragen
 * beantworten kann die du einsehen kannst“.
 *
 * Der Link endet auf #CODE. Mit dem Code holt die Seite Titel und Fragen
 * (fragebogen_laden) und schickt am Ende die Antworten (fragebogen_antworten)
 * – beides Funktionen in Tobis Supabase-Projekt (tools/fragebogen.sql). Von
 * außen liest niemand die Antworten; Claude liest sie über den Connector.
 * Welche Fragen es sind, steht nur in der Datenbank, nicht in diesem Repo.
 *
 * Auf dem Gerät, je Code:
 *   frage.<CODE>.bogen     der zuletzt geholte Bogen – ohne Netz geht er wieder auf
 *   frage.<CODE>.entwurf   was schon angetippt ist – beim Neuladen ist es noch da
 *   frage.<CODE>.wartet    abgeschickt, aber noch nicht angekommen: geht von
 *                          selbst hinaus (online, zurück in der Seite, nächster
 *                          Start) und kommt nie doppelt an (nr)
 *   frage.<CODE>.gesendet  angekommen – dann steht das Danke da
 *
 * Alles, was vom Server kommt, steht als Text da, nie als HTML.
 */

export const FASSUNG = 'f1';

const SERVER = {
  url: 'https://vjyohppohmvhhxgwouti.supabase.co',
  // Öffentlich: Damit kommt man nur an Funktionen, und die wollen den Code aus dem Link.
  key: 'sb_publishable_wTUNShIKMFjCOmZzQuuN-A_vFHPkKUI',
};

/** Der Code hinter dem # – zwölf Zeichen ohne I, O, 0 und 1; Striche und Kleinschreibung stören nicht. */
const CODE = (location.hash.slice(1).split(/[?&]/)[0].toUpperCase().match(/[A-HJ-NP-Z2-9]/g) || []).join('');

const $ = (sel) => document.querySelector(sel);

/** Ein Element – Text immer über textContent. */
function neu(tag, eig = {}, ...kinder) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(eig)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'text') e.textContent = v;
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kinder);
  return e;
}
const absaetze = (text, klasse) => String(text).split(/\n+/).map((t) => t.trim()).filter(Boolean)
  .map((t) => neu('p', { class: klasse, text: t }));
function knopf(id, klasse, text, tun) {
  const b = neu('button', { type: 'button', id, class: klasse, text });
  b.addEventListener('click', tun);
  return b;
}

/* ------------------------------------------------------------------ *
 * Merken – im Speicher des Geräts, und falls der gesperrt ist, bis die
 * Seite zugeht.
 * ------------------------------------------------------------------ */

const merk = new Map();
const schluessel = (was) => `frage.${CODE}.${was}`;
function lesen(was) {
  if (merk.has(was)) return merk.get(was);
  let wert = null;
  try { wert = JSON.parse(localStorage.getItem(schluessel(was))); } catch { /* gesperrt oder kaputt: dann leer */ }
  merk.set(was, wert);
  return wert;
}
function schreiben(was, wert) {
  merk.set(was, wert);
  try {
    if (wert === null) localStorage.removeItem(schluessel(was));
    else localStorage.setItem(schluessel(was), JSON.stringify(wert));
  } catch { /* voll oder gesperrt: bis zum Schließen steht es in merk */ }
}

/* ------------------------------------------------------------------ *
 * Holen und Schicken
 * ------------------------------------------------------------------ */

class OhneNetz extends Error {}
class ServerFehler extends Error {
  constructor(status, text) {
    super(text);
    this.status = status;
  }
}

async function rufen(funktion, daten) {
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), 15000);
  let res;
  let text;
  try {
    res = await fetch(`${SERVER.url}/rest/v1/rpc/${funktion}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SERVER.key },
      body: JSON.stringify(daten),
      signal: abbruch.signal,
      cache: 'no-store',
    });
    text = await res.text();
  } catch {
    throw new OhneNetz('Netz');
  } finally {
    clearTimeout(uhr);
  }
  let wert = null;
  try { wert = JSON.parse(text); } catch { /* bleibt null */ }
  if (!res.ok) throw new ServerFehler(res.status, (wert && wert.message) || `Fehler ${res.status}`);
  return wert;
}

/** Später noch einmal: kein Netz, oder der Server hat gerade selbst ein Problem. */
const spaeter = (e) => e instanceof OhneNetz || (e instanceof ServerFehler && (e.status >= 500 || e.status === 429));

/** Die Nummer einer Sendung: dieselbe Nummer zählt beim Server nur einmal. */
function nummer() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/* ------------------------------------------------------------------ *
 * Zustand
 * ------------------------------------------------------------------ */

let bogen = null;
let antworten = {};
let aendern = false;
let sendet = false;
const karten = new Map();

const fragen = () => (Array.isArray(bogen?.inhalt?.fragen) ? bogen.inhalt.fragen.filter((f) => f && typeof f.id === 'string') : []);
/** An wen man sich wendet, wenn etwas nicht geht. */
const absender = () => (typeof bogen?.inhalt?.von === 'string' && bogen.inhalt.von.trim()) || 'der Person, die dir den Link geschickt hat,';

/** Eine Frage mit „wenn“ steht nur da, wenn die andere Frage so beantwortet ist. */
function sichtbar(f, tiefe = 0) {
  if (!f.wenn || typeof f.wenn !== 'object') return true;
  if (tiefe > 10) return false;
  return Object.entries(f.wenn).every(([id, werte]) => {
    const andere = fragen().find((x) => x.id === id);
    return !!andere && andere !== f && antworten[id] !== undefined && sichtbar(andere, tiefe + 1)
      && [].concat(werte).map(String).includes(String(antworten[id]));
  });
}
function sichtbarkeit() {
  for (const f of fragen()) {
    const k = karten.get(f.id);
    if (k) k.hidden = !sichtbar(f);
  }
}

function imRahmen(f, n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return false;
  if (typeof f.min === 'number' && n < f.min) return false;
  if (typeof f.max === 'number' && n > f.max) return false;
  return true;
}

function melden(text) {
  const m = $('#meldung');
  if (m) m.textContent = text;
}

function setzen(id, wert) {
  if (wert === undefined || wert === '') delete antworten[id];
  else antworten[id] = wert;
  schreiben('entwurf', antworten);
  const k = karten.get(id);
  if (k) {
    k.classList.remove('fehlt');
    const m = k.querySelector('.meldung');
    if (m) m.textContent = '';
  }
  melden('');
  sichtbarkeit();
}

/* ------------------------------------------------------------------ *
 * Zeichnen
 * ------------------------------------------------------------------ */

function kopf() {
  const titel = (bogen && typeof bogen.titel === 'string' && bogen.titel) || 'Fragebogen';
  document.title = titel;
  $('#titel').textContent = titel;
}

function seite(...kinder) {
  $('#inhalt').replaceChildren(...kinder);
}

/** Nur ein Satz: Link kaputt, Bogen weg, kein Netz beim ersten Öffnen. */
function hinweisSeite(ueberschrift, text) {
  karten.clear();
  seite(neu('div', { class: 'kasten', id: 'hinweis' }, neu('h2', { text: ueberschrift }), neu('p', { text })));
}

function karte(f) {
  const ueberschrift = neu('h2', { id: `f-${f.id}`, text: String(f.frage ?? '') });
  if (f.freiwillig) ueberschrift.append(neu('span', { class: 'freiwillig', text: ' (freiwillig)' }));
  const k = neu('section', { class: 'frage', 'data-id': f.id }, ueberschrift);
  if (f.hilfe) k.append(neu('p', { class: 'hilfe', text: String(f.hilfe) }));

  if (f.art === 'wahl') {
    const gruppe = neu('div', { class: 'wahl', role: 'radiogroup', 'aria-labelledby': `f-${f.id}` });
    const malen = () => {
      for (const l of gruppe.children) l.classList.toggle('gewaehlt', l.firstElementChild.checked);
    };
    for (const w of Array.isArray(f.wahl) ? f.wahl : []) {
      const punkt = neu('input', { type: 'radio', name: `w-${f.id}`, value: String(w.w) });
      punkt.checked = antworten[f.id] === w.w;
      punkt.addEventListener('change', () => {
        setzen(f.id, w.w);
        malen();
      });
      gruppe.append(neu('label', { class: 'wahlknopf' }, punkt, neu('span', { text: String(w.text ?? w.w) })));
    }
    malen();
    k.append(gruppe);
  } else if (f.art === 'zahl') {
    const feld = neu('input', {
      type: 'text', inputmode: 'numeric', pattern: '[0-9]*', autocomplete: 'off', maxlength: '6',
      id: `e-${f.id}`, 'aria-labelledby': `f-${f.id}`,
    });
    feld.value = typeof antworten[f.id] === 'number' ? String(antworten[f.id]) : '';
    feld.addEventListener('input', () => {
      const roh = feld.value.replace(/[^0-9]/g, '');
      if (roh !== feld.value) feld.value = roh;
      setzen(f.id, roh === '' ? undefined : Number(roh));
    });
    k.append(neu('div', { class: 'zahl' }, feld, f.einheit ? neu('span', { text: String(f.einheit) }) : ''),
      neu('p', { class: 'meldung' }));
  } else {
    const feld = neu('textarea', { rows: '3', maxlength: '500', id: `e-${f.id}`, 'aria-labelledby': `f-${f.id}` });
    feld.value = typeof antworten[f.id] === 'string' ? antworten[f.id] : '';
    feld.addEventListener('input', () => setzen(f.id, feld.value.trim() ? feld.value : undefined));
    k.append(feld);
  }
  karten.set(f.id, k);
  return k;
}

function zeigeFormular() {
  kopf();
  karten.clear();
  const i = bogen.inhalt || {};
  const form = neu('form', { id: 'bogen', novalidate: true });
  for (const f of fragen()) form.append(karte(f));
  form.append(neu('p', { id: 'meldung', class: 'meldung', role: 'alert' }),
    neu('button', { type: 'submit', id: 'senden', class: 'haupt', text: 'Abschicken' }));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    abschicken();
  });
  seite(...(i.einleitung ? absaetze(i.einleitung, 'einleitung') : []),
    ...(i.hinweis ? absaetze(i.hinweis, 'hinweis') : []), form);
  sichtbarkeit();
}

function zeigeWartet() {
  kopf();
  karten.clear();
  if (sendet) {
    seite(neu('div', { class: 'kasten', id: 'wartet' }, neu('p', { text: 'Wird gesendet …' })));
    return;
  }
  seite(neu('div', { class: 'kasten', id: 'wartet' },
    neu('h2', { text: 'Wartet auf Netz' }),
    neu('p', { text: 'Deine Antworten sind auf diesem Gerät gespeichert und gehen von selbst raus, sobald du wieder Netz hast. Lass die Seite einfach offen oder öffne den Link später noch einmal.' }),
    knopf('nochmal', 'haupt', 'Jetzt noch einmal versuchen', () => senden()),
    knopf('nichtsenden', 'neben', 'Nicht senden', () => {
      schreiben('wartet', null);
      zeichnen();
    })));
}

function zeigeDanke() {
  kopf();
  karten.clear();
  const danke = (bogen && bogen.inhalt && bogen.inhalt.danke) || 'Danke! Deine Antworten sind angekommen.';
  const kasten = neu('div', { class: 'kasten', id: 'danke' }, ...absaetze(danke, ''));
  if (bogen) {
    kasten.append(knopf('aendern', 'neben', 'Antworten ändern', () => {
      aendern = true;
      zeichnen();
    }));
  }
  seite(kasten);
  window.scrollTo(0, 0);
}

/** Was gerade dran ist: warten, danken oder fragen. */
function zeichnen() {
  if (lesen('wartet')) zeigeWartet();
  else if (lesen('gesendet') && !aendern) zeigeDanke();
  else if (bogen) zeigeFormular();
}

/* ------------------------------------------------------------------ *
 * Abschicken
 * ------------------------------------------------------------------ */

function abschicken() {
  if (lesen('wartet')) {
    senden();
    return;
  }
  const fertig = {};
  const offen = [];
  for (const f of fragen()) {
    const k = karten.get(f.id);
    if (!k || k.hidden) continue;
    let wert = antworten[f.id];
    if (typeof wert === 'string') wert = wert.trim();
    const leer = wert === undefined || wert === '';
    let gut = !leer || !!f.freiwillig;
    if (!leer && f.art === 'wahl') gut = (Array.isArray(f.wahl) ? f.wahl : []).some((w) => w.w === wert);
    if (!leer && f.art === 'zahl') {
      gut = imRahmen(f, wert);
      const m = k.querySelector('.meldung');
      if (m) m.textContent = gut ? '' : `Bitte eine Zahl${typeof f.min === 'number' ? ` ab ${f.min}` : ''}${typeof f.max === 'number' ? ` bis ${f.max}` : ''}.`;
    }
    k.classList.toggle('fehlt', !gut);
    if (!gut) offen.push(k);
    else if (!leer) fertig[f.id] = wert;
  }
  if (offen.length) {
    melden(offen.length === 1 ? 'Eine Frage ist noch offen.' : `${offen.length} Fragen sind noch offen.`);
    const ruhig = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    offen[0].scrollIntoView({ behavior: ruhig ? 'auto' : 'smooth', block: 'center' });
    return;
  }
  schreiben('wartet', { nr: nummer(), antworten: fertig, seit: new Date().toISOString() });
  senden();
}

async function senden() {
  const paket = lesen('wartet');
  if (!paket || sendet) return;
  sendet = true;
  zeigeWartet();
  // Jetzt merken: Ist der Bogen gleich weg, steht auch nicht mehr da, von wem er kam.
  const wer = absender();
  let fehler = '';
  try {
    const ergebnis = await rufen('fragebogen_antworten', { p_code: CODE, p_nr: paket.nr, p_antworten: paket.antworten });
    schreiben('wartet', null);
    if (ergebnis === 'ok') {
      schreiben('gesendet', { nr: paket.nr, um: new Date().toISOString() });
      schreiben('entwurf', paket.antworten);
      antworten = paket.antworten;
      aendern = false;
    } else if (ergebnis === 'voll') {
      fehler = `Der Fragebogen nimmt keine Antworten mehr an. Sag bitte ${wer} kurz Bescheid.`;
    } else {
      // 'weg': zu diesem Code gibt es keinen offenen Bogen mehr
      bogen = null;
      schreiben('bogen', null);
    }
  } catch (e) {
    if (!spaeter(e)) {
      schreiben('wartet', null);
      fehler = 'Das Abschicken hat nicht geklappt. Versuch es bitte noch einmal.';
    }
  } finally {
    sendet = false;
  }
  if (!bogen && !lesen('wartet') && !lesen('gesendet')) {
    hinweisSeite('Diesen Fragebogen gibt es nicht mehr', `Er wurde geschlossen. Sag bitte ${wer} kurz Bescheid.`);
    return;
  }
  zeichnen();
  if (fehler) melden(fehler);
}

/* ------------------------------------------------------------------ *
 * Laden
 * ------------------------------------------------------------------ */

let holt = false;
async function holen() {
  if (holt) return;
  holt = true;
  try {
    const frisch = await rufen('fragebogen_laden', { p_code: CODE });
    if (!frisch) {
      bogen = null;
      schreiben('bogen', null);
      if (lesen('gesendet') || lesen('wartet')) zeichnen();
      else hinweisSeite('Diesen Fragebogen gibt es nicht', 'Vielleicht ist der Link nicht ganz angekommen, oder der Fragebogen wurde schon geschlossen. Öffne den Link am besten noch einmal direkt aus der Nachricht.');
      return;
    }
    const neuer = JSON.stringify(frisch) !== JSON.stringify(bogen);
    bogen = frisch;
    schreiben('bogen', frisch);
    if (neuer) zeichnen();
  } catch (e) {
    if (!bogen && !lesen('gesendet') && !lesen('wartet')) {
      if (e instanceof OhneNetz) hinweisSeite('Kein Netz', 'Zum ersten Öffnen braucht der Fragebogen Netz. Sobald du wieder Netz hast, geht es von selbst weiter.');
      else hinweisSeite('Gerade nicht erreichbar', 'Der Fragebogen lässt sich im Moment nicht laden. Er versucht es von selbst noch einmal.');
    }
  } finally {
    holt = false;
  }
}

/** Netz wieder da, zurück in der Seite, oder einfach etwas Zeit vergangen. */
function anstossen() {
  if (document.hidden) return;
  if (lesen('wartet')) senden();
  else if (!bogen && !lesen('gesendet')) holen();
}

function start() {
  if (CODE.length !== 12) {
    hinweisSeite('Der Link ist nicht vollständig', 'Öffne ihn bitte noch einmal direkt aus der Nachricht, in der du ihn bekommen hast.');
    return;
  }
  bogen = lesen('bogen');
  antworten = lesen('entwurf') || {};
  zeichnen();
  holen();
  if (lesen('wartet')) senden();
  window.addEventListener('online', anstossen);
  document.addEventListener('visibilitychange', anstossen);
  setInterval(anstossen, 20000);
}

// Ein anderer Code im selben Fenster: von vorn.
window.addEventListener('hashchange', () => location.reload());

start();

// Die Seite geht auch ohne Netz wieder auf (sw.js); ohne Worker läuft alles andere trotzdem.
if ('serviceWorker' in navigator) {
  try { navigator.serviceWorker.register('sw.js').catch(() => null); } catch { /* dann ohne */ }
}
