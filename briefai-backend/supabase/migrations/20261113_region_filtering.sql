-- Supabase PostgreSQL schema update for regional news filtering

ALTER TABLE public.profile
    ADD COLUMN IF NOT EXISTS country_code VARCHAR(16) NOT NULL DEFAULT 'global';

ALTER TABLE public.preference
    ADD COLUMN IF NOT EXISTS country_code VARCHAR(16) NOT NULL DEFAULT 'global';

ALTER TABLE public.source
    ADD COLUMN IF NOT EXISTS region VARCHAR(16) NOT NULL DEFAULT 'global';

CREATE INDEX IF NOT EXISTS idx_source_region
    ON public.source (region);

ALTER TABLE public.story
    ADD COLUMN IF NOT EXISTS region VARCHAR(16) NOT NULL DEFAULT 'global';

ALTER TABLE public.article
    ADD COLUMN IF NOT EXISTS region VARCHAR(16) NOT NULL DEFAULT 'global';
