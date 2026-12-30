/*
 * Fragebogen (frage/, f1): ein Link, ein paar Fragen zum Antippen.
 *
 * Tobi, 30.12.2026: „Lass ihr mal nen link schicken bei dem sie fragen
 * beantworten kann die du einsehen kannst“.
 *
 * Erst ohne Browser: Jede Datei des Ordners steht im Vorrat (frage/sw.js),
 * FASSUNG passt zu VERSION, das SQL lässt von außen nur laden und antworten zu,
 * und im Repo steht kein Code. Dann im Browser, Supabase gespielt, mit eigenem
 * Server, der wirklich ausgeht:
 *
 *   1. Ohne Code im Link: ein Satz, keine Anfrage.
 *   2. Mit Code: Titel, Fragen, was vom Server kommt als Text; „wenn“-Fragen
 *      erst nach der passenden Antwort; offene Fragen werden markiert;
 *      abgeschickt wird nur, was sichtbar und beantwortet ist; danach das Danke,
 *      auch nach neu Laden; „Antworten ändern“ schickt eine zweite Sendung.
 *   3. Ohne Netz abgeschickt: „Wartet auf Netz“ mit „Nicht senden“; mit
 *      `online` geht es von selbst hinaus – einmal, mit derselben Nummer.
 *   4. Server sagt „voll“, kennt den Code nicht oder hat einen Fehler.
 *   5. Zum ersten Öffnen ohne Netz: ein Satz; mit `online` von selbst weiter.
 *   6. Wieder geöffnet ohne Netz (Server aus): Seite, Fragen und Entwurf da.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { ROOT } from './umgebung.mjs';
import { starte } from './server.mjs';
import { pruefer } from './hilfe.mjs';

const { check, ende } = pruefer();
const ORDNER = path.join(ROOT, 'frage');

// --- Ohne Browser: Dateien und Worker
const sw = readFileSync(path.join(ORDNER, 'sw.js'), 'utf8');
const huelle = [...sw.match(/const HUELLE = \[(.*?)\];/s)[1].matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]);
const version = sw.match(/const VERSION = '([^']+)'/)[1];
const dateien = readdirSync(ORDNER).filter((f) => f !== 'sw.js');
const fehlt = dateien.filter((f) => !huelle.includes(f));
check(!fehlt.length, `jede Datei aus frage/ steht in HUELLE${fehlt.length ? ` – es fehlen: ${fehlt.join(', ')}` : ''}`);
const tot = huelle.filter((f) => f && !existsSync(path.join(ORDNER, f)));
check(!tot.length, `jeden Eintrag in HUELLE gibt es als Datei${tot.length ? ` – nicht da: ${tot.join(', ')}` : ''}`);
const quelle = readFileSync(path.join(ORDNER, 'frage.js'), 'utf8');
const fassung = quelle.match(/export const FASSUNG = '([^']+)'/)?.[1];
check(fassung === version, `FASSUNG in frage/frage.js (${fassung}) = VERSION in frage/sw.js (${version})`);
check(/startsWith\('fragebogen-'\)/.test(sw.match(/addEventListener\('activate'[\s\S]*?\n\}\);/)[0]), 'der Worker räumt nur Vorräte weg, die mit „fragebogen-“ beginnen');
const html = readFileSync(path.join(ORDNER, 'index.html'), 'utf8');
check(/name="robots" content="noindex, nofollow"/.test(html) && /name="referrer" content="no-referrer"/.test(html), 'die Seite: nicht in Suchmaschinen, kein Referrer');
check(!/innerHTML|insertAdjacentHTML|document\.write/.test(quelle), 'frage.js setzt nirgends HTML zusammen');

// --- Ohne Browser: das SQL
const sql = readFileSync(path.join(ROOT, 'tools', 'fragebogen.sql'), 'utf8');
check(['fragebogen', 'fragebogen_antwort'].every((t) => new RegExp(`alter table ${t} enable row level security;\\s*revoke all on table ${t} from anon, authenticated;`).test(sql)), 'beide Tabellen: RLS an, kein Zugriff von außen');
const darf = [...sql.matchAll(/grant execute on function (\w+)\(/g)].map((m) => m[1]).sort();
check(darf.join(',') === 'fragebogen_antworten,fragebogen_laden', `von außen aufrufbar sind nur laden und antworten (${darf.join(', ')})`);
check(['fragebogen_hash(text)', 'fragebogen_laden(text)', 'fragebogen_antworten(text, uuid, jsonb)', 'fragebogen_anlegen(text, jsonb, integer)']
  .every((f) => sql.includes(`revoke all on function ${f} from public, anon, authenticated;`)), 'jede Funktion ist erst einmal für alle gesperrt');
check(!/[0-9a-f]{64}/i.test(sql) && !/'[A-HJ-NP-Z2-9]{12}'/.test(sql), 'im SQL kein Code und kein Hash');
const alles = [quelle, html, sw, readFileSync(path.join(ORDNER, 'frage.css'), 'utf8')].join('\n');
check(!/#[A-HJ-NP-Z2-9]{12}\b/.test(alles) && !/"fragen"\s*:/.test(alles), 'in frage/ steht kein Link-Code und kein Fragebogen');

// --- Im Browser
const PORT = 8152;
const BASIS = `http://127.0.0.1:${PORT}/frage/`;
const CODE = 'ABCDEFGH2345';
let server = await starte(PORT, 0);
const aus = () => new Promise((fertig) => { server.closeAllConnections(); server.close(() => fertig()); });

const BOGEN = {
  titel: 'Probe <b>fett</b>',
  inhalt: {
    von: 'Tobi',
    einleitung: 'Erste Zeile.\nZweite Zeile <img src=x onerror="window.__boese=1">.',
    hinweis: 'Deine Antworten sieht nur Tobi.',
    danke: 'Danke dir!\nIst angekommen.',
    fragen: [
      { id: 'arbeit', art: 'wahl', frage: 'Was machst du? <img src=x onerror="window.__boese=2">', hilfe: 'Einfach antippen.', wahl: [
        { w: 'angestellt', text: 'Angestellt' },
        { w: 'minijob', text: 'Minijob <script>window.__boese=3</script>' },
        { w: 'rente', text: 'In Rente' },
      ] },
      { id: 'minijob_rv', art: 'wahl', frage: 'Zahlst du im Minijob in die Rentenkasse?', wenn: { arbeit: ['minijob'] }, wahl: [
        { w: 'ja', text: 'Ja' },
        { w: 'nein', text: 'Nein' },
      ] },
      { id: 'alter', art: 'zahl', frage: 'Wie alt bist du?', min: 18, max: 99, einheit: 'Jahre' },
      { id: 'sonst', art: 'text', frage: 'Noch etwas?', freiwillig: true },
    ],
  },
};

const browser = await chromium.launch();
const fehler = [];
const aufrufe = [];
const eingang = new Map();
let modus = 'gut';
let antwortVerloren = false;
const zaehle = (f) => aufrufe.filter((a) => a.url.endsWith(`/rpc/${f}`)).length;
const sendungen = () => aufrufe.filter((a) => a.url.endsWith('/rpc/fragebogen_antworten')).map((a) => JSON.parse(a.body));

async function kontext() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE' });
  await ctx.route('https://vjyohppohmvhhxgwouti.supabase.co/**', async (route) => {
    const req = route.request();
    aufrufe.push({ url: req.url(), body: req.postData(), kopf: req.headers() });
    if (modus === 'weg') { await route.abort('internetdisconnected'); return; }
    if (modus === 'kaputt') { await route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"boom"}' }); return; }
    const daten = JSON.parse(req.postData() || '{}');
    const json = (wert, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(wert) });
    if (req.url().endsWith('/rpc/fragebogen_laden')) {
      await json(daten.p_code === CODE && modus !== 'gibtsnicht' ? BOGEN : null);
      return;
    }
    if (modus === 'abgelehnt') { await json({ code: '22023', message: 'antworten' }, 400); return; }
    if (modus === 'voll') { await json('voll'); return; }
    if (modus === 'gibtsnicht' || daten.p_code !== CODE) { await json('weg'); return; }
    if (!eingang.has(daten.p_nr)) eingang.set(daten.p_nr, daten.p_antworten);
    // Angekommen, aber die Antwort geht unterwegs verloren: Das Gerät weiß es nicht.
    if (antwortVerloren) { await route.abort('internetdisconnected'); return; }
    await json('ok');
  });
  return ctx;
}
const seite = async (ctx) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => fehler.push(e.message));
  return p;
};
const wahl = (p, id, text) => p.locator(`.frage[data-id="${id}"] .wahlknopf`, { hasText: text }).click();

// 1. Ohne Code
const ctx = await kontext();
const page = await seite(ctx);
await page.goto(BASIS, { waitUntil: 'networkidle' });
check((await page.locator('#hinweis').innerText()).includes('Der Link ist nicht vollständig'), 'ohne Code: ein Satz, dass der Link nicht vollständig ist');
check(aufrufe.length === 0, 'ohne Code geht keine Anfrage hinaus');

// 2. Mit Code – klein geschrieben und mit Strichen, wie man ihn abtippen würde
await page.goto(`${BASIS}#abcd-efgh-2345`);
await page.waitForSelector('form#bogen');
const erste = aufrufe[0];
check(erste.url.endsWith('/rpc/fragebogen_laden') && JSON.parse(erste.body).p_code === CODE && erste.kopf.apikey?.startsWith('sb_publishable_'), 'der Code aus dem Link geht groß und ohne Striche an fragebogen_laden');
check(await page.title() === 'Probe <b>fett</b>' && await page.locator('#titel').textContent() === 'Probe <b>fett</b>', 'der Titel steht als Text da');
check(await page.locator('p.einleitung').count() === 2 && (await page.locator('p.hinweis').textContent()) === 'Deine Antworten sieht nur Tobi.', 'Einleitung in Absätzen, darunter der Hinweis, wer die Antworten sieht');
check(await page.locator('#inhalt img, #inhalt script, #inhalt b').count() === 0 && await page.evaluate(() => window.__boese === undefined), 'was vom Server kommt, wird nie HTML');
check(await page.locator('.frage').count() === 4 && await page.locator('.frage[data-id="minijob_rv"]').isHidden(), 'vier Fragen, die „wenn“-Frage noch nicht zu sehen');
check((await page.locator('.frage[data-id="sonst"] h2').textContent()).endsWith('(freiwillig)'), 'eine freiwillige Frage sagt das');

await page.click('#senden');
check((await page.locator('#meldung').textContent()) === '2 Fragen sind noch offen.' && await page.locator('.frage.fehlt').count() === 2, 'nichts beantwortet: die zwei Pflichtfragen sind markiert');
check(zaehle('fragebogen_antworten') === 0, 'mit offenen Fragen geht nichts hinaus');

await wahl(page, 'arbeit', 'Minijob');
check(await page.locator('.frage[data-id="minijob_rv"]').isVisible() && await page.locator('.frage[data-id="arbeit"] .wahlknopf.gewaehlt').count() === 1, 'Minijob angetippt: die Folgefrage erscheint');
check(await page.locator('.frage[data-id="arbeit"].fehlt').count() === 0 && (await page.locator('#meldung').textContent()) === '', 'beantwortet: Markierung und Meldung sind weg');
await wahl(page, 'minijob_rv', 'Nein');
await wahl(page, 'arbeit', 'Angestellt');
check(await page.locator('.frage[data-id="minijob_rv"]').isHidden(), 'andere Antwort: die Folgefrage ist wieder weg');

await page.fill('#e-alter', '7x');
check(await page.inputValue('#e-alter') === '7', 'im Zahlenfeld bleiben nur Ziffern');
await page.click('#senden');
check((await page.locator('.frage[data-id="alter"] .meldung').textContent()) === 'Bitte eine Zahl ab 18 bis 99.' && zaehle('fragebogen_antworten') === 0, 'Zahl außerhalb: ein Satz an der Frage, nichts geht hinaus');
await page.fill('#e-alter', '58');
await page.fill('#e-sonst', '   ');
await page.click('#senden');
await page.waitForSelector('#danke');
const s1 = sendungen()[0];
check(s1.p_code === CODE && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s1.p_nr), 'abgeschickt: mit dem Code und einer gewürfelten Nummer');
check(JSON.stringify(s1.p_antworten) === JSON.stringify({ arbeit: 'angestellt', alter: 58 }), `nur was sichtbar und beantwortet ist – die versteckte Folgefrage und das leere Feld nicht (${JSON.stringify(s1.p_antworten)})`);
check((await page.locator('#danke').innerText()).startsWith('Danke dir!') && await page.locator('#danke p').count() === 2, 'danach steht das Danke da');

await page.reload();
await page.waitForSelector('#danke');
check(await page.locator('form#bogen').count() === 0 && zaehle('fragebogen_antworten') === 1, 'neu geladen: weiter das Danke, nichts geht noch einmal hinaus');
await page.click('#aendern');
await page.waitForSelector('form#bogen');
check(await page.locator('.frage[data-id="arbeit"] .wahlknopf.gewaehlt').textContent() === 'Angestellt' && await page.inputValue('#e-alter') === '58', '„Antworten ändern“: die alten Antworten stehen drin');
await wahl(page, 'arbeit', 'In Rente');
await page.fill('#e-sonst', 'Ruf mich an');
await page.click('#senden');
await page.waitForSelector('#danke');
const s2 = sendungen()[1];
check(s2.p_nr !== s1.p_nr && JSON.stringify(s2.p_antworten) === JSON.stringify({ arbeit: 'rente', alter: 58, sonst: 'Ruf mich an' }) && eingang.size === 2, 'geändert abgeschickt: eine zweite Sendung mit eigener Nummer');
await ctx.close();

// 3. Ohne Netz abgeschickt
const ctx2 = await kontext();
const p2 = await seite(ctx2);
await p2.goto(`${BASIS}#${CODE}`);
await p2.waitForSelector('form#bogen');
await wahl(p2, 'arbeit', 'Angestellt');
await p2.fill('#e-alter', '61');
await p2.reload();
await p2.waitForSelector('form#bogen');
check(await p2.locator('.frage[data-id="arbeit"] .wahlknopf.gewaehlt').textContent() === 'Angestellt' && await p2.inputValue('#e-alter') === '61', 'neu geladen mitten im Ausfüllen: der Entwurf ist noch da');
modus = 'weg';
let vorher = zaehle('fragebogen_antworten');
await p2.click('#senden');
await p2.waitForSelector('#wartet h2');
check((await p2.locator('#wartet').innerText()).includes('Wartet auf Netz') && await p2.locator('#nichtsenden').isVisible(), 'ohne Netz abgeschickt: sichtbar „Wartet auf Netz“, mit „Nicht senden“');
check(eingang.size === 2, 'ohne Netz kommt nichts an');
await p2.click('#nochmal');
await p2.waitForSelector('#wartet h2');
await p2.reload();
await p2.waitForSelector('#wartet h2');
check(await p2.locator('form#bogen').count() === 0, 'neu geladen: es wartet weiter');
// Jetzt kommt es an, aber die Antwort des Servers geht verloren – dann noch einmal mit Netz
modus = 'gut';
antwortVerloren = true;
await p2.click('#nochmal');
await p2.waitForFunction(() => document.querySelector('#wartet h2'));
check(eingang.size === 3 && await p2.locator('#wartet h2').count() === 1, 'angekommen, aber die Bestätigung fehlt: das Gerät wartet weiter');
antwortVerloren = false;
await p2.evaluate(() => window.dispatchEvent(new Event('online')));
await p2.waitForSelector('#danke');
const nummern = new Set(sendungen().slice(vorher).map((s) => s.p_nr));
check(nummern.size === 1 && eingang.size === 3 && zaehle('fragebogen_antworten') >= vorher + 4, `mit \`online\` geht es von selbst hinaus – jeder Versuch mit derselben Nummer, angekommen ist es einmal (${zaehle('fragebogen_antworten') - vorher} Versuche)`);
check(await p2.evaluate((c) => localStorage.getItem(`frage.${c}.wartet`) === null && !!localStorage.getItem(`frage.${c}.gesendet`), CODE), 'danach wartet nichts mehr');

// „Nicht senden“
await p2.click('#aendern');
await p2.waitForSelector('form#bogen');
modus = 'weg';
vorher = zaehle('fragebogen_antworten');
await p2.click('#senden');
await p2.waitForSelector('#wartet h2');
await p2.click('#nichtsenden');
await p2.waitForSelector('form#bogen');
check(await p2.inputValue('#e-alter') === '61', '„Nicht senden“: zurück im Formular, die Antworten stehen noch da');
modus = 'gut';
await p2.evaluate(() => window.dispatchEvent(new Event('online')));
await p2.waitForTimeout(400);
check(eingang.size === 3 && zaehle('fragebogen_antworten') === vorher + 1 && await p2.evaluate((c) => localStorage.getItem(`frage.${c}.wartet`) === null, CODE), '„Nicht senden“: vom Gerät, und mit Netz geht nichts mehr hinaus');

// 4. Der Server hat einen Fehler, lehnt ab oder ist voll
modus = 'kaputt';
await p2.click('#senden');
await p2.waitForSelector('#wartet h2');
check(await p2.locator('#nichtsenden').isVisible(), 'Server gerade kaputt (503): es wartet wie ohne Netz');
modus = 'abgelehnt';
await p2.click('#nochmal');
await p2.waitForSelector('form#bogen');
check((await p2.locator('#meldung').textContent()).startsWith('Das Abschicken hat nicht geklappt.') && await p2.inputValue('#e-alter') === '61', 'Server lehnt ab (400): ein Satz, die Antworten stehen noch da');
modus = 'voll';
await p2.click('#senden');
await p2.waitForFunction(() => document.querySelector('#meldung')?.textContent.includes('nimmt keine Antworten mehr an'));
check((await p2.locator('#meldung').textContent()) === 'Der Fragebogen nimmt keine Antworten mehr an. Sag bitte Tobi kurz Bescheid.', 'voll: ein Satz, an wen man sich wendet');
modus = 'gut';
await ctx2.close();

// Den Code kennt der Server nicht
const ctx3 = await kontext();
const p3 = await seite(ctx3);
await p3.goto(`${BASIS}#ZZZZZZZZZZZZ`);
await p3.waitForSelector('#hinweis');
check((await p3.locator('#hinweis h2').textContent()) === 'Diesen Fragebogen gibt es nicht', 'unbekannter Code: ein Satz');
// Geschlossen, während jemand ausfüllt
await p3.goto(`${BASIS}#${CODE}`);
await p3.waitForSelector('form#bogen');
await wahl(p3, 'arbeit', 'Angestellt');
await p3.fill('#e-alter', '40');
modus = 'gibtsnicht';
await p3.click('#senden');
await p3.waitForSelector('#hinweis');
check((await p3.locator('#hinweis').innerText()).includes('Diesen Fragebogen gibt es nicht mehr') && (await p3.locator('#hinweis').innerText()).includes('Sag bitte Tobi kurz Bescheid'), 'inzwischen geschlossen: ein Satz statt des Formulars');
modus = 'gut';
await ctx3.close();

// 5. Zum ersten Öffnen ohne Netz
const ctx4 = await kontext();
const p4 = await seite(ctx4);
modus = 'weg';
await p4.goto(`${BASIS}#${CODE}`);
await p4.waitForSelector('#hinweis');
check((await p4.locator('#hinweis').innerText()).includes('Zum ersten Öffnen braucht der Fragebogen Netz.'), 'zum ersten Öffnen ohne Netz: ein Satz, dass es Netz braucht');
modus = 'gut';
await p4.evaluate(() => window.dispatchEvent(new Event('online')));
await p4.waitForSelector('form#bogen');
check(await p4.locator('.frage').count() === 4, 'mit `online` lädt er von selbst');

// 6. Wieder geöffnet ohne Netz: Server aus, Supabase weg
await wahl(p4, 'arbeit', 'In Rente');
await p4.waitForFunction(() => !!navigator.serviceWorker.controller);
check(await p4.evaluate((v) => caches.has(`fragebogen-${v}`), version), `der eigene Worker steuert die Seite, der Vorrat fragebogen-${version} ist gefüllt`);
await aus();
modus = 'weg';
await p4.reload({ waitUntil: 'domcontentloaded' });
await p4.waitForSelector('form#bogen');
check(await p4.locator('#titel').textContent() === 'Probe <b>fett</b>' && await p4.locator('.frage[data-id="arbeit"] .wahlknopf.gewaehlt').textContent() === 'In Rente', 'ohne Netz wieder geöffnet: Seite, Fragen und Entwurf sind da');
await p4.fill('#e-alter', '66');
await p4.click('#senden');
await p4.waitForSelector('#wartet h2');
const vorNetz = eingang.size;
server = await starte(PORT, 0);
modus = 'gut';
await p4.evaluate(() => window.dispatchEvent(new Event('online')));
await p4.waitForSelector('#danke');
check(eingang.size === vorNetz + 1 && JSON.stringify([...eingang.values()].at(-1)) === JSON.stringify({ arbeit: 'rente', alter: 66 }), 'ohne Netz ausgefüllt und abgeschickt: mit Netz kommt es an');
await ctx4.close();

check(fehler.length === 0, `keine Fehler in der Seite${fehler.length ? `: ${fehler.join(' | ')}` : ''}`);
await browser.close();
await aus();
ende();
