-- Fragebogen (Repo Apps, frage/): ein Link, unter dem jemand ohne Konto ein
-- paar Fragen antippt – und Claude liest die Antworten über den
-- Supabase-Connector.
--
-- Tobi, 30.12.2026: „Lass ihr mal nen link schicken bei dem sie fragen
-- beantworten kann die du einsehen kannst“. Eine Seite bei Claude selbst
-- speichert Antworten nur von angemeldeten Claude-Nutzern – darum hier, gebaut
-- wie die anderen Apps: Seite auf GitHub Pages, Daten in Tobis Supabase-Projekt
-- (README „Fragebogen“).
--
-- Was wo steht:
--   * Die Seite (frage/) ist allgemein. Welche Fragen sie zeigt, steht nur in
--     der Datenbank – in diesem öffentlichen Repo steht kein Fragebogen und
--     keine Antwort.
--   * Der Link endet auf #CODE (12 Zeichen, dasselbe Alphabet wie die
--     Saga-Codes). In der Datenbank steht davon nur die SHA-256, und der Teil
--     hinter # geht auch nicht an GitHub. Ohne den Link kommt man an nichts.
--   * Von außen liest niemand Antworten: Keine Funktion gibt sie heraus. Claude
--     liest sie mit dem Connector (Abfrage unten), Tobi im Tabellen-Editor.
--
-- Einspielen: über den Supabase-Connector als Migration (oder Supabase → SQL
-- Editor → am Stück ausführen). Wiederholbar: legt nichts doppelt an und löscht
-- keine Zeile.

create table if not exists fragebogen (
  id uuid primary key default gen_random_uuid(),
  code_hash bytea not null unique,
  titel text not null,
  inhalt jsonb not null,
  aktiv boolean not null default true,
  hoechstens integer not null default 5,
  angelegt timestamptz not null default now()
);
comment on table fragebogen is 'Fragebogen (Repo Apps, tools/fragebogen.sql): je Fragebogen Titel und Fragen (inhalt), vom Code im Link nur die SHA-256. aktiv=false schließt ihn. Lesen nur über fragebogen_laden(code).';
alter table fragebogen enable row level security;
revoke all on table fragebogen from anon, authenticated;

create table if not exists fragebogen_antwort (
  nr uuid primary key,
  fragebogen uuid not null references fragebogen (id) on delete cascade,
  antworten jsonb not null,
  eingegangen timestamptz not null default now()
);
comment on table fragebogen_antwort is 'Fragebogen: was jemand geantwortet hat (je Frage die gewählte Antwort). Schreibt nur fragebogen_antworten(code, nr, antworten); von außen liest niemand. Was älter als 90 Tage ist, räumt die nächste Antwort weg.';
create index if not exists fragebogen_antwort_fragebogen on fragebogen_antwort (fragebogen);
alter table fragebogen_antwort enable row level security;
revoke all on table fragebogen_antwort from anon, authenticated;

-- Vom Code steht nur das hier in der Datenbank. Das Präfix trennt die Codes
-- von denen der Saga (dort 'saga:').
create or replace function fragebogen_hash(p_code text)
returns bytea
language sql immutable set search_path = public, pg_temp as $$
  select sha256(convert_to('frage:' || p_code, 'UTF8'))
$$;
revoke all on function fragebogen_hash(text) from public, anon, authenticated;

-- Die Seite holt mit dem Code aus dem Link Titel und Fragen. Kein Bogen zu
-- diesem Code, oder geschlossen: null.
create or replace function fragebogen_laden(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  f fragebogen;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{12}$' then
    raise exception 'ungueltiger Code' using errcode = '22023';
  end if;
  select * into f from fragebogen where code_hash = fragebogen_hash(p_code);
  if not found or not f.aktiv then return null; end if;
  return jsonb_build_object('titel', f.titel, 'inhalt', f.inhalt);
end $$;
comment on function fragebogen_laden(text) is 'Fragebogen: Titel und Fragen zum Code aus dem Link, sonst null.';
revoke all on function fragebogen_laden(text) from public, anon, authenticated;
grant execute on function fragebogen_laden(text) to anon;

-- Abschicken. p_nr würfelt das Gerät einmal je Abschicken: Schickt es nach
-- einem Funkloch dasselbe noch einmal, kommt nichts doppelt an. Zurück kommt
-- 'ok', 'voll' (der Bogen hat schon so viele Antworten, wie er annimmt) oder
-- 'weg' (kein Bogen zu diesem Code, oder geschlossen).
create or replace function fragebogen_antworten(p_code text, p_nr uuid, p_antworten jsonb)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  f fragebogen;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{12}$' then
    raise exception 'ungueltiger Code' using errcode = '22023';
  end if;
  if p_nr is null then raise exception 'nr' using errcode = '22023'; end if;
  if p_antworten is null or jsonb_typeof(p_antworten) <> 'object' or length(p_antworten::text) > 8000 then
    raise exception 'antworten' using errcode = '22023';
  end if;
  select * into f from fragebogen where code_hash = fragebogen_hash(p_code);
  if not found or not f.aktiv then return 'weg'; end if;
  -- Nur Antworten auf Fragen dieses Bogens, als Text oder Zahl – nichts
  -- Verschachteltes, nichts Langes.
  if exists (
    select 1 from jsonb_each(p_antworten) e
    where e.key not in (select q ->> 'id' from jsonb_array_elements(f.inhalt -> 'fragen') q)
       or jsonb_typeof(e.value) not in ('string', 'number')
       or length(e.value #>> '{}') > 600
  ) then
    raise exception 'antworten' using errcode = '22023';
  end if;
  if exists (select 1 from fragebogen_antwort a where a.nr = p_nr) then return 'ok'; end if;
  if (select count(*) from fragebogen_antwort a where a.fragebogen = f.id) >= f.hoechstens then return 'voll'; end if;
  insert into fragebogen_antwort (nr, fragebogen, antworten)
  values (p_nr, f.id, p_antworten)
  on conflict (nr) do nothing;
  delete from fragebogen_antwort where eingegangen < now() - interval '90 days';
  return 'ok';
end $$;
comment on function fragebogen_antworten(text, uuid, jsonb) is 'Fragebogen: Antworten zum Code aus dem Link ablegen – ok, voll oder weg. Dieselbe nr zählt nur einmal.';
revoke all on function fragebogen_antworten(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function fragebogen_antworten(text, uuid, jsonb) to anon;

-- Einen Fragebogen anlegen – nur über den Connector oder den SQL Editor, nie
-- von außen. Würfelt den Code, legt nur dessen SHA-256 ab und gibt ihn zurück:
-- einmal, danach steht er nirgends mehr. Verloren heißt: neuen Bogen anlegen.
create or replace function fragebogen_anlegen(p_titel text, p_inhalt jsonb, p_hoechstens integer default 5)
returns text
language plpgsql set search_path = public, pg_temp as $$
declare
  code text;
  b bytea := extensions.gen_random_bytes(12);
begin
  if coalesce(btrim(p_titel), '') = '' or length(p_titel) > 120 then raise exception 'titel'; end if;
  if p_hoechstens is null or p_hoechstens not between 1 and 200 then raise exception 'hoechstens'; end if;
  if jsonb_typeof(p_inhalt) is distinct from 'object'
     or jsonb_typeof(p_inhalt -> 'fragen') is distinct from 'array'
     or jsonb_array_length(p_inhalt -> 'fragen') not between 1 and 40 then
    raise exception 'inhalt: es braucht 1 bis 40 fragen';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_inhalt -> 'fragen') q
    where coalesce(q ->> 'id', '') !~ '^[a-z0-9_]{1,30}$'
       or coalesce(q ->> 'art', '') not in ('wahl', 'zahl', 'text')
       or coalesce(btrim(q ->> 'frage'), '') = ''
  ) then
    raise exception 'inhalt: jede Frage braucht id (a-z, 0-9, _), art (wahl, zahl, text) und frage';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_inhalt -> 'fragen') q
    where q ->> 'art' = 'wahl'
      and (jsonb_typeof(q -> 'wahl') is distinct from 'array'
           or jsonb_array_length(q -> 'wahl') < 2
           or exists (
             select 1 from jsonb_array_elements(q -> 'wahl') w
             where coalesce(w ->> 'w', '') !~ '^[a-z0-9_]{1,30}$' or coalesce(btrim(w ->> 'text'), '') = ''
           ))
  ) then
    raise exception 'inhalt: art wahl braucht mindestens zwei Antworten, jede mit w (a-z, 0-9, _) und text';
  end if;
  if (select count(distinct q ->> 'id') from jsonb_array_elements(p_inhalt -> 'fragen') q)
     <> jsonb_array_length(p_inhalt -> 'fragen') then
    raise exception 'inhalt: eine id kommt doppelt vor';
  end if;
  -- 32 Zeichen ohne I, O, 0 und 1; 256 geht glatt durch 32, also kein Zeichen häufiger.
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + get_byte(b, i) % 32, 1), '' order by i)
    into code
    from generate_series(0, 11) i;
  insert into fragebogen (code_hash, titel, inhalt, hoechstens)
  values (fragebogen_hash(code), btrim(p_titel), p_inhalt, p_hoechstens);
  return code;
end $$;
comment on function fragebogen_anlegen(text, jsonb, integer) is 'Fragebogen: neuen Bogen anlegen, gibt den Code für den Link zurück (nur einmal). Nur Betreiber.';
revoke all on function fragebogen_anlegen(text, jsonb, integer) from public, anon, authenticated;

-- So geht es (Claude, über den Connector):
--
--   Anlegen – inhalt: einleitung, hinweis (wer die Antworten sieht), danke und
--   fragen. Jede Frage: id, art, frage; dazu hilfe (kleiner Satz darunter),
--   freiwillig (true: darf leer bleiben), wenn (nur zeigen, wenn eine andere
--   Frage so beantwortet ist: {"arbeit": ["minijob"]}). art wahl: wahl mit
--   [{"w": "ja", "text": "Ja"}, …]; art zahl: min, max, einheit; art text:
--   ein freies Feld.
--     select fragebogen_anlegen('Titel', '{"fragen": [ … ]}'::jsonb);
--   Der Link: https://finanzdienste.github.io/Apps/frage/#CODE
--
--   Antworten lesen:
--     select f.titel, a.eingegangen, a.antworten
--       from fragebogen_antwort a join fragebogen f on f.id = a.fragebogen
--      order by a.eingegangen desc;
--
--   Schließen:            update fragebogen set aktiv = false where titel = '…';
--   Löschen mit Antworten: delete from fragebogen where titel = '…';
