"""P7 Speech Generator protocol and expressive free EdgeTTSProvider."""

import re
from collections.abc import AsyncIterator, Callable, Mapping
from typing import Protocol, runtime_checkable

import edge_tts
from pydantic import BaseModel, ConfigDict, Field

from briefai.core.logging import get_logger
from briefai.schemas.preferences import get_voice_prosody, normalize_voice_id

logger = get_logger("briefai.providers.tts_provider")

_BREAK_TAG_RE = re.compile(r"<break\b[^>]*/?>", flags=re.IGNORECASE)
_XML_TAG_RE = re.compile(r"</?(?:speak|voice|prosody|emphasis|p|s)\b[^>]*>", re.I)
_MULTI_SPACE_RE = re.compile(r"[ \t]{2,}")
_SENTENCE_END_CHARS = (".", "!", "?", "\u06d4", "…")


class TTSSynthesisError(RuntimeError):
    """Raised when Edge-TTS synthesis fails or returns empty audio."""


class TTSRequest(BaseModel):
    """Validated input request for expressive neural speech synthesis."""

    model_config = ConfigDict(frozen=True)

    text: str = Field(..., min_length=1)
    voice: str = Field(..., min_length=5, max_length=64)
    rate: str | None = Field(default=None, max_length=16)
    pitch: str | None = Field(default=None, max_length=16)


class TTSAudioResult(BaseModel):
    """Synthesized speech audio output with metadata."""

    model_config = ConfigDict(frozen=True)

    audio_bytes: bytes = Field(..., min_length=1)
    content_type: str = Field(default="audio/mpeg")
    voice: str
    duration_seconds: int = Field(..., ge=1)


@runtime_checkable
class EdgeCommunicateProtocol(Protocol):
    """Typed wrapper matching edge_tts.Communicate streaming interface."""

    def stream(self) -> AsyncIterator[Mapping[str, object]]:
        """Yield audio and metadata chunks from Edge-TTS."""
        ...


CommunicateFactory = Callable[[str, str, str, str], EdgeCommunicateProtocol]


@runtime_checkable
class TTSProvider(Protocol):
    """Protocol for Pipeline Stage P7 neural text-to-speech synthesis."""

    async def synthesize(self, request: TTSRequest) -> TTSAudioResult:
        """Synthesize spoken audio bytes using the dynamically specified voice."""
        ...


def format_speech_text_for_tts(text: str) -> str:
    """Tune text punctuation & pauses so Edge-TTS avoids literal XML & flat pacing."""
    cleaned = _BREAK_TAG_RE.sub("... ", text)
    cleaned = _XML_TAG_RE.sub("", cleaned)

    paragraphs: list[str] = []
    for raw_para in re.split(r"\n{2,}", cleaned.strip()):
        lines = [line.strip() for line in raw_para.splitlines() if line.strip()]
        if not lines:
            continue
        joined = " ".join(lines)
        joined = _MULTI_SPACE_RE.sub(" ", joined).strip()
        if not joined:
            continue
        if not joined.endswith(_SENTENCE_END_CHARS):
            joined = f"{joined}."
        paragraphs.append(joined)

    if not paragraphs:
        fallback = _MULTI_SPACE_RE.sub(" ", cleaned).strip()
        return fallback or text.strip()

    # Use ellipses between chapters/paragraphs to prompt natural neural breath pauses
    formatted_parts: list[str] = []
    for idx, para in enumerate(paragraphs):
        if idx < len(paragraphs) - 1 and not para.endswith(("...", "…")):
            if para.endswith("."):
                formatted_parts.append(f"{para[:-1]}...")
            else:
                formatted_parts.append(f"{para} ...")
        else:
            formatted_parts.append(para)

    return "\n\n".join(formatted_parts)


def _default_communicate_factory(
    text: str,
    voice: str,
    rate: str,
    pitch: str,
) -> EdgeCommunicateProtocol:
    """Create a real edge_tts.Communicate instance without hardcoded voice defaults."""
    communicator: EdgeCommunicateProtocol = edge_tts.Communicate(
        text=text,
        voice=voice,
        rate=rate,
        pitch=pitch,
    )
    return communicator


class EdgeTTSProvider:
    """Free expressive neural speech generator backed by Microsoft Edge-TTS."""

    def __init__(
        self,
        communicate_factory: CommunicateFactory | None = None,
    ) -> None:
        self._communicate_factory = (
            communicate_factory
            if communicate_factory is not None
            else _default_communicate_factory
        )

    async def synthesize(self, request: TTSRequest) -> TTSAudioResult:
        """Synthesize speech using the selected voice and tuned host prosody."""
        raw_voice = request.voice.strip()
        if not raw_voice:
            raise ValueError("Voice parameter must be a non-empty neural voice string")

        voice = normalize_voice_id(raw_voice)
        prosody = get_voice_prosody(voice)
        rate = request.rate if request.rate is not None else prosody.rate
        pitch = request.pitch if request.pitch is not None else prosody.pitch
        spoken_text = format_speech_text_for_tts(request.text)

        logger.info(
            "tts_synthesis_started",
            voice=voice,
            text_length=len(spoken_text),
            rate=rate,
            pitch=pitch,
        )

        communicator = self._communicate_factory(
            spoken_text,
            voice,
            rate,
            pitch,
        )

        chunks: list[bytes] = []
        async for chunk in communicator.stream():
            if chunk.get("type") == "audio":
                data = chunk.get("data")
                if isinstance(data, (bytes, bytearray)):
                    chunks.append(bytes(data))

        audio_bytes = b"".join(chunks)
        if not audio_bytes:
            raise TTSSynthesisError(
                f"Edge-TTS produced empty audio stream for voice '{voice}'"
            )

        # Estimate duration (~145 conversational words per minute)
        word_count = max(1, len(spoken_text.split()))
        estimated_seconds = max(1, round(word_count / 2.4))

        logger.info(
            "tts_synthesis_completed",
            voice=voice,
            audio_bytes=len(audio_bytes),
            duration_seconds=estimated_seconds,
        )

        return TTSAudioResult(
            audio_bytes=audio_bytes,
            content_type="audio/mpeg",
            voice=voice,
            duration_seconds=estimated_seconds,
        )
