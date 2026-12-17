"""Providers package exporting feed, script generator, and TTS interfaces."""

from briefai.providers.feed_provider import (
    FeedProvider,
    FetchResult,
    HttpFeedProvider,
    RawArticle,
    SourceFetchStatus,
    SourceInput,
)
from briefai.providers.script_generator import (
    GeneratedChapterScript,
    LLMClientProtocol,
    LLMRateLimitError,
    LLMScriptGenerator,
    LLMTimeoutError,
    OllamaHttpLLMClient,
    ScriptGenerationRequest,
    ScriptGenerationResult,
    ScriptGeneratorProvider,
    StoryInput,
    TemplateScriptGenerator,
)
from briefai.providers.tts_provider import (
    EdgeTTSProvider,
    TTSAudioResult,
    TTSProvider,
    TTSRequest,
    TTSSynthesisError,
)

__all__ = [
    "EdgeTTSProvider",
    "FeedProvider",
    "FetchResult",
    "GeneratedChapterScript",
    "HttpFeedProvider",
    "LLMClientProtocol",
    "LLMRateLimitError",
    "LLMScriptGenerator",
    "LLMTimeoutError",
    "OllamaHttpLLMClient",
    "RawArticle",
    "ScriptGenerationRequest",
    "ScriptGenerationResult",
    "ScriptGeneratorProvider",
    "SourceFetchStatus",
    "SourceInput",
    "StoryInput",
    "TTSAudioResult",
    "TTSProvider",
    "TTSRequest",
    "TTSSynthesisError",
    "TemplateScriptGenerator",
]
