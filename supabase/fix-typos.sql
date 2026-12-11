-- =====================================================================
-- 식당 이름 오타 고치기 + 비슷한 이름 찾기 (재실행 안전)
--   Supabase > SQL Editor 에 통째로 붙여넣고 Run.
--
--   1) 아래 gtl_typo 의 (틀린 이름 → 맞는 이름) 을 점심 후보·회식 장소·식당 관리에 적용.
--      같은 날(같은 회식)에 두 줄이 되면 하나로 합침 — 투표·메모는 남는 줄로 옮김.
--   2) 결과 표: '고침' 줄 = 이번에 바꾼 것, '의심' 줄 = 한 글자만 다른 이름 쌍 (자동으로 안 바꿈).
--      의심 줄이 오타면 gtl_typo 에 한 줄 추가해서 다시 Run.
-- =====================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;

DROP TABLE IF EXISTS pg_temp.gtl_typo;
CREATE TEMP TABLE gtl_typo (wrong text PRIMARY KEY, fixed text NOT NULL);
INSERT INTO gtl_typo VALUES
  ('구내삭당', '구내식당'),
  ('국내식당', '구내식당'),
  ('멕도날드', '맥도날드'),
  ('솥밥애철판', '솥밥에철판'),
  ('유림화관', '유림회관');
  -- ,('틀린이름', '맞는이름')

DROP TABLE IF EXISTS pg_temp.gtl_log;
CREATE TEMP TABLE gtl_log (kind text, a text, b text, rows int);

-- 1) 이름 바꾸기
WITH upd AS (
  UPDATE public.entries e SET name = t.fixed FROM gtl_typo t WHERE e.name = t.wrong
  RETURNING t.wrong, t.fixed
) INSERT INTO gtl_log SELECT '고침 · 점심 후보', wrong, fixed, count(*) FROM upd GROUP BY 2, 3;
WITH upd AS (
  UPDATE public.dinner_places p SET name = t.fixed FROM gtl_typo t WHERE p.name = t.wrong
  RETURNING t.wrong, t.fixed
) INSERT INTO gtl_log SELECT '고침 · 회식 장소', wrong, fixed, count(*) FROM upd GROUP BY 2, 3;

-- 같은 날 같은 이름 두 줄 → id 작은 줄로 합침
DROP TABLE IF EXISTS pg_temp.gtl_dup;
CREATE TEMP TABLE gtl_dup AS
SELECT id, keep FROM (SELECT id, min(id) OVER (PARTITION BY year, month, day, name) AS keep FROM public.entries) x WHERE id <> keep;
INSERT INTO public.votes (entry_id, voter_id, voted_at)
  SELECT d.keep, v.voter_id, v.voted_at FROM public.votes v JOIN gtl_dup d ON d.id = v.entry_id
  ON CONFLICT (entry_id, voter_id) DO NOTHING;
UPDATE public.entries k SET memo = d.memo
  FROM (SELECT DISTINCT ON (g.keep) g.keep, e.memo FROM gtl_dup g JOIN public.entries e ON e.id = g.id
        WHERE coalesce(e.memo, '') <> '' ORDER BY g.keep, e.id) d
  WHERE k.id = d.keep AND coalesce(k.memo, '') = '';
WITH del AS (DELETE FROM public.entries e USING gtl_dup d WHERE e.id = d.id RETURNING e.year, e.month, e.day, e.name)
INSERT INTO gtl_log SELECT '고침 · 같은 날 중복 합침', year || '-' || month || '-' || day, name, count(*) FROM del GROUP BY 2, 3;

DROP TABLE IF EXISTS pg_temp.gtl_ddup;
CREATE TEMP TABLE gtl_ddup AS
SELECT id, keep FROM (SELECT id, min(id) OVER (PARTITION BY dinner_id, name) AS keep FROM public.dinner_places) x WHERE id <> keep;
INSERT INTO public.dinner_votes (place_id, voter_id, voted_at)
  SELECT d.keep, v.voter_id, v.voted_at FROM public.dinner_votes v JOIN gtl_ddup d ON d.id = v.place_id
  ON CONFLICT (place_id, voter_id) DO NOTHING;
WITH del AS (DELETE FROM public.dinner_places p USING gtl_ddup d WHERE p.id = d.id RETURNING p.dinner_id, p.name)
INSERT INTO gtl_log SELECT '고침 · 같은 회식 중복 합침', '회식 ' || dinner_id, name, count(*) FROM del GROUP BY 2, 3;

-- 식당 관리(places): 틀린 이름 줄은 맞는 이름 줄로 합치거나 이름을 바꿈
DO $$
DECLARE r record; nk text;
BEGIN
  IF to_regclass('public.places') IS NULL THEN RETURN; END IF;
  FOR r IN SELECT p.*, t.fixed FROM public.places p JOIN gtl_typo t ON p.name = t.wrong LOOP
    nk := lower(regexp_replace(r.fixed, '[[:space:][:punct:]]+', '', 'g'));
    IF EXISTS (SELECT 1 FROM public.places WHERE key = nk AND key <> r.key) THEN
      UPDATE public.places SET price = greatest(price, r.price), hidden = hidden OR r.hidden WHERE key = nk;
      DELETE FROM public.places WHERE key = r.key;
    ELSE
      UPDATE public.places SET key = nk, name = r.fixed WHERE key = r.key;
    END IF;
    INSERT INTO gtl_log VALUES ('고침 · 식당 관리', r.name, r.fixed, 1);
  END LOOP;
END $$;

COMMIT;

-- 2) 결과: 고친 것 + 한 글자만 다른 이름 쌍(의심)
WITH n AS (
  SELECT name, count(*) AS cnt, max(make_date(year, month, day)) AS last
  FROM public.entries GROUP BY name
), pairs AS (
  SELECT a.name AS a, b.name AS b, a.cnt AS ca, b.cnt AS cb, a.last AS la, b.last AS lb
  FROM n a JOIN n b ON a.name < b.name
  WHERE char_length(a.name) >= 2 AND char_length(b.name) >= 2
    AND abs(char_length(a.name) - char_length(b.name)) <= 1
    AND levenshtein(a.name, b.name) = 1
)
SELECT kind, a, b, rows, NULL::text AS detail FROM gtl_log
UNION ALL
SELECT '의심 · 한 글자 차이', a, b, NULL,
       a || ' ' || ca || '번(마지막 ' || to_char(la, 'YY-MM-DD') || ') / ' || b || ' ' || cb || '번(마지막 ' || to_char(lb, 'YY-MM-DD') || ')'
FROM pairs
ORDER BY 1, 2, 3;
