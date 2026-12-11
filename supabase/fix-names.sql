-- =====================================================================
-- 식당 이름 정리 (한 번 실행, 다시 실행해도 안전)
--   Supabase 대시보드 > SQL Editor 에 통째로 붙여넣고 Run.
--   맨 아래 결과 표에 바뀐 내용이 나온다. 아무것도 안 나오면 고칠 게 없는 것.
--
-- 하는 일
--   1) 이름 속 안 보이는 글자(폭 없는 공백·BOM·방향 표시·제어문자) 제거, NFC 정규화, 공백 정리
--   2) 띄어쓰기·문장부호만 다른 같은 식당은 가장 많이 쓴 표기 하나로 통일
--      (점심 후보 entries + 회식 장소 dinner_places 함께 기준)
--   3) 그렇게 해서 같은 날(회식은 같은 회식)에 같은 식당이 두 줄이 되면 하나로 합침
--      — 투표는 남는 줄로 옮기고(중복 투표는 한 번만) 빈 줄은 지움
--   4) 식당 관리(places) 키·이름에서도 안 보이는 글자 제거, 겹치면 하나만 남김
--   앱(index.html 의 cleanName/_menuKey)과 같은 기준.
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.gtl_clean(s text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT btrim(regexp_replace(
           regexp_replace(normalize(coalesce(s, ''), NFC),
             '[­؜᠎​-‏‪-‮⁠-⁤⁦-⁯﻿\u0001-\u001F\u007F]', '', 'g'),
           '[[:space:]   -     　]+', ' ', 'g'))
$$;
-- 같은 식당 판별 키: 정리한 이름에서 공백·문장부호 빼고 소문자
CREATE OR REPLACE FUNCTION pg_temp.gtl_key(s text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(nullif(lower(regexp_replace(normalize(pg_temp.gtl_clean(s), NFKC), '[[:space:][:punct:]]+', '', 'g')), ''),
                  lower(pg_temp.gtl_clean(s)))
$$;

DROP TABLE IF EXISTS pg_temp.gtl_log;
CREATE TEMP TABLE gtl_log (step text, before text, after text, rows int);

-- 표기 통일 기준: 키마다 가장 많이 쓴 (정리된) 표기, 같으면 짧은 것
DROP TABLE IF EXISTS pg_temp.gtl_canon;
CREATE TEMP TABLE gtl_canon AS
SELECT DISTINCT ON (k) k, cn AS canon
FROM (
  SELECT pg_temp.gtl_key(name) AS k, pg_temp.gtl_clean(name) AS cn, count(*) AS cnt
  FROM (SELECT name FROM public.entries UNION ALL SELECT name FROM public.dinner_places) t
  GROUP BY 1, 2
) s
ORDER BY k, cnt DESC, char_length(cn), cn;

-- 1·2) 점심 후보 이름
WITH src AS (
  SELECT e.id, e.name AS before, c.canon AS after
  FROM public.entries e JOIN gtl_canon c ON c.k = pg_temp.gtl_key(e.name)
  WHERE e.name IS DISTINCT FROM c.canon
), upd AS (
  UPDATE public.entries e SET name = src.after FROM src WHERE e.id = src.id
  RETURNING src.before, src.after
)
INSERT INTO gtl_log SELECT '점심 후보 이름', before, after, count(*) FROM upd GROUP BY before, after;

-- 1·2) 회식 장소 이름
WITH src AS (
  SELECT p.id, p.name AS before, c.canon AS after
  FROM public.dinner_places p JOIN gtl_canon c ON c.k = pg_temp.gtl_key(p.name)
  WHERE p.name IS DISTINCT FROM c.canon
), upd AS (
  UPDATE public.dinner_places p SET name = src.after FROM src WHERE p.id = src.id
  RETURNING src.before, src.after
)
INSERT INTO gtl_log SELECT '회식 장소 이름', before, after, count(*) FROM upd GROUP BY before, after;

-- 3) 같은 날 같은 식당 두 줄 → 가장 먼저 만든 줄(id 작은 것)로 합침
DROP TABLE IF EXISTS pg_temp.gtl_dup;
CREATE TEMP TABLE gtl_dup AS
SELECT id, keep FROM (
  SELECT id, min(id) OVER (PARTITION BY year, month, day, name) AS keep FROM public.entries
) x WHERE id <> keep;
INSERT INTO public.votes (entry_id, voter_id, voted_at)
  SELECT d.keep, v.voter_id, v.voted_at FROM public.votes v JOIN gtl_dup d ON d.id = v.entry_id
  ON CONFLICT (entry_id, voter_id) DO NOTHING;
UPDATE public.entries k SET memo = d.memo
  FROM (SELECT DISTINCT ON (g.keep) g.keep, e.memo FROM gtl_dup g JOIN public.entries e ON e.id = g.id
        WHERE coalesce(e.memo, '') <> '' ORDER BY g.keep, e.id) d
  WHERE k.id = d.keep AND coalesce(k.memo, '') = '';
WITH del AS (
  DELETE FROM public.entries e USING gtl_dup d WHERE e.id = d.id
  RETURNING e.year, e.month, e.day, e.name
)
INSERT INTO gtl_log SELECT '같은 날 중복 합침', year || '-' || month || '-' || day, name, count(*) FROM del GROUP BY 1, 2, 3;

DROP TABLE IF EXISTS pg_temp.gtl_ddup;
CREATE TEMP TABLE gtl_ddup AS
SELECT id, keep FROM (
  SELECT id, min(id) OVER (PARTITION BY dinner_id, name) AS keep FROM public.dinner_places
) x WHERE id <> keep;
INSERT INTO public.dinner_votes (place_id, voter_id, voted_at)
  SELECT d.keep, v.voter_id, v.voted_at FROM public.dinner_votes v JOIN gtl_ddup d ON d.id = v.place_id
  ON CONFLICT (place_id, voter_id) DO NOTHING;
WITH del AS (
  DELETE FROM public.dinner_places p USING gtl_ddup d WHERE p.id = d.id
  RETURNING p.dinner_id, p.name
)
INSERT INTO gtl_log SELECT '같은 회식 중복 합침', '회식 ' || dinner_id, name, count(*) FROM del GROUP BY 1, 2, 3;

-- 4) 식당 관리(places): 키·이름 정리. 정리한 키가 이미 있으면 가격·숨김·제외는 합치고 더러운 줄은 지움
DO $$
DECLARE r record; nk text; nn text;
BEGIN
  IF to_regclass('public.places') IS NULL THEN RETURN; END IF;
  FOR r IN SELECT * FROM public.places LOOP
    nk := regexp_replace(normalize(r.key, NFC),
            '[­؜᠎​-‏‪-‮⁠-⁤⁦-⁯﻿\u0001-\u001F\u007F[:space:] 　]', '', 'g');
    nn := coalesce((SELECT canon FROM gtl_canon WHERE k = pg_temp.gtl_key(r.name)), pg_temp.gtl_clean(r.name));
    IF nk = r.key AND nn = r.name THEN CONTINUE; END IF;
    IF nk <> r.key AND EXISTS (SELECT 1 FROM public.places WHERE key = nk) THEN
      UPDATE public.places SET price = greatest(price, r.price), hidden = hidden OR r.hidden WHERE key = nk;
      DELETE FROM public.places WHERE key = r.key;
      INSERT INTO gtl_log VALUES ('식당 관리 중복 합침', r.name, nn, 1);
    ELSE
      UPDATE public.places SET key = nk, name = nn WHERE key = r.key;
      INSERT INTO gtl_log VALUES ('식당 관리 정리', r.name, nn, 1);
    END IF;
  END LOOP;
END $$;

COMMIT;

-- 바뀐 내용 (before 와 after 가 똑같아 보이면 note 에 '안 보이는 글자 있었음' 이 뜬다)
SELECT step, before, after, rows,
       CASE WHEN before ~ '[­​-‏‪-‮⁠-⁯﻿\u0001-\u001F\u007F 　]'
            THEN '안 보이는 글자 있었음' ELSE '' END AS note
FROM gtl_log ORDER BY step, after, before;
