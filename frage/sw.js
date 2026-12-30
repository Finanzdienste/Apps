/*
 * Service Worker des Fragebogens – die Seite geht auch ohne Netz wieder auf.
 *
 * Liegt in /Apps/frage/ und gilt nur für diesen Ordner; für alles andere unter
 * /Apps/ bleibt der Worker von „Meine Apps“ zuständig (../sw.js). Gebaut wie
 * der:
 *
 *   Alles aus diesem Ordner   erst Netz, ohne Netz der Vorrat.
 *
 * Erst Netz auch für Stil und Skript: Der Fragebogen ist kein Programm, das
 * man täglich öffnet, sondern ein Link, den jemand einmal antippt – dann soll
 * die neueste Fassung kommen, nicht eine von vor Wochen. Den Vorrat füllt nur
 * die Installation (nie ein Abruf), damit sich keine zwei Fassungen mischen.
 * Räumt eine andere App im selben Ursprung ihn weg (Frag mal und Body Check
 * tun das beim Update), füllt ihn der nächste Seitenaufruf mit Netz neu.
 *
 * VERSION bei jeder Änderung an einer Datei aus HUELLE hochzählen; dieselbe
 * Fassung steht als FASSUNG in frage.js (tests/test-frage.mjs vergleicht beide).
 * Die Fragen und was jemand schon angetippt hat, liegen im localStorage der
 * Seite, nicht hier.
 */

const VERSION = 'f1';
const VORRAT = `fragebogen-${VERSION}`;

const HUELLE = [
  './',
  './index.html',
  './frage.css',
  './frage.js',
];

/* Am Zwischenspeicher des Browsers vorbei: GitHub Pages gibt zehn Minuten Haltbarkeit. */
const frisch = (eingabe) => fetch(new Request(eingabe, { cache: 'reload' }));

function fuellen() {
  return caches.open(VORRAT)
    .then((cache) => Promise.all(HUELLE.map((url) => frisch(url).then((res) => {
      if (!res || !res.ok) throw new Error(`${url}: ${res ? res.status : 'keine Antwort'}`);
      return cache.put(url, res);
    }))))
    // Gescheitert: lieber kein Vorrat als ein halber.
    .catch((e) => caches.delete(VORRAT).then(() => { throw e; }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(fuellen().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Nur die eigenen alten Fassungen – im selben Ursprung liegen die Vorräte der anderen Apps.
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith('fragebogen-') && k !== VORRAT)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const ordner = new URL('./', self.location).pathname;
  if (url.origin !== self.location.origin || !url.pathname.startsWith(ordner)) return;

  const imVorrat = () => caches.open(VORRAT).then((c) => c.match(request, { ignoreSearch: true })
    .then((hit) => hit || (request.mode === 'navigate' ? c.match('./index.html') : undefined)));
  const gut = (res) => res && res.ok && !res.redirected && res.type === 'basic';

  event.respondWith(
    frisch(request)
      .then((res) => {
        if (!gut(res)) return imVorrat().then((hit) => hit || res);
        // Selbst heilen, falls eine andere App den Vorrat geräumt hat.
        if (request.mode === 'navigate') {
          event.waitUntil(caches.has(VORRAT).then((da) => (da ? null : fuellen())).catch(() => null));
        }
        return res;
      })
      .catch(() => imVorrat().then((hit) => hit || Response.error())),
  );
});
