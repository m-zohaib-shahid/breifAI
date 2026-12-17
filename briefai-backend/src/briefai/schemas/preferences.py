"""Pydantic v2 schemas and catalog for language, voice preview, and region."""

import uuid
from datetime import datetime
from typing import Final, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

SupportedLanguage = Literal["en", "ur"]
SupportedRegion = Literal["global", "us", "pk"]

LANGUAGE_LABELS: Final[dict[str, str]] = {
    "en": "English",
    "ur": "Urdu",
}

REGION_LABELS: Final[dict[str, str]] = {
    "global": "Global",
    "us": "United States",
    "pk": "Pakistan",
}


class VoicePersonaRead(BaseModel):
    """Metadata describing an available free Edge-TTS neural voice persona."""

    model_config = ConfigDict(frozen=True)

    voice_id: str = Field(..., min_length=5, max_length=64)
    display_name: str = Field(..., min_length=2, max_length=64)
    language: SupportedLanguage
    locale: str = Field(..., min_length=2, max_length=16)
    gender: Literal["Male", "Female"]
    style: str = Field(..., min_length=2, max_length=64)
    preview_url: str = Field(..., min_length=10, max_length=128)


class VoiceProsodyProfile(BaseModel):
    """Tuned Edge-TTS pacing and pitch defaults for natural radio-host cadence."""

    model_config = ConfigDict(frozen=True)

    rate: str = Field(..., max_length=16)
    pitch: str = Field(..., max_length=16)


VOICE_CATALOG: Final[tuple[VoicePersonaRead, ...]] = (
    VoicePersonaRead(
        voice_id="en-US-AndrewMultilingualNeural",
        display_name="Andrew Multilingual",
        language="en",
        locale="en-US",
        gender="Male",
        style="Warm & Expressive Radio Host",
        preview_url="/v1/preferences/voices/en-US-AndrewMultilingualNeural/preview",
    ),
    VoicePersonaRead(
        voice_id="en-US-AvaMultilingualNeural",
        display_name="Ava Multilingual",
        language="en",
        locale="en-US",
        gender="Female",
        style="Bright, Conversational Anchor",
        preview_url="/v1/preferences/voices/en-US-AvaMultilingualNeural/preview",
    ),
    VoicePersonaRead(
        voice_id="en-US-BrianMultilingualNeural",
        display_name="Brian Multilingual",
        language="en",
        locale="en-US",
        gender="Male",
        style="Deep, Authoritative Narrator",
        preview_url="/v1/preferences/voices/en-US-BrianMultilingualNeural/preview",
    ),
    VoicePersonaRead(
        voice_id="en-US-EmmaMultilingualNeural",
        display_name="Emma Multilingual",
        language="en",
        locale="en-US",
        gender="Female",
        style="Natural Morning Co-Host",
        preview_url="/v1/preferences/voices/en-US-EmmaMultilingualNeural/preview",
    ),
    VoicePersonaRead(
        voice_id="ur-PK-AsadNeural",
        display_name="Asad",
        language="ur",
        locale="ur-PK",
        gender="Male",
        style="Expressive Studio Anchor",
        preview_url="/v1/preferences/voices/ur-PK-AsadNeural/preview",
    ),
    VoicePersonaRead(
        voice_id="ur-PK-UzmaNeural",
        display_name="Uzma",
        language="ur",
        locale="ur-PK",
        gender="Female",
        style="Warm & Natural Storyteller",
        preview_url="/v1/preferences/voices/ur-PK-UzmaNeural/preview",
    ),
    VoicePersonaRead(
        voice_id="ur-IN-SalmanNeural",
        display_name="Salman",
        language="ur",
        locale="ur-IN",
        gender="Male",
        style="Calm Broadcast Anchor",
        preview_url="/v1/preferences/voices/ur-IN-SalmanNeural/preview",
    ),
    VoicePersonaRead(
        voice_id="ur-IN-GulNeural",
        display_name="Gul",
        language="ur",
        locale="ur-IN",
        gender="Female",
        style="Gentle Morning Host",
        preview_url="/v1/preferences/voices/ur-IN-GulNeural/preview",
    ),
)

DEFAULT_VOICE_BY_LANGUAGE: Final[dict[str, str]] = {
    "en": "en-US-AndrewMultilingualNeural",
    "ur": "ur-PK-AsadNeural",
}

LEGACY_VOICE_ALIASES: Final[dict[str, str]] = {
    "en-US-AndrewNeural": "en-US-AndrewMultilingualNeural",
    "en-US-JennyNeural": "en-US-AvaMultilingualNeural",
    "en-US-ChristopherNeural": "en-US-BrianMultilingualNeural",
    "en-US-AriaNeural": "en-US-EmmaMultilingualNeural",
}

DEFAULT_RADIO_PROSODY: Final[VoiceProsodyProfile] = VoiceProsodyProfile(
    rate="-3%",
    pitch="-1Hz",
)

VOICE_PROSODY_PROFILES: Final[dict[str, VoiceProsodyProfile]] = {
    "en-US-AndrewMultilingualNeural": VoiceProsodyProfile(rate="-3%", pitch="-1Hz"),
    "en-US-AvaMultilingualNeural": VoiceProsodyProfile(rate="-2%", pitch="+0Hz"),
    "en-US-BrianMultilingualNeural": VoiceProsodyProfile(rate="-4%", pitch="-2Hz"),
    "en-US-EmmaMultilingualNeural": VoiceProsodyProfile(rate="-2%", pitch="+0Hz"),
    "ur-PK-AsadNeural": VoiceProsodyProfile(rate="-4%", pitch="-1Hz"),
    "ur-PK-UzmaNeural": VoiceProsodyProfile(rate="-3%", pitch="+0Hz"),
    "ur-IN-SalmanNeural": VoiceProsodyProfile(rate="-4%", pitch="-1Hz"),
    "ur-IN-GulNeural": VoiceProsodyProfile(rate="-3%", pitch="+0Hz"),
}

VOICES_BY_ID: Final[dict[str, VoicePersonaRead]] = {
    persona.voice_id: persona for persona in VOICE_CATALOG
}


def normalize_voice_id(voice_id: str) -> str:
    """Resolve legacy neural voice identifiers to their upgraded Multilingual IDs."""
    cleaned = voice_id.strip()
    return LEGACY_VOICE_ALIASES.get(cleaned, cleaned)


def get_voice_prosody(voice_id: str) -> VoiceProsodyProfile:
    """Return expressive broadcast pacing (rate/pitch) tuned for a neural voice."""
    canonical = normalize_voice_id(voice_id)
    return VOICE_PROSODY_PROFILES.get(canonical, DEFAULT_RADIO_PROSODY)


def get_default_voice_for_language(language: SupportedLanguage) -> str:
    """Return the default free Edge-TTS neural voice for a supported language."""
    return DEFAULT_VOICE_BY_LANGUAGE[language]


class PreferenceUpdate(BaseModel):
    """Validated payload for updating language, voice, region, and schedule."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    language: SupportedLanguage = Field(
        default="en",
        description="Preferred briefing language ISO code ('en' or 'ur')",
    )
    voice: str = Field(
        default="en-US-AndrewMultilingualNeural",
        min_length=5,
        max_length=64,
        description="Selected Edge-TTS neural voice identifier",
    )
    country_code: SupportedRegion = Field(
        default="global",
        description="Preferred news region filter ('global', 'us', or 'pk')",
    )
    wake_time: str = Field(
        default="06:30",
        pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$",
        description="24-hour wake delivery time (HH:MM)",
    )
    target_duration_seconds: int = Field(
        default=300,
        ge=60,
        le=1800,
        description="Target briefing length in seconds (60 to 1800)",
    )
    playback_speed: float = Field(
        default=1.0,
        ge=0.5,
        le=2.5,
        description="Default audio playback speed multiplier",
    )
    topics_csv: str = Field(
        default="weather,tech,world,calendar,markets",
        min_length=1,
        max_length=255,
        description="Comma-separated list of enabled morning topics",
    )

    @model_validator(mode="after")
    def validate_voice_matches_language(self) -> "PreferenceUpdate":
        """Normalize legacy IDs and verify selected voice matches language."""
        canonical_voice = normalize_voice_id(self.voice)
        if canonical_voice != self.voice:
            object.__setattr__(self, "voice", canonical_voice)
        persona = VOICES_BY_ID.get(canonical_voice)
        if persona is None:
            allowed = ", ".join(sorted(VOICES_BY_ID.keys()))
            msg = f"Unsupported voice '{self.voice}'. Allowed voices: {allowed}"
            raise ValueError(msg)
        if persona.language != self.language:
            msg = (
                f"Voice '{self.voice}' belongs to language '{persona.language}', "
                f"which does not match selected language '{self.language}'"
            )
            raise ValueError(msg)
        return self


class PreferenceRead(BaseModel):
    """Validated response schema representing a user's saved preferences."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    id: uuid.UUID
    profile_id: uuid.UUID
    language: SupportedLanguage
    voice: str
    country_code: SupportedRegion
    wake_time: str
    target_duration_seconds: int
    playback_speed: float
    topics_csv: str
    updated_at: datetime


class PreferenceCatalogResponse(BaseModel):
    """Supported languages, regions, and neural voice personas response schema."""

    model_config = ConfigDict(frozen=True)

    languages: dict[str, str]
    regions: dict[str, str]
    voices: list[VoicePersonaRead]
