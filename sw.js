/*
 * Service Worker von „Meine Apps“ – die Übersicht geht auch ohne Netz auf.
 *
 * Liegt in /Apps/ (Repo Finanzdienste/Apps), sein Geltungsbereich ist genau
 * dieser Ordner.
 *
 *   Die Fassung (SHELL)   Seite wie Code nur aus dem Vorrat dieser Fassung;
 *                         vom Netz nur, wenn der Vorrat weg ist.
 *   Andere Seiten hier    erst Netz, ohne Netz die Übersicht.
 *
 * Seite und Code kommen damit immer aus derselben Fassung. Bis a18 kam die
 * Seite frisch vom Netz und nur der Code aus dem Vorrat: Beim ersten Öffnen
 * nach einem Update lief die neue Seite mit dem alten Code (README „Seite und
 * Code aus einer Fassung“; so ist es in Tutto am 30.12.2026 aufgefallen).
 *
 * Den Vorrat füllt nur die Installation, nie ein Abruf – und nur ganz: Fehlt
 * eine Datei oder passen Seite und Code nicht zu VERSION (die Auslieferung
 * läuft noch), bleibt der alte Worker, und der Browser versucht es wieder.
 * Dazu ein zweiter Vorrat für die Symbole der anderen Apps
 * (meineapps-bilder): die gehören zu keiner Fassung, er füllt sich beim
 * ersten Ansehen. Bis a5 hießen die Vorräte apps-…; die räumt der alte Worker
 * unter /Workout/apps/ beim Abmelden selbst weg.
 *
 * Andere Apps im selben Ursprung haben beim Update schon alle fremden Vorräte
 * weggeräumt. Deshalb heilt sich dieser selbst: Fehlt er bei einem
 * Seitenaufruf mit Netz, füllt der Worker ihn neu. Die Zahlen selbst liegen im
 * localStorage der Seite und sind davon nicht betroffen.
 *
 * VERSION bei jeder Änderung an einer Datei aus SHELL hochzählen; dieselbe
 * Fassung steht als FASSUNG in js/app.js und oben in index.html
 * (tests/test-apps.mjs vergleicht alle drei).
 */

const VERSION = 'a20';
const CACHE = `meineapps-${VERSION}`;
const BILDER = 'meineapps-bilder';

const SHELL = [
  './',
  './index.html',
  './css/apps.css',
  './js/app.js',
  './js/modell.js',
  './js/tagebuch.js',
  './js/bodycheck-woerter.js',
  './js/werte.js',
  './js/uhrzeiten.js',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './manifest.webmanifest',
];

const GEHOERT_DAZU = new Set(SHELL.map((url) => new URL(url, self.location).href));
/* Darin steht die Fassung als Text; daran erkennt fuellen(), dass alles aus derselben Auslieferung ist. */
const MIT_FASSUNG = ['./', './index.html', './js/app.js'];

/* Am Zwischenspeicher des Browsers vorbei: GitHub Pages gibt zehn Minuten Haltbarkeit. */
const frisch = (eingabe) => fetch(new Request(eingabe, { cache: 'reload' }));
const gut = (res) => res && res.ok && !res.redirected && res.type === 'basic';

/*
 * Erst alles holen und prüfen, dann ablegen: Ein Vorrat ist ganz da oder gar
 * nicht. Jede Datei wird gleich ganz gelesen – eine ungelesene Antwort hält
 * ihre Verbindung fest, und über HTTP/1.1 hat der Browser nur sechs je
 * Server; dann wartete das Einrichten auf sich selbst.
 */
async function fuellen() {
  const dateien = await Promise.all(SHELL.map(async (url) => {
    const res = await frisch(url);
    if (!gut(res)) throw new Error(`${url}: ${res ? res.status : 'keine Antwort'}`);
    return { url, art: res.headers.get('content-type') || '', inhalt: await res.arrayBuffer() };
  }));
  const text = (url) => new TextDecoder().decode(dateien.find((d) => d.url === url).inhalt);
  if (!MIT_FASSUNG.every((url) => text(url).includes(`'${VERSION}'`))) throw new Error('zwei Fassungen gemischt');
  const schonDa = await caches.has(CACHE);
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(dateien.map((d) => cache.put(d.url, new Response(d.inhalt, { headers: { 'content-type': d.art } }))));
  } catch (e) {
    if (!schonDa) await caches.delete(CACHE);
    throw e;
  }
}

/* Nie auf Verdacht öffnen: caches.open() legte einen weggeräumten Vorrat leer wieder an, und er sähe aus, als wäre er da. */
const imVorrat = (was) => caches.has(CACHE)
  .then((da) => (da ? caches.open(CACHE).then((c) => c.match(was, { ignoreSearch: true })) : undefined));

self.addEventListener('install', (event) => {
  event.waitUntil(fuellen().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Nur die eigenen alten Fassungen – im selben Ursprung liegen die
      // Vorräte von Workout, Mahlzeit, Schilddrüse und den anderen Apps.
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith('meineapps-') && k !== CACHE && k !== BILDER)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Der Fragebogen (/Apps/frage/) hat seinen eigenen Worker; ohne ihn geht es dort ans Netz.
  if (url.pathname.startsWith(new URL('./frage', self.location).pathname)) return;

  const seite = request.mode === 'navigate';
  const stueck = url.origin + url.pathname;

  // Bei einem Seitenaufruf ist gleich, was hinter ? steht; wer eine Datei mit ? holt, will sie frisch.
  if (GEHOERT_DAZU.has(stueck) && (seite || !url.search)) {
    event.respondWith(imVorrat(stueck).then((hit) => hit || frisch(request).then((res) => {
      // Fehlt die Seite, ist der Vorrat weg (eine andere App im selben Ursprung hat ihn geräumt, oder der Browser
      // brauchte Platz) oder leer wieder da (eine Anfrage war gerade unterwegs): neu füllen.
      if (seite && gut(res)) event.waitUntil(fuellen().catch(() => null));
      return res;
    })));
    return;
  }
  if (seite) {
    const uebersicht = () => imVorrat('./index.html');
    event.respondWith(frisch(request)
      .then((res) => (gut(res) ? res : uebersicht().then((hit) => hit || res)))
      .catch(() => uebersicht().then((hit) => hit || Response.error())));
    return;
  }

  // Symbole der anderen Apps: einmal gesehen, auch ohne Netz da.
  const eigenerOrdner = url.pathname.startsWith(new URL('./', self.location).pathname);
  if (!eigenerOrdner && request.destination === 'image') {
    event.respondWith(caches.open(BILDER).then((c) => c.match(request).then((hit) => {
      const neu = fetch(request).then((res) => {
        if (gut(res)) c.put(request, res.clone());
        return res;
      });
      if (hit) {
        event.waitUntil(neu.catch(() => null));
        return hit;
      }
      return neu;
    })));
    return;
  }

  event.respondWith(frisch(request));
});
