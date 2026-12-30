-- Meine Apps (Workout v274): Wird jede App genutzt? Eine Übersicht über alle.
--
-- Tobi, 25.11.2026: „Können wir mir nicht mal ne masterübersicht aus allen
-- meinen Apps bauen damit ich seh ob die genutzt werden?“
--
-- Die Seite (https://finanzdienste.github.io/Apps/, Repo Finanzdienste/Apps) holt alles
-- mit einem Aufruf: apps_uebersicht(passwort). Gelesen wird nur, was die Apps
-- ohnehin schon melden (README „Meine Apps“): Bildschirmzeit aus Tobis Widget,
-- Rückkanal von Workout und Schilddrüse, Lebenszeichen von Mahlzeit, „zuletzt
-- in der App“ und Haken aus Freizeit, die Kosten von „Frag mal“. Keine Werte,
-- keine Einträge, keine Kennungen – Geräte heißen „Gerät 1a2b“.
--
-- Drei Quellen kennen nur den letzten Tag, keinen Verlauf (nutzung,
-- sd_geraete, freizeit_person/freizeit_bock). Für sie merkt sich apps_tag ab
-- jetzt jeden Tag, an dem jemand die App benutzt hat – über einen Trigger, der
-- nie die Meldung der App selbst stören darf. Rückwirkend steht dort, was die
-- Tabellen noch hergeben.
--
-- Einspielen: Supabase → SQL Editor → am Stück ausführen. Wiederholbar: legt
-- nichts doppelt an und löscht keine Zeilen. Voraussetzung ist admin_liste(text)
-- aus der Einrichtung der Workout-App – dasselbe Passwort, es steht auch hier
-- nicht –, und die Tabellen der anderen Apps, darunter mahlzeit_name aus
-- mahlzeit/supabase/geraet.sql im Repo Workout, fragmal_nutzung aus
-- supabase/sql/nutzung.sql im Repo Amy, saga_spielstaende aus
-- supabase/saga_spielstaende.sql im Repo Saga und (seit a17) tutto_geraet,
-- tutto_nutzung, tutto_tun und tutto_tage aus supabase/tutto.sql im Repo Tutto.

create table if not exists apps_tag (
  app text not null,
  wer text not null,
  tag date not null,
  primary key (app, wer, tag)
);
comment on table apps_tag is 'Meine Apps (Workout-Repo, tools/apps-uebersicht.sql): an welchem Tag wer welche App benutzt hat – für Quellen ohne eigenen Verlauf (Workout-Rückkanal, Schilddrüse, Freizeit).';
alter table apps_tag enable row level security;
revoke all on table apps_tag from anon, authenticated;

-- Wer: nie die Kennung selbst. Mit der Kennung eines Geräts ließe sich dessen
-- Zeile löschen oder überschreiben; die Übersicht braucht nur etwas Stabiles.
--
-- Wem ein Mahlzeit-Gerät gehört (Uwe), steht seit Mahlzeit v19 (27.11.2026) nur
-- in der Datenbank: Tabelle mahlzeit_name, angelegt in
-- mahlzeit/supabase/geraet.sql im Repo Workout. Bis dahin stand die Kennung
-- von Uwes Handy hier fest im Code – in einem öffentlichen Repo, und mit ihr
-- ließ sich überschreiben, was bei Tobi ankommt. Hier steht deshalb keine
-- Kennung eines echten Handys (tests/test-apps.mjs prüft das). Weil die
-- Funktion nachschlägt, ist sie stable statt immutable.
create or replace function apps_wer(app text, kennung text, name text default null)
returns text
language sql stable set search_path = public, pg_temp as $$
  select case
    when app = 'workout' then coalesce(nullif(btrim(name), ''), 'Gerät ' || left(kennung, 4))
    when app = 'schilddruese' then 'Gerät ' || left(kennung, 4)
    when app = 'mahlzeit' then coalesce((select m.name from mahlzeit_name m where m.geraet = kennung), 'Gerät ' || left(kennung, 4))
    -- Saga (a11): kennung ist die SHA-256 des Spiel-Codes als Hex, nie der Code selbst
    when app = 'saga' then coalesce((select n.name from saga_name n where n.code_hash = decode(kennung, 'hex')), 'Spielstand ' || upper(left(kennung, 4)))
    -- Tutto (a17): der Name, den das Gerät selbst meldet (nur nach „Okay“ in der App); ohne Namen vier
    -- Zeichen aus einer Prüfsumme der Kennung, nie die Kennung
    when app = 'tutto' then coalesce(nullif(btrim(name), ''), 'Gerät ' || upper(left(md5(kennung), 4)))
    else left(md5(kennung), 12)
  end
$$;

create or replace function apps_tag_merken()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  heute date := (now() at time zone 'Europe/Berlin')::date;
  a text;
  w text;
  tage date[] := array[heute];
begin
  begin
    if tg_table_name = 'nutzung' then
      a := 'workout';
      w := apps_wer('workout', new.id, new.name);
      -- Der Tag des letzten Trainings ist auch ein Tag in der App.
      if new.zuletzt is not null then tage := tage || new.zuletzt; end if;
    elsif tg_table_name = 'sd_geraete' then
      a := 'schilddruese';
      w := apps_wer('schilddruese', new.id);
    elsif tg_table_name = 'freizeit_person' then
      a := 'freizeit';
      w := apps_wer('freizeit', new.raum || '/' || new.person);
      if tg_op = 'UPDATE' then
        -- Nur „zuletzt in der App“ zählt, nicht ein geänderter Name.
        if new.zuletzt_offen is not distinct from old.zuletzt_offen then return null; end if;
        tage := array[(new.zuletzt_offen at time zone 'Europe/Berlin')::date];
      end if;
    elsif tg_table_name = 'freizeit_bock' then
      a := 'freizeit';
      w := apps_wer('freizeit', new.raum || '/' || new.person);
    end if;
    if a is not null and w is not null then
      insert into apps_tag (app, wer, tag)
      select a, w, t from unnest(tage) t
      where t between date '2026-01-01' and heute + 1
      on conflict do nothing;
    end if;
  exception when others then
    -- Die Übersicht darf nie die Meldung der App selbst kaputt machen.
    null;
  end;
  return null;
end $$;
revoke all on function apps_tag_merken() from public, anon, authenticated;

drop trigger if exists apps_tag on nutzung;
create trigger apps_tag after insert or update on nutzung
  for each row execute function apps_tag_merken();
drop trigger if exists apps_tag on sd_geraete;
create trigger apps_tag after insert or update on sd_geraete
  for each row execute function apps_tag_merken();
drop trigger if exists apps_tag on freizeit_person;
create trigger apps_tag after insert or update on freizeit_person
  for each row execute function apps_tag_merken();
drop trigger if exists apps_tag on freizeit_bock;
create trigger apps_tag after insert or update on freizeit_bock
  for each row execute function apps_tag_merken();
comment on trigger apps_tag on freizeit_person is 'Meine Apps (Workout-Repo, tools/apps-uebersicht.sql): merkt den Tag in apps_tag. Fängt jeden eigenen Fehler ab.';
comment on trigger apps_tag on freizeit_bock is 'Meine Apps (Workout-Repo, tools/apps-uebersicht.sql): merkt den Tag in apps_tag. Fängt jeden eigenen Fehler ab.';

-- Rückwirkend, was die Tabellen noch hergeben.
insert into apps_tag (app, wer, tag)
select 'workout', apps_wer('workout', id, name), (gesehen at time zone 'Europe/Berlin')::date
  from nutzung where gesehen >= date '2026-09-01'
union select 'workout', apps_wer('workout', id, name), zuletzt
  from nutzung where zuletzt >= date '2026-09-01' and gesehen >= date '2026-09-01'
union select 'schilddruese', apps_wer('schilddruese', id), zuletzt from sd_geraete where zuletzt is not null
union select 'schilddruese', apps_wer('schilddruese', id), erstmals from sd_geraete where erstmals is not null
union select 'freizeit', apps_wer('freizeit', raum || '/' || person), (zuletzt_offen at time zone 'Europe/Berlin')::date
  from freizeit_person where zuletzt_offen is not null
union select 'freizeit', apps_wer('freizeit', raum || '/' || person), (angelegt at time zone 'Europe/Berlin')::date
  from freizeit_person
union select 'freizeit', apps_wer('freizeit', raum || '/' || person), (geaendert at time zone 'Europe/Berlin')::date
  from freizeit_bock where geaendert is not null
on conflict do nothing;

-- Die Übersicht. Ein Aufruf, alles der letzten 60 Tage.
create or replace function apps_uebersicht(pass text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  heute date := (now() at time zone 'Europe/Berlin')::date;
  ab date := heute - 59;
begin
  -- Dasselbe Passwort wie die Übersicht der Workout-App: falsch heißt eine
  -- Sekunde warten und Abbruch („nope“).
  perform 1 from admin_liste(pass) limit 1;

  return jsonb_build_object(
    'stand', now(),
    'heute', heute,
    'bildschirmzeit', coalesce((
      select jsonb_agg(jsonb_build_object('app', app, 'tag', tag, 'sekunden', s) order by app, tag)
      from (select app, tag, sum(sekunden)::int s from bildschirmzeit
            where tag >= ab group by app, tag) x), '[]'::jsonb),
    'widget', (select max(gelesen) from bildschirmzeit_geraet),
    'tage', coalesce((
      select jsonb_agg(jsonb_build_object('app', app, 'wer', wer, 'tag', tag) order by app, wer, tag)
      from apps_tag where tag >= ab), '[]'::jsonb),
    'workout', coalesce((
      select jsonb_agg(jsonb_build_object('wer', w, 'geraete', g, 'gesehen', s, 'trainiert', z, 'einheiten', e) order by s desc)
      from (select apps_wer('workout', id, name) w, count(*) g, max(gesehen) s, max(zuletzt) z, max(einheiten) e
            from nutzung where gesehen >= now() - interval '180 days' group by 1) x), '[]'::jsonb),
    'schilddruese', coalesce((
      select jsonb_agg(jsonb_build_object('wer', apps_wer('schilddruese', id), 'erstmals', erstmals,
               'zuletzt', zuletzt, 'tage', tage, 'startbildschirm', startbildschirm) order by zuletzt desc)
      from sd_geraete), '[]'::jsonb),
    'mahlzeit', coalesce((
      select jsonb_agg(jsonb_build_object('wer', w, 'tag', tag, 'essen', essen, 'hafer', hafer, 'sport', sport,
               'werte', werte, 'als_app', als_app, 'at', at) order by w, tag)
      from (select apps_wer('mahlzeit', geraet) w, tag, max(essen) essen, max(hafer) hafer, max(sport) sport,
                   max(werte) werte, bool_or(als_app) als_app, max(at) at
            from mahlzeit_nutzung where tag >= ab and geraet <> 'testclaude01' group by 1, 2) x), '[]'::jsonb),
    'mahlzeit_ki', coalesce((
      select jsonb_agg(jsonb_build_object('tag', t, 'n', n) order by t)
      from (select (at at time zone 'Europe/Berlin')::date t, count(*) n from mahlzeit_ki
            where at >= ab group by 1) x), '[]'::jsonb),
    'freizeit', coalesce((
      select jsonb_agg(jsonb_build_object('wer', apps_wer('freizeit', p.raum || '/' || p.person), 'name', p.name,
               'angelegt', p.angelegt, 'offen', p.zuletzt_offen,
               'bock', (select max(b.geaendert) from freizeit_bock b where b.raum = p.raum and b.person = p.person))
             order by p.angelegt)
      from freizeit_person p), '[]'::jsonb),
    -- Seit a10 mit Namen (fragmal_name, unten); ohne Eintrag bleibt es „Konto 1“.
    'fragmal_konten', coalesce((
      select jsonb_agg(jsonb_build_object('nr', nr, 'wer', wer, 'angelegt', angelegt, 'zuletzt', zuletzt) order by nr)
      from (select row_number() over (order by u.created_at) nr, u.created_at angelegt,
                   (select f.name from fragmal_name f where f.nutzer = u.id) wer,
                   greatest(u.last_sign_in_at,
                            (select max(greatest(s.refreshed_at, s.updated_at)) from auth.sessions s where s.user_id = u.id)) zuletzt
            from auth.users u) x), '[]'::jsonb),
    'fragmal', coalesce((
      select jsonb_agg(jsonb_build_object('app', app, 'konto', nr, 'wer', wer, 'tag', t, 'n', n) order by app, t)
      from (select k.app, (k.zeit at time zone 'Europe/Berlin')::date t, kn.nr, f.name wer, count(*) n
            from fragmal_kosten k
            left join (select id, row_number() over (order by created_at) nr from auth.users) kn on kn.id = k.nutzer
            left join fragmal_name f on f.nutzer = k.nutzer
            where k.zeit >= ab group by 1, 2, 3, 4) x), '[]'::jsonb),
    -- Seit a10: wann Frag mal geöffnet und wann gefragt wurde (fragmal_nutzung, unten)
    'fragmal_zeiten', coalesce((
      select jsonb_agg(jsonb_build_object('konto', kn.nr, 'wer', f.name, 'zeit', z.zeit, 'art', z.art) order by z.zeit)
      from fragmal_nutzung z
      left join (select id, row_number() over (order by created_at) nr from auth.users) kn on kn.id = z.nutzer
      left join fragmal_name f on f.nutzer = z.nutzer
      where z.zeit >= ab), '[]'::jsonb),
    -- Seit a7: wer in Boxenstopp an welchem Tag etwas geändert hat (boxenstopp_aktiv, unten)
    'boxenstopp', coalesce((
      select jsonb_agg(jsonb_build_object('wer', wer, 'liste', liste, 'tag', tag, 'anzahl', anzahl, 'zuletzt', zuletzt) order by wer, tag)
      from boxenstopp_aktiv where tag >= ab), '[]'::jsonb),
    'boxenstopp_stand', (select max(at) from boxenstopp_aktiv),
    -- Seit a11: Saga der Schildmaid – je Spielstand, wie weit (saga_spielstaende),
    -- und wann gespielt wurde (saga_nutzung, unten). Nur Zahlen, kein ganzer Stand.
    'saga', coalesce((
      select jsonb_agg(jsonb_build_object('wer', apps_wer('saga', encode(s.code_hash, 'hex')),
               'held', left(s.daten ->> 'name', 40), 'erstellt', s.erstellt, 'geaendert', s.geaendert,
               'fassung', s.fassung, 'ch', s.daten -> 'ch', 'qi', s.daten -> 'qi', 'ruhm', s.daten -> 'ruhm',
               'done', s.daten -> 'done', 'spielzeit', s.daten #> '{stats,time}') order by s.geaendert desc)
      from saga_spielstaende s), '[]'::jsonb),
    'saga_zeiten', coalesce((
      select jsonb_agg(jsonb_build_object('wer', apps_wer('saga', encode(n.code_hash, 'hex')), 'zeit', n.zeit,
               'spielzeit', n.spielzeit, 'ch', n.ch, 'qi', n.qi) order by n.zeit)
      from saga_nutzung n where n.zeit >= ab), '[]'::jsonb),
    -- Seit a15: wann die Sachen-App offen ist (sachen_nutzung, unten) – je zwei
    -- Minuten eine Zeile, der Name wie in boxenstopp_aktiv („Marielle“)
    'sachen_zeiten', coalesce((
      select jsonb_agg(jsonb_build_object('wer', initcap(n.wer), 'zeit', n.zeit) order by n.zeit)
      from sachen_nutzung n where n.zeit >= ab), '[]'::jsonb),
    -- Seit a16: was in der Sachen-App geöffnet, angelegt, geändert und gelöscht
    -- wird (sachen_tun, unten) – nur, wer in der App „Okay“ gesagt hat; die
    -- neuesten 3000 Zeilen
    'sachen_tun', coalesce((
      select jsonb_agg(jsonb_build_object('wer', initcap(t.wer), 'zeit', t.zeit, 'was', t.was, 'name', t.name,
               'mehr', t.mehr) order by t.zeit)
      from (select * from sachen_tun where zeit >= ab order by zeit desc limit 3000) t), '[]'::jsonb),
    -- Seit a17: Tutto (Tabellen und Regeln unten und im Repo Tutto, supabase/tutto.sql). Mit Namen nur
    -- Geräte, deren Besitzer in der App „Okay“ gesagt hat, und Tobis eigene: je Gerät Name, Fassung, ob
    -- installiert (tutto); wann die App offen ist und wo (tutto_zeiten, die neuesten 3000 Zeilen); was
    -- passiert (tutto_tun, die neuesten 1000). Ohne Namen: die Zahlen je Tag von allen Geräten (tutto_tage).
    'tutto', coalesce((
      select jsonb_agg(jsonb_build_object('wer', apps_wer('tutto', g.geraet, g.wer), 'fassung', g.fassung,
               'als_app', g.als_app, 'erstmals', g.erstmals, 'zuletzt', g.zuletzt) order by g.zuletzt desc)
      from tutto_geraet g), '[]'::jsonb),
    'tutto_zeiten', coalesce((
      select jsonb_agg(jsonb_build_object('wer', apps_wer('tutto', n.geraet, n.wer), 'zeit', n.zeit, 'wo', n.wo) order by n.zeit)
      from (select x.geraet, x.zeit, x.wo, g.wer from tutto_nutzung x join tutto_geraet g on g.geraet = x.geraet
            where x.zeit >= ab order by x.zeit desc limit 3000) n), '[]'::jsonb),
    'tutto_tun', coalesce((
      select jsonb_agg(jsonb_build_object('wer', apps_wer('tutto', t.geraet, t.wer), 'zeit', t.zeit, 'was', t.was,
               'mehr', t.mehr) order by t.zeit)
      from (select x.geraet, x.zeit, x.was, x.mehr, g.wer from tutto_tun x join tutto_geraet g on g.geraet = x.geraet
            where x.zeit >= ab order by x.zeit desc limit 1000) t), '[]'::jsonb),
    'tutto_tage', coalesce((
      select jsonb_agg(jsonb_build_object('tag', tag, 'offen', offen, 'training', training, 'partien', partien) order by tag)
      from tutto_tage where tag >= ab), '[]'::jsonb)
  );
end $$;

revoke all on function apps_wer(text, text, text) from public, anon, authenticated;
revoke all on function apps_uebersicht(text) from public, anon, authenticated;
grant execute on function apps_uebersicht(text) to anon;

-- Meine Apps a4 (26.11.2026): Uwes Werte aus Mahlzeit, tiefer als nur „benutzt“.
-- Tobi: „Dachte wir haben bei Uwe jetzt eingestellt dass wir seine Sachen
-- tiefgehend sehen können“ – Uwe ist einverstanden (Mahlzeit v10/v13, README
-- dort). Je Gerät die Werte der letzten 60 Tage (Gewicht, Blutzucker, HbA1c,
-- Schlaf, Schritte; mahlzeit_werte) und was die Uhr direkt geschickt hat
-- (mahlzeit_uhr). Seit Mahlzeit v14 (Meine Apps a5) auch, was er isst
-- (mahlzeit_essen, mahlzeit/supabase/essen.sql) – erst nach seinem „Ja“ in der
-- App. Seit Mahlzeit v21 (Meine Apps a8) auch den Blutdruck: Art „druck“, wert
-- oben, dia unten, puls nach Wunsch (mahlzeit/supabase/werte.sql im Repo
-- Workout). Seit Mahlzeit v35 (Meine Apps a9) auch die Wette: Uwes Antwort,
-- die geschafften Tage und was zurückgeht (mahlzeit_wette,
-- mahlzeit/supabase/wette.sql). Dasselbe Passwort wie die anderen Übersichten.
create or replace function mahlzeit_lesen(pass text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  ab date := (now() at time zone 'Europe/Berlin')::date - 59;
begin
  perform 1 from admin_liste(pass) limit 1;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'wer', apps_wer('mahlzeit', g.geraet),
             'werte', coalesce((
               select jsonb_agg(jsonb_build_object('tag', w.tag, 'art', w.art, 'wert', w.wert, 'uhr', w.uhr,
                                                   'wann', w.wann, 'quelle', w.quelle, 'dia', w.dia, 'puls', w.puls) order by w.tag, w.uhr nulls first)
               from mahlzeit_werte w where w.geraet = g.geraet and w.tag >= ab), '[]'::jsonb),
             'uhr', coalesce((
               select jsonb_agg(jsonb_build_object('tag', u.tag, 'art', u.art, 'wert', u.wert) order by u.tag)
               from mahlzeit_uhr u where u.geraet = g.geraet and u.tag >= ab), '[]'::jsonb),
             'essen', coalesce((
               select jsonb_agg(jsonb_build_object('tag', e.tag, 'zeit', e.zeit, 'name', e.name, 'portion', e.portion,
                                                   'menge', e.menge, 'kcal', e.kcal, 'kh', e.kh, 'ei', e.ei, 'hafer', e.hafer)
                                order by e.tag, e.at, e.id)
               from mahlzeit_essen e where e.geraet = g.geraet and e.tag >= ab), '[]'::jsonb),
             'wette', (
               select jsonb_build_object('antwort', x.antwort, 'am', x.am, 'start', x.start, 'ende', x.ende,
                                         'ok_tage', to_jsonb(x.ok_tage), 'zurueck', x.zurueck, 'at', x.at)
               from mahlzeit_wette x where x.geraet = g.geraet))
           order by exists (select 1 from mahlzeit_name m where m.geraet = g.geraet) desc, g.geraet)
    from (select geraet from mahlzeit_werte union select geraet from mahlzeit_uhr union select geraet from mahlzeit_essen
          union select geraet from mahlzeit_wette) g
    where g.geraet <> 'testclaude01'), '[]'::jsonb);
end $$;
revoke all on function mahlzeit_lesen(text) from public, anon, authenticated;
grant execute on function mahlzeit_lesen(text) to anon;

-- Meine Apps a7 (26.11.2026): Boxenstopp meldet auch Amy und Marielle.
-- Tobi: „Boxenstopp soll natürlich auch marielle und Amy melden“. Boxenstopp
-- weiß es schon: Im Dashboard auf Tobis Handy steht aus den Commits der
-- Listen, wer wann was ändert – das wurde Amy und Marielle in der App gesagt
-- („Tobi hat jetzt ein Dashboard … wann du was änderst“). Tobis Boxenstopp
-- (js/aktiv-melden.js im Repo Boxenstopp) schickt davon nur die Zahl der
-- Änderungen je Person und Tag, höchstens stündlich. Liste: „haupt“,
-- „gast:<Name>“ und seit Boxenstopp v113 / Meine Apps a13 „sachen:haupt“,
-- „sachen:gast:<Name>“ für die Sachen-App (eigene Karte). Ersetzt wird je Liste
-- ab p_von – so kommen Korrekturen an, und ein Gerät, das eine Gast-Liste
-- nicht kennt, löscht deren Tage nicht.
create table if not exists boxenstopp_aktiv (
  wer text not null,
  liste text not null,
  tag date not null,
  anzahl integer not null,
  zuletzt timestamptz,
  at timestamptz not null default now(),
  primary key (wer, liste, tag)
);
comment on table boxenstopp_aktiv is 'Meine Apps a7: wer in Boxenstopp an welchem Tag wie viel geändert hat (aus dem Dashboard auf Tobis Handy). Lesen nur über apps_uebersicht(pass).';
alter table boxenstopp_aktiv enable row level security;
revoke all on table boxenstopp_aktiv from anon, authenticated;

create or replace function boxenstopp_aktiv_melden(p_von date, p_listen jsonb, p_tage jsonb)
returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n integer;
begin
  if p_von is null or p_von < current_date - 70 or p_von > current_date + 1 then raise exception 'von'; end if;
  if jsonb_typeof(p_listen) <> 'array' or jsonb_array_length(p_listen) > 30 then raise exception 'listen'; end if;
  if jsonb_typeof(p_tage) <> 'array' or jsonb_array_length(p_tage) > 3000 then raise exception 'tage'; end if;
  delete from boxenstopp_aktiv
   where tag >= p_von and liste in (select left(x, 60) from jsonb_array_elements_text(p_listen) x);
  insert into boxenstopp_aktiv (wer, liste, tag, anzahl, zuletzt)
  select left(btrim(t->>'wer'), 40), left(t->>'liste', 60), (t->>'tag')::date,
         least(greatest(coalesce((t->>'anzahl')::int, 0), 0), 100000),
         case when (t->>'zuletzt') ~ '^\d{4}-\d{2}-\d{2}T' then (t->>'zuletzt')::timestamptz end
  from jsonb_array_elements(p_tage) t
  where coalesce(btrim(t->>'wer'), '') <> '' and coalesce(t->>'liste', '') <> ''
    and case when (t->>'tag') ~ '^\d{4}-\d{2}-\d{2}$' then (t->>'tag')::date >= p_von else false end
    and (t->>'liste') in (select x from jsonb_array_elements_text(p_listen) x)
  on conflict (wer, liste, tag) do update set anzahl = excluded.anzahl, zuletzt = excluded.zuletzt, at = now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function boxenstopp_aktiv_melden(date, jsonb, jsonb) from public, anon, authenticated;
grant execute on function boxenstopp_aktiv_melden(date, jsonb, jsonb) to anon;

-- Meine Apps a10 (17.12.2026): Uhrzeiten in Frag mal.
-- Tobi: „ich will sehen können zu welchen Uhrzeiten Amy die KI app nutzt“.
-- Bis dahin sah die Übersicht nur den Tag der letzten Anmeldung und, aus den
-- Kosten, an welchen Tagen Claude geantwortet hat – keine Uhrzeit. Seit dem
-- 17.12. schreibt die Funktion amy-chat (Repo Finanzdienste/Amy, PR #19) je
-- angemeldeter Anfrage eine Zeile: Zeit, Nutzer und ob die App geöffnet wurde
-- („offen“: die Abfrage des Guthabens beim Start und beim Zurückkommen) oder
-- eine Frage kam („frage“). Kein Text, kein Modell. Die Tabelle legt
-- supabase/sql/nutzung.sql im Repo Amy an; Frag mal sagt Amy einmal und in den
-- Einstellungen, dass Tobi die Uhrzeiten sieht. apps_uebersicht liefert sie
-- oben als fragmal_zeiten.
--
-- Damit dort „Amy“ steht statt „Konto 1“: fragmal_name, je Konto ein Name.
-- Nutzer-IDs gehören nicht ins Repo – eingetragen wird über eine Abfrage, etwa
--   insert into fragmal_name (nutzer, name)
--   select id, '<Name>' from auth.users order by created_at offset <Nr. - 1> limit 1;
create table if not exists fragmal_name (
  nutzer uuid primary key references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 40)
);
comment on table fragmal_name is 'Meine Apps a10: Namen der Frag-mal-Konten für Tobis Übersicht. Lesen nur über apps_uebersicht(pass).';
alter table fragmal_name enable row level security;
revoke all on table fragmal_name from anon, authenticated;

-- Meine Apps a11 (18.12.2026): Saga der Schildmaid, das Wikinger-Spiel für Amy.
-- Tobi: „Ich will das Wikinger Spiel, also obs genutzt wird usw auch in der
-- Master Übersicht haben“. Das Spiel gleicht seit Version 5 seinen Spielstand
-- über saga_speichern ab (Repo Saga, supabase/saga_spielstaende.sql): beim
-- Spielen alle 25 Sekunden, dazu beim Pausieren und nach jeder Aufgabe. Die
-- Tabelle kennt aber nur den letzten Stand. Darum merkt sich ein Trigger je
-- Spielstand und zwei Minuten eine Zeile: Uhrzeit, Spielzeit (stats.time),
-- Kapitel und Aufgabe – mehr nicht. Daraus macht die Übersicht, wann und wie
-- lange gespielt wurde. Älter als 120 Tage fällt weg. Saga sagt im Fenster
-- „Auf allen Geräten spielen“, dass Tobi das sieht (Version 7).
create table if not exists saga_nutzung (
  code_hash bytea not null references saga_spielstaende (code_hash) on delete cascade,
  eimer bigint not null,   -- Zwei-Minuten-Fenster: Sekunden seit 1970 durch 120
  zeit timestamptz not null,
  spielzeit int not null default 0,
  ch int,
  qi int,
  primary key (code_hash, eimer)
);
comment on table saga_nutzung is 'Meine Apps a11 (Repo Apps, tools/apps-uebersicht.sql): wann Saga gespielt wurde, je Spielstand und zwei Minuten. Lesen nur über apps_uebersicht(pass).';
alter table saga_nutzung enable row level security;
revoke all on table saga_nutzung from anon, authenticated;

-- Damit dort „Amy“ steht statt „Spielstand 3F2A“: saga_name, je Spielstand ein
-- Name. Codes und Hashes gehören nicht ins Repo – eingetragen wird über eine
-- Abfrage, etwa nach den ersten vier Zeichen, die die Übersicht zeigt:
--   insert into saga_name (code_hash, name)
--   select code_hash, '<Name>' from saga_spielstaende
--   where upper(left(encode(code_hash, 'hex'), 4)) = '<4 Zeichen>';
create table if not exists saga_name (
  code_hash bytea primary key references saga_spielstaende (code_hash) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 40)
);
comment on table saga_name is 'Meine Apps a11: Namen der Saga-Spielstände für Tobis Übersicht. Lesen nur über apps_uebersicht(pass).';
alter table saga_name enable row level security;
revoke all on table saga_name from anon, authenticated;

create or replace function saga_nutzung_merken()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t jsonb := new.daten #> '{stats,time}';
begin
  begin
    insert into saga_nutzung (code_hash, eimer, zeit, spielzeit, ch, qi)
    values (new.code_hash, floor(extract(epoch from now()) / 120)::bigint, now(),
            case when jsonb_typeof(t) = 'number' then least(greatest((t #>> '{}')::numeric, 0), 2000000000)::int else 0 end,
            case when jsonb_typeof(new.daten -> 'ch') = 'number' then least(greatest((new.daten ->> 'ch')::numeric, 0), 99)::int end,
            case when jsonb_typeof(new.daten -> 'qi') = 'number' then least(greatest((new.daten ->> 'qi')::numeric, 0), 999)::int end)
    on conflict (code_hash, eimer) do update
      set zeit = excluded.zeit, spielzeit = excluded.spielzeit, ch = excluded.ch, qi = excluded.qi;
    delete from saga_nutzung where code_hash = new.code_hash and zeit < now() - interval '120 days';
  exception when others then
    -- Die Übersicht darf nie das Speichern im Spiel kaputt machen.
    null;
  end;
  return null;
end $$;
revoke all on function saga_nutzung_merken() from public, anon, authenticated;

drop trigger if exists saga_nutzung on saga_spielstaende;
create trigger saga_nutzung after insert or update on saga_spielstaende
  for each row execute function saga_nutzung_merken();
comment on trigger saga_nutzung on saga_spielstaende is 'Meine Apps a11 (Repo Apps, tools/apps-uebersicht.sql): merkt Uhrzeit, Spielzeit, Kapitel und Aufgabe in saga_nutzung. Fängt jeden eigenen Fehler ab.';

-- Meine Apps a15 (21.12.2026): wann die Sachen-App offen ist.
-- Tobi: „Marielle war drin aber hier wirds nicht angezeigt“ – bis dahin kam
-- auf die Karte Sachen nur, was Tobis Boxenstopp aus den Commits meldet
-- (boxenstopp_aktiv, nur Ändern, und nur, wenn Boxenstopp auf seinem Handy
-- offen ist). Jetzt meldet die Sachen-App selbst (Boxenstopp-Repo,
-- sachen/lebenszeichen.js): beim Öffnen, beim Zurückkommen und alle zwei
-- Minuten, solange sie offen ist – nur eine zufällige Kennung des Geräts, den
-- Namen (klein) und die Zeit. Ohne Netz merkt sie sich die Zeiten und schickt
-- sie nach; je Gerät und zwei Minuten höchstens eine Zeile, doppelt kommt
-- nichts an. Die App sagt über den Listen, dass Tobi das sieht.
create table if not exists sachen_nutzung (
  geraet text not null,
  eimer bigint not null,
  wer text not null,
  zeit timestamptz not null,
  primary key (geraet, eimer)
);
create index if not exists sachen_nutzung_zeit on sachen_nutzung (zeit);
comment on table sachen_nutzung is 'Meine Apps a15: wann die Sachen-App offen ist (je Gerät und zwei Minuten eine Zeile). Lesen nur über apps_uebersicht(pass).';
alter table sachen_nutzung enable row level security;
revoke all on table sachen_nutzung from anon, authenticated;

create or replace function sachen_lebenszeichen(p_geraet text, p_wer text, p_zeiten jsonb)
returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n integer;
begin
  if p_geraet is null or p_geraet !~ '^[a-z0-9]{16,40}$' then raise exception 'geraet'; end if;
  if p_wer is null or p_wer !~ '^[a-zäöüß]{1,20}$' then raise exception 'wer'; end if;
  if jsonb_typeof(p_zeiten) <> 'array' or jsonb_array_length(p_zeiten) > 300 then raise exception 'zeiten'; end if;
  insert into sachen_nutzung (geraet, eimer, wer, zeit)
  select p_geraet, floor(extract(epoch from t.z) / 120)::bigint, p_wer, t.z
  from (select case when jsonb_typeof(x) = 'string' and (x #>> '{}') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$'
                    then (x #>> '{}')::timestamptz end z
        from jsonb_array_elements(p_zeiten) x) t
  where t.z is not null and t.z > now() - interval '30 days' and t.z < now() + interval '5 minutes'
  on conflict (geraet, eimer) do nothing;
  get diagnostics n = row_count;
  delete from sachen_nutzung where zeit < now() - interval '120 days';
  return n;
end $$;
revoke all on function sachen_lebenszeichen(text, text, jsonb) from public, anon, authenticated;
grant execute on function sachen_lebenszeichen(text, text, jsonb) to anon;

-- Meine Apps a16 (25.12.2026): was in der Sachen-App passiert.
-- Tobi, mit einem Bild von „Uhrzeiten von Marielle“: „Kann man nicht machen
-- dass ich genau sehen kann was sie so macht?“ Die Sachen-App (Boxenstopp-Repo,
-- sachen/tun.js, Sachen v29) fragt einmal: „Darf Tobi sehen, was du hier
-- machst?“ – erst nach „Okay“ schickt sie, was geöffnet wird (alle Listen, eine
-- Liste, eine Sache, Marke/Tag/Laden) und was angelegt, geändert (nur welche
-- Felder) oder gelöscht wird, mit dem Namen der Liste oder Sache. Nie Notizen,
-- nie, wonach gesucht wird. „Lieber nicht“ (auch später unten auf der Seite)
-- löscht, was schon da ist (sachen_tun_loeschen). Ohne Netz merkt sie es sich;
-- doppelt kommt nichts an (je Gerät eine zufällige Nummer je Zeile).
create table if not exists sachen_tun (
  geraet text not null,
  nr text not null,
  wer text not null,
  zeit timestamptz not null,
  was text not null,
  name text not null default '',
  mehr text not null default '',
  primary key (geraet, nr)
);
create index if not exists sachen_tun_zeit on sachen_tun (zeit);
comment on table sachen_tun is 'Meine Apps a16: was in der Sachen-App geöffnet, angelegt, geändert und gelöscht wird – nur nach „Okay“ in der App. Lesen nur über apps_uebersicht(pass).';
alter table sachen_tun enable row level security;
revoke all on table sachen_tun from anon, authenticated;

create or replace function sachen_tun_melden(p_geraet text, p_wer text, p_tun jsonb)
returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n integer;
begin
  if p_geraet is null or p_geraet !~ '^[a-z0-9]{16,40}$' then raise exception 'geraet'; end if;
  if p_wer is null or p_wer !~ '^[a-zäöüß]{1,20}$' then raise exception 'wer'; end if;
  if jsonb_typeof(p_tun) <> 'array' or jsonb_array_length(p_tun) > 300 then raise exception 'tun'; end if;
  insert into sachen_tun (geraet, nr, wer, zeit, was, name, mehr)
  select p_geraet, t.nr, p_wer, t.z, t.was, t.name, t.mehr
  from (select x ->> 'nr' nr,
               case when coalesce(x ->> 'zeit', '') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$'
                    then (x ->> 'zeit')::timestamptz end z,
               x ->> 'was' was,
               left(btrim(regexp_replace(coalesce(x ->> 'name', ''), '[[:cntrl:]]+', ' ', 'g')), 80) name,
               left(btrim(regexp_replace(coalesce(x ->> 'mehr', ''), '[[:cntrl:]]+', ' ', 'g')), 120) mehr
        from jsonb_array_elements(p_tun) x
        where jsonb_typeof(x) = 'object') t
  where t.nr ~ '^[a-z0-9]{8,24}$'
    and t.was in ('alle', 'liste', 'sache', 'filter', 'neu', 'geaendert', 'weg', 'liste_neu', 'liste_geaendert', 'liste_weg')
    and t.z is not null and t.z > now() - interval '30 days' and t.z < now() + interval '5 minutes'
  on conflict (geraet, nr) do nothing;
  get diagnostics n = row_count;
  delete from sachen_tun where zeit < now() - interval '60 days';
  return n;
end $$;
revoke all on function sachen_tun_melden(text, text, jsonb) from public, anon, authenticated;
grant execute on function sachen_tun_melden(text, text, jsonb) to anon;

-- „Lieber nicht“: alles von diesem Gerät weg (wer die zufällige Kennung kennt –
-- nur das Gerät selbst)
create or replace function sachen_tun_loeschen(p_geraet text)
returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n integer;
begin
  if p_geraet is null or p_geraet !~ '^[a-z0-9]{16,40}$' then raise exception 'geraet'; end if;
  delete from sachen_tun where geraet = p_geraet;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function sachen_tun_loeschen(text) from public, anon, authenticated;
grant execute on function sachen_tun_loeschen(text) to anon;

-- Meine Apps a17 (30.12.2026): Tutto, das Würfelspiel für die Familie.
-- Tobi: „Außerdem will ich die Nutzung im Detail unter meine Apps sehen
-- können“. Die Tabellen und die Funktionen, über die Tutto meldet, gehören
-- Tutto (Repo Finanzdienste/Tutto, supabase/tutto.sql, Abschnitt „Nutzung“);
-- hier wird nur gelesen – oben in apps_uebersicht als tutto, tutto_zeiten,
-- tutto_tun und tutto_tage.
--
-- Was ankommt, entscheidet, wer spielt: Tutto (ab Fassung t3) fragt jeden
-- einmal „Darf Tobi sehen, wie du spielst?“. Erst nach „Okay“ meldet ein Gerät
-- mit Namen, wann und wie lange die App offen ist, wo man gerade ist
-- (Startseite, Lobby, Tisch, Training) und was passiert (Tisch aufgemacht,
-- dazugesetzt, Partie gestartet, Partie beendet mit dem eigenen Platz und den
-- eigenen Punkten, Training beendet, installiert). „Lieber nicht“ löscht auch,
-- was schon da ist. Tobis eigene Geräte fragt die App nicht. Ohne „Okay“
-- zählt Tutto nur ohne Namen und ohne Kennung: je Tag, auf wie vielen Geräten
-- es offen war und wie viele Partien und Trainings zu Ende gingen.
