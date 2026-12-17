-- BriefAI Supabase migration: Upgrade default neural voice models to Multilingual neural variants
ALTER TABLE IF EXISTS profile
    ALTER COLUMN voice SET DEFAULT 'en-US-AndrewMultilingualNeural';

ALTER TABLE IF EXISTS preference
    ALTER COLUMN voice SET DEFAULT 'en-US-AndrewMultilingualNeural',
    ALTER COLUMN voice_id SET DEFAULT 'en-US-AndrewMultilingualNeural';

ALTER TABLE IF EXISTS briefing
    ALTER COLUMN voice SET DEFAULT 'en-US-AndrewMultilingualNeural';

ALTER TABLE IF EXISTS audio_asset
    ALTER COLUMN voice SET DEFAULT 'en-US-AndrewMultilingualNeural';

UPDATE profile SET voice = 'en-US-AndrewMultilingualNeural' WHERE voice = 'en-US-AndrewNeural';
UPDATE preference SET voice = 'en-US-AndrewMultilingualNeural' WHERE voice = 'en-US-AndrewNeural';
UPDATE preference SET voice_id = 'en-US-AndrewMultilingualNeural' WHERE voice_id = 'en-US-AndrewNeural';
UPDATE briefing SET voice = 'en-US-AndrewMultilingualNeural' WHERE voice = 'en-US-AndrewNeural';
UPDATE audio_asset SET voice = 'en-US-AndrewMultilingualNeural' WHERE voice = 'en-US-AndrewNeural';
