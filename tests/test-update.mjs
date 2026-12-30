/*
 * Meine Apps: Seite und Code kommen immer aus derselben Fassung (a19).
 * Was geprüft wird und warum, steht in update-probe.mjs; hier nur, was an
 * dieser App besonders ist. README „Seite und Code aus einer Fassung“.
 */
import { chromium } from 'playwright';
import { ROOT } from './umgebung.mjs';
import { starte } from './server.mjs';
import { pruefer } from './hilfe.mjs';
import { OHNE_DRAUSSEN, updateProbe } from './update-probe.mjs';

const { check, ende } = pruefer();
const browser = await chromium.launch(OHNE_DRAUSSEN);
await updateProbe({
  browser, check, starte, port: 8176, projekt: ROOT,
  teile: ['index.html', 'sw.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'js', 'css'],
  vorrat: 'meineapps-a',
  element: { id: 'inhalt', in: ['index.html', 'js/app.js'] },
  eintragen: (s) => s.evaluate(() => localStorage.setItem('probe.bleibt', 'ja')),
  nochDa: (s) => s.evaluate(() => localStorage.getItem('probe.bleibt') === 'ja'),
});
await browser.close();
ende();
