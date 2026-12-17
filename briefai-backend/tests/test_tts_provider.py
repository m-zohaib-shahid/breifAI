"""Unit tests for EdgeTTSProvider dynamic Multilingual voices and expressive pacing."""

from collections.abc import AsyncIterator
from typing import ClassVar
from unittest.mock import patch

import pytest

from briefai.providers.tts_provider import (
    EdgeTTSProvider,
    TTSRequest,
    TTSSynthesisError,
    format_speech_text_for_tts,
)


class _FakeCommunicate:
    """Fake edge_tts.Communicate recording dynamic voice and prosody parameters."""

    calls: ClassVar[list[tuple[str, str, str, str]]] = []

    def __init__(
        self,
        text: str,
        voice: str,
        rate: str = "+0%",
        pitch: str = "+0Hz",
    ) -> None:
        self.text = text
        self.voice = voice
        self.rate = rate
        self.pitch = pitch
        _FakeCommunicate.calls.append((text, voice, rate, pitch))

    async def stream(self) -> AsyncIterator[dict[str, object]]:
        yield {"type": "WordBoundary", "offset": 0}
        yield {"type": "audio", "data": b"FAKE_MP3_HEADER_"}
        yield {"type": "audio", "data": self.voice.encode("utf-8")}


@pytest.mark.asyncio
async def test_edge_tts_provider_uses_multilingual_voices_and_tuned_prosody() -> None:
    """EdgeTTSProvider resolves Multilingual voices & natural radio-host prosody."""
    _FakeCommunicate.calls.clear()

    with patch("briefai.providers.tts_provider.edge_tts.Communicate", _FakeCommunicate):
        provider = EdgeTTSProvider()

        urdu_result = await provider.synthesize(
            TTSRequest(
                text=(
                    "صبح بخیر! آج FastAPI اور Python کے بارے میں "
                    "تازہ خبریں ہیں\u06d4"
                ),
                voice="ur-PK-AsadNeural",
            )
        )
        en_result = await provider.synthesize(
            TTSRequest(
                text="Good morning! Here are today's FastAPI updates.",
                voice="en-US-AvaMultilingualNeural",
            )
        )
        legacy_result = await provider.synthesize(
            TTSRequest(
                text="Legacy voice ID automatically upgrades cleanly",
                voice="en-US-AndrewNeural",
            )
        )

    assert len(_FakeCommunicate.calls) == 3
    assert _FakeCommunicate.calls[0][1] == "ur-PK-AsadNeural"
    assert _FakeCommunicate.calls[0][2] == "-4%"
    assert _FakeCommunicate.calls[0][3] == "-1Hz"

    assert _FakeCommunicate.calls[1][1] == "en-US-AvaMultilingualNeural"
    assert _FakeCommunicate.calls[1][2] == "-2%"
    assert _FakeCommunicate.calls[1][3] == "+0Hz"

    assert _FakeCommunicate.calls[2][1] == "en-US-AndrewMultilingualNeural"
    assert _FakeCommunicate.calls[2][2] == "-3%"
    assert _FakeCommunicate.calls[2][3] == "-1Hz"
    assert _FakeCommunicate.calls[2][0].endswith(".")

    assert urdu_result.voice == "ur-PK-AsadNeural"
    assert b"ur-PK-AsadNeural" in urdu_result.audio_bytes
    assert en_result.voice == "en-US-AvaMultilingualNeural"
    assert en_result.content_type == "audio/mpeg"
    assert legacy_result.voice == "en-US-AndrewMultilingualNeural"


def test_format_speech_text_adds_breath_pauses_and_strips_xml() -> None:
    """Speech formatter strips SSML XML tags and inserts breath pauses."""
    raw = (
        "<speak>Good morning, Alex.<break time='400ms'/>\n\n"
        "Here is today's brief</speak>"
    )
    formatted = format_speech_text_for_tts(raw)
    assert "<speak>" not in formatted
    assert "<break" not in formatted
    assert "... \n\n" in formatted or "...\n\n" in formatted
    assert formatted.endswith(".")


@pytest.mark.asyncio
async def test_edge_tts_provider_raises_on_empty_audio_stream() -> None:
    """EdgeTTSProvider raises TTSSynthesisError when stream yields no audio bytes."""

    class _EmptyCommunicate:
        def __init__(self, text: str, voice: str, rate: str, pitch: str) -> None:
            del text, voice, rate, pitch

        async def stream(self) -> AsyncIterator[dict[str, object]]:
            yield {"type": "WordBoundary", "offset": 0}

    provider = EdgeTTSProvider(
        communicate_factory=lambda t, v, r, p: _EmptyCommunicate(t, v, r, p)
    )
    with pytest.raises(TTSSynthesisError):
        await provider.synthesize(
            TTSRequest(
                text="Hello morning briefing.",
                voice="en-US-AndrewMultilingualNeural",
            )
        )
