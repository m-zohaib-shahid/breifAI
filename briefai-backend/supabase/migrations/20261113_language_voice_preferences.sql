-- Supabase PostgreSQL schema update for BriefAI user language & neural voice customization
-- Synced with Alembic revision 0003_language_voice_preferences

ALTER TABLE public.profile
    ADD COLUMN IF NOT EXISTS language VARCHAR(16) NOT NULL DEFAULT 'en',
    ADD COLUMN IF NOT EXISTS voice VARCHAR(64) NOT NULL DEFAULT 'en-US-AndrewNeural';

ALTER TABLE public.preference
    ADD COLUMN IF NOT EXISTS language VARCHAR(16) NOT NULL DEFAULT 'en',
    ADD COLUMN IF NOT EXISTS voice VARCHAR(64) NOT NULL DEFAULT 'en-US-AndrewNeural';

ALTER TABLE public.briefing
    ADD COLUMN IF NOT EXISTS language VARCHAR(16) NOT NULL DEFAULT 'en',
    ADD COLUMN IF NOT EXISTS voice VARCHAR(64) NOT NULL DEFAULT 'en-US-AndrewNeural',
    ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_briefing_idempotency_key'
    ) THEN
        ALTER TABLE public.briefing
            ADD CONSTRAINT uq_briefing_idempotency_key UNIQUE (idempotency_key);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_briefing_idempotency_key
    ON public.briefing (idempotency_key);

ALTER TABLE public.audio_asset
    ADD COLUMN IF NOT EXISTS language VARCHAR(16) NOT NULL DEFAULT 'en',
    ADD COLUMN IF NOT EXISTS voice VARCHAR(64) NOT NULL DEFAULT 'en-US-AndrewNeural',
    ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128);

CREATE INDEX IF NOT EXISTS idx_audio_asset_idempotency_key
    ON public.audio_asset (idempotency_key);
