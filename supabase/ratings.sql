-- ===========================================================
-- 먹고 난 평가 — ratings
--   식당마다 한 사람이 하나씩 '또 갈래'(good = true) / '글쎄'(false).
--   랜덤 추가에서 뽑힐 확률에 쓰인다. key 는 places.key 와 같은 규칙.
--   Supabase SQL Editor 에서 한 번 실행. 다시 실행해도 안전하고 기존 데이터는 건드리지 않는다.
--   (schema.sql 끝에도 같은 내용이 들어 있다)
-- ===========================================================
CREATE TABLE IF NOT EXISTS public.ratings (
  key         text        NOT NULL CHECK (char_length(key) >= 1 AND char_length(key) <= 40),
  voter_id    text        NOT NULL CHECK (char_length(voter_id) >= 1 AND char_length(voter_id) <= 64),
  good        boolean     NOT NULL,
  updated_at  timestamptz DEFAULT now(),
  PRIMARY KEY (key, voter_id)
);

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.ratings;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.ratings ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ratings TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "anyone reads ratings"   ON public.ratings;
DROP POLICY IF EXISTS "anyone inserts ratings" ON public.ratings;
DROP POLICY IF EXISTS "anyone updates ratings" ON public.ratings;
DROP POLICY IF EXISTS "anyone deletes ratings" ON public.ratings;

CREATE POLICY "anyone reads ratings"   ON public.ratings FOR SELECT USING (true);
CREATE POLICY "anyone inserts ratings" ON public.ratings FOR INSERT WITH CHECK (true);
CREATE POLICY "anyone updates ratings" ON public.ratings FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "anyone deletes ratings" ON public.ratings FOR DELETE USING (true);
