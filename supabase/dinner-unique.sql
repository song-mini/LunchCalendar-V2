-- ===========================================================
-- 같은 날 회식이 두 개 생기지 않게 막기 (dinners 유니크 제약)
-- Supabase Dashboard -> SQL Editor -> 전체 붙여넣고 Run. 다시 실행해도 안전.
--
-- 1) 이미 같은 날 회식이 두 개 이상이면, 가장 먼저 만든 회식(id 가 가장 작은 것)만 남기고
--    나머지 회식의 장소 후보(와 투표)는 남는 회식으로 옮긴 뒤 빈 회식을 지운다.
--    남는 회식 이름이 비어 있으면 지워지는 회식의 이름을 가져온다.
-- 2) (year, month, day) 유니크 인덱스를 만든다. 이후 같은 날로 또 잡으면 저장이 거절되고,
--    앱은 "그 날엔 방금 다른 분이 회식을 잡았어요" 라고 알려준다.
-- 마지막 표에 합친 내용이 나온다 (합칠 게 없으면 빈 표).
-- ===========================================================

CREATE TEMP TABLE IF NOT EXISTS _gtl_dinner_merge (keep_id bigint, drop_id bigint, ymd text, moved_places int);
TRUNCATE _gtl_dinner_merge;

INSERT INTO _gtl_dinner_merge (keep_id, drop_id, ymd, moved_places)
SELECT k.keep_id, d.id, d.year || '-' || d.month || '-' || d.day,
       (SELECT count(*) FROM public.dinner_places p WHERE p.dinner_id = d.id)
FROM public.dinners d
JOIN (SELECT year, month, day, min(id) AS keep_id
        FROM public.dinners GROUP BY year, month, day HAVING count(*) > 1) k
  ON k.year = d.year AND k.month = d.month AND k.day = d.day
WHERE d.id <> k.keep_id;

UPDATE public.dinners kd
   SET title = dd.title
  FROM _gtl_dinner_merge m JOIN public.dinners dd ON dd.id = m.drop_id
 WHERE kd.id = m.keep_id AND coalesce(kd.title, '') = '' AND coalesce(dd.title, '') <> '';

UPDATE public.dinner_places p
   SET dinner_id = m.keep_id
  FROM _gtl_dinner_merge m
 WHERE p.dinner_id = m.drop_id;

DELETE FROM public.dinners d USING _gtl_dinner_merge m WHERE d.id = m.drop_id;

CREATE UNIQUE INDEX IF NOT EXISTS dinners_ymd_uniq ON public.dinners (year, month, day);

SELECT ymd AS "날짜", keep_id AS "남긴 회식 id", drop_id AS "합친 회식 id", moved_places AS "옮긴 장소 수"
  FROM _gtl_dinner_merge ORDER BY ymd, drop_id;
