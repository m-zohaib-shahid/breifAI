"""P6 Script Generator with Ollama LLM, 429/20s fallback, & TemplateScriptGenerator."""

import json
import re
import uuid
from collections.abc import Sequence
from typing import Protocol, runtime_checkable

import httpx
from pydantic import BaseModel, ConfigDict, Field

from briefai.core.logging import get_logger
from briefai.schemas.preferences import LANGUAGE_LABELS, SupportedLanguage

logger = get_logger("briefai.providers.script_generator")

_COLON_BRIDGE_RE = re.compile(r"(?<!\bhttp)(?<!\bhttps)(?<!\d):\s+")
_MULTISPACE_RE = re.compile(r"[ \t]{2,}")
_CLAUSE_CONJUNCTION_RE = re.compile(
    r"(\S{2,})\s+(and|while|meanwhile|however)\s+",
    flags=re.IGNORECASE,
)


def tune_script_for_radio_cadence(
    text: str,
    language: SupportedLanguage = "en",
) -> str:
    """Format spoken text with natural pauses and commas for expressive neural TTS."""
    cleaned = _MULTISPACE_RE.sub(" ", text).strip()
    if not cleaned:
        return cleaned

    # Replace abrupt headline colons (outside timestamps/URLs) with breathing em-dashes
    tuned = _COLON_BRIDGE_RE.sub(" — ", cleaned)
    tuned = tuned.replace(" - ", " — ")

    # Insert subtle breathing commas in long unpunctuated English clauses (> 16 words)
    if language == "en":
        sentences = [part.strip() for part in tuned.split(". ") if part.strip()]
        paced_sentences: list[str] = []
        for sentence in sentences:
            if len(sentence.split()) >= 14 and "," not in sentence:
                sentence = _CLAUSE_CONJUNCTION_RE.sub(r"\1, \2 ", sentence, count=1)
            paced_sentences.append(sentence)
        tuned = ". ".join(paced_sentences)

    terminal_chars = (".", "!", "?", "\u06d4", "…")
    if not tuned.endswith(terminal_chars):
        suffix = "\u06d4" if language == "ur" else "."
        tuned = f"{tuned}{suffix}"
    return tuned


class LLMRateLimitError(RuntimeError):
    """Raised when an open-source LLM provider returns HTTP 429."""


class LLMTimeoutError(RuntimeError):
    """Raised when an open-source LLM request exceeds its 20s timeout."""


class StoryInput(BaseModel):
    """Normalized story input passed into the P6 script generator."""

    model_config = ConfigDict(frozen=True)

    story_id: uuid.UUID | None = None
    section: str = Field(default="news", min_length=2, max_length=64)
    title: str = Field(..., min_length=1, max_length=512)
    summary: str = Field(..., min_length=1)
    source_name: str | None = Field(default=None, max_length=128)
    region: str = Field(default="global", min_length=2, max_length=16)


class ScriptGenerationRequest(BaseModel):
    """Validated input request for P6 script generation."""

    model_config = ConfigDict(frozen=True)

    stories: list[StoryInput] = Field(default_factory=list)
    target_language: SupportedLanguage = Field(default="en")
    target_duration_seconds: int = Field(default=300, ge=60, le=1800)
    user_name: str = Field(default="Listener", min_length=1, max_length=128)


class GeneratedChapterScript(BaseModel):
    """Single generated briefing chapter with script text and timing estimates."""

    model_config = ConfigDict(frozen=True)

    order_index: int = Field(..., ge=0)
    story_id: uuid.UUID | None = None
    section: str = Field(..., min_length=2, max_length=64)
    title: str = Field(..., min_length=1, max_length=255)
    script_text: str = Field(..., min_length=1)
    duration_seconds: int = Field(..., ge=1)
    start_seconds: int = Field(..., ge=0)
    end_seconds: int = Field(..., ge=1)


class ScriptGenerationResult(BaseModel):
    """Output of the P6 script generation stage."""

    model_config = ConfigDict(frozen=True)

    title: str = Field(..., min_length=1, max_length=255)
    summary: str = Field(..., min_length=1)
    language: SupportedLanguage
    used_fallback: bool = False
    fallback_reason: str | None = None
    chapters: list[GeneratedChapterScript]
    full_script: str = Field(..., min_length=1)


@runtime_checkable
class LLMClientProtocol(Protocol):
    """Protocol for free/open-source text generation backends (e.g., Ollama)."""

    async def generate(self, prompt: str) -> str:
        """Generate natural language text from an instruction prompt."""
        ...


@runtime_checkable
class ScriptGeneratorProvider(Protocol):
    """Protocol for Pipeline Stage P6 script generation."""

    async def generate_script(
        self,
        request: ScriptGenerationRequest,
    ) -> ScriptGenerationResult:
        """Generate a cohesive morning audio script in the requested language."""
        ...


class TemplateScriptGenerator:
    """Deterministic zero-dependency English template fallback for P6."""

    def build_script(
        self,
        request: ScriptGenerationRequest,
        *,
        used_fallback: bool = False,
        fallback_reason: str | None = None,
    ) -> ScriptGenerationResult:
        """Assemble an expressive, radio-paced English morning script."""
        stories = request.stories
        if not stories:
            intro_text = tune_script_for_radio_cadence(
                f"Good morning, {request.user_name}... Welcome back to BriefAI. "
                "Your morning wire is quiet today — giving you a calm, focused "
                "start to tackle your top priorities.",
                language="en",
            )
            duration = max(30, request.target_duration_seconds)
            chapter = GeneratedChapterScript(
                order_index=0,
                story_id=None,
                section="intro",
                title="Morning Overview",
                script_text=intro_text,
                duration_seconds=duration,
                start_seconds=0,
                end_seconds=duration,
            )
            return ScriptGenerationResult(
                title="Morning Audio Briefing",
                summary="Calm morning overview with zero urgent headlines.",
                language="en",
                used_fallback=used_fallback,
                fallback_reason=fallback_reason,
                chapters=[chapter],
                full_script=intro_text,
            )

        per_chapter = max(20, request.target_duration_seconds // len(stories))
        chapters: list[GeneratedChapterScript] = []
        cursor = 0
        for idx, story in enumerate(stories):
            prefix = (
                f"Good morning, {request.user_name}... Starting off today — "
                if idx == 0
                else "Moving to our next story — "
            )
            source_phrase = f", via {story.source_name}" if story.source_name else ""
            raw_line = f"{prefix}{story.title}{source_phrase}. {story.summary}"
            if idx == len(stories) - 1:
                raw_line = (
                    f"{raw_line} ... That's your morning brief for now, "
                    "have a focused day ahead!"
                )
            script_text = tune_script_for_radio_cadence(raw_line, language="en")
            end = cursor + per_chapter
            chapters.append(
                GeneratedChapterScript(
                    order_index=idx,
                    story_id=story.story_id,
                    section=story.section,
                    title=story.title[:255],
                    script_text=script_text,
                    duration_seconds=per_chapter,
                    start_seconds=cursor,
                    end_seconds=end,
                )
            )
            cursor = end

        full_script = "\n\n".join(ch.script_text for ch in chapters)
        return ScriptGenerationResult(
            title=f"Morning Audio Briefing: {stories[0].title[:120]}",
            summary=f"Covers {len(stories)} curated stories for {request.user_name}.",
            language="en",
            used_fallback=used_fallback,
            fallback_reason=fallback_reason,
            chapters=chapters,
            full_script=full_script,
        )

    async def generate_script(
        self,
        request: ScriptGenerationRequest,
    ) -> ScriptGenerationResult:
        """Async ScriptGeneratorProvider interface wrapping deterministic builder."""
        return self.build_script(request, used_fallback=False, fallback_reason=None)


class OllamaHttpLLMClient:
    """Free open-source LLM client backed by a local/self-hosted Ollama API."""

    def __init__(
        self,
        base_url: str = "http://localhost:11434",
        model: str = "llama3.2:3b",
        timeout: float = 20.0,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout
        self._client = client

    async def generate(self, prompt: str) -> str:
        """Call Ollama /api/generate with explicit 429 and 20s timeout handling."""
        owns_client = self._client is None
        client = (
            self._client
            if self._client is not None
            else httpx.AsyncClient(timeout=httpx.Timeout(self.timeout))
        )
        try:
            response = await client.post(
                f"{self.base_url}/api/generate",
                json={
                    "model": self.model,
                    "prompt": prompt,
                    "stream": False,
                },
                timeout=self.timeout,
            )
            if response.status_code == 429:
                raise LLMRateLimitError(
                    "Ollama rate limit reached (HTTP 429); falling back to template"
                )
            response.raise_for_status()
            payload = response.json()
            if not isinstance(payload, dict):
                raise ValueError("Unexpected non-object JSON payload from Ollama")
            raw_text = payload.get("response")
            if not isinstance(raw_text, str) or not raw_text.strip():
                raise ValueError("Ollama returned empty response text")
            return raw_text.strip()
        except httpx.TimeoutException as exc:
            raise LLMTimeoutError(
                f"Ollama request timed out after {self.timeout:.1f}s"
            ) from exc
        finally:
            if owns_client:
                await client.aclose()


class LLMScriptGenerator:
    """P6 Script Generator instructing target-language output + template fallback."""

    def __init__(
        self,
        llm_client: LLMClientProtocol | None = None,
        template_generator: TemplateScriptGenerator | None = None,
    ) -> None:
        self._llm_client = llm_client
        self._template_generator = (
            template_generator
            if template_generator is not None
            else TemplateScriptGenerator()
        )

    def build_prompt(
        self,
        request: ScriptGenerationRequest,
        language: SupportedLanguage,
    ) -> str:
        """Build radio-host prompt forcing target language & breathing cadence."""
        language_name = LANGUAGE_LABELS.get(language, "English")
        script_note = (
            "Write in warm, natural Urdu (اردو script) with gentle Urdu commas "
            "(،) and natural pauses as spoken by an expressive morning radio host."
            if language == "ur"
            else "Write in warm, conversational English with natural rhythm as "
            "spoken by an expressive morning radio host — never stiff or robotic."
        )
        approx_words = max(120, int((request.target_duration_seconds / 60) * 140))

        stories_block = "\n".join(
            f"- [{idx + 1}] ({s.section}) {s.title}: {s.summary}"
            for idx, s in enumerate(request.stories)
        )
        if not stories_block:
            stories_block = (
                "- [1] (general) No new breaking stories; "
                "deliver an upbeat morning overview."
            )

        return (
            f"You are the charismatic morning radio host for BriefAI.\n"
            f"Target Language: {language_name} ({language}).\n"
            f"Instructions:\n"
            f"1. Generate the entire spoken briefing script directly in "
            f"{language_name}.\n"
            f"2. {script_note}\n"
            f"3. EXPRESSIVE PACING & BREATHING CADENCE: Format every sentence with "
            f"natural punctuation — use breathing commas, em-dashes ( — ), and "
            f"short pauses (...) between transitions so neural TTS reads with "
            f"human cadence and warm intonation. Do NOT output raw SSML/XML tags.\n"
            f"4. CRITICAL: Keep all technical terms, software frameworks, acronyms, "
            f"and product names strictly in Latin script (for example: FastAPI, "
            f"PostgreSQL, Python, Docker, Kubernetes, Edge-TTS, AI, API) so neural "
            f"TTS pronounces them cleanly.\n"
            f"5. Target length: roughly {approx_words} words "
            f"(~{request.target_duration_seconds}s).\n"
            f"6. Greet listener '{request.user_name}' warmly and bridge each story "
            f"naturally like a live broadcast.\n"
            f"7. Return valid JSON with keys: 'title' (str), 'summary' (str), and "
            f"'chapters' (list of objects with 'section', 'title', 'script_text').\n\n"
            f"Stories to cover:\n{stories_block}"
        )

    async def generate_script(
        self,
        request: ScriptGenerationRequest,
    ) -> ScriptGenerationResult:
        """Generate script in requested language with deterministic fallback."""
        target_lang: SupportedLanguage = request.target_language
        try:
            return await self._generate_for_language(request, target_lang)
        except (LLMRateLimitError, LLMTimeoutError) as exc:
            logger.warning(
                "llm_rate_limit_or_timeout_using_template_fallback",
                requested_language=target_lang,
                error=str(exc),
            )
            return self._template_generator.build_script(
                request=request,
                used_fallback=True,
                fallback_reason=str(exc),
            )
        except Exception as exc:
            if target_lang == "en":
                logger.warning(
                    "english_script_llm_failed_using_template_fallback",
                    error=str(exc),
                )
                return self._template_generator.build_script(
                    request=request,
                    used_fallback=True,
                    fallback_reason=str(exc),
                )

            logger.warning(
                "script_generation_fallback_to_english",
                requested_language=target_lang,
                error=str(exc),
            )
            try:
                fallback_result = await self._generate_for_language(request, "en")
                return ScriptGenerationResult(
                    title=fallback_result.title,
                    summary=fallback_result.summary,
                    language="en",
                    used_fallback=True,
                    fallback_reason=str(exc),
                    chapters=fallback_result.chapters,
                    full_script=fallback_result.full_script,
                )
            except Exception as en_exc:
                logger.warning(
                    "english_fallback_llm_failed_using_template",
                    requested_language=target_lang,
                    error=str(en_exc),
                )
                return self._template_generator.build_script(
                    request=request,
                    used_fallback=True,
                    fallback_reason=f"{exc}; english_llm_error={en_exc}",
                )

    async def _generate_for_language(
        self,
        request: ScriptGenerationRequest,
        language: SupportedLanguage,
    ) -> ScriptGenerationResult:
        """Run LLM generation for a language and validate structured output."""
        if self._llm_client is None:
            if language != "en":
                raise RuntimeError(
                    f"No LLM client configured for non-English language '{language}'"
                )
            return self._template_generator.build_script(
                request=request,
                used_fallback=False,
                fallback_reason=None,
            )

        prompt = self.build_prompt(request, language)
        raw_output = await self._llm_client.generate(prompt)
        if not raw_output or not raw_output.strip():
            raise ValueError("LLM returned empty script output")

        return self._parse_llm_output(
            raw_output=raw_output,
            stories=request.stories,
            language=language,
            target_duration_seconds=request.target_duration_seconds,
        )

    def _parse_llm_output(
        self,
        raw_output: str,
        stories: Sequence[StoryInput],
        language: SupportedLanguage,
        target_duration_seconds: int,
    ) -> ScriptGenerationResult:
        """Parse JSON or plain-text LLM output into timed ScriptGenerationResult."""
        cleaned = raw_output.strip()
        if cleaned.startswith("```"):
            lines = cleaned.splitlines()
            if len(lines) >= 3:
                cleaned = "\n".join(lines[1:-1]).strip()

        chapters: list[GeneratedChapterScript] = []
        title = (
            "صبح بخیر — آپ کا آڈیو بریفنگ"
            if language == "ur"
            else "Morning Audio Briefing"
        )
        summary = (
            "آج کی اہم خبریں اور ٹیکنالوجی اپڈیٹس\u06d4"
            if language == "ur"
            else "Your personalized morning audio briefing."
        )

        parsed_json: object = None
        try:
            parsed_json = json.loads(cleaned)
        except json.JSONDecodeError:
            parsed_json = None

        if isinstance(parsed_json, dict) and isinstance(
            parsed_json.get("chapters"), list
        ):
            raw_title = parsed_json.get("title")
            if isinstance(raw_title, str) and raw_title.strip():
                title = raw_title.strip()[:255]
            raw_summary = parsed_json.get("summary")
            if isinstance(raw_summary, str) and raw_summary.strip():
                summary = raw_summary.strip()

            raw_chapters = parsed_json["chapters"]
            valid_entries: list[dict[str, str]] = []
            for entry in raw_chapters:
                if isinstance(entry, dict):
                    sec = str(entry.get("section") or "news").strip()[:64]
                    ch_title = str(
                        entry.get("title") or "Briefing Update"
                    ).strip()[:255]
                    script = str(entry.get("script_text") or "").strip()
                    if script:
                        valid_entries.append(
                            {
                                "section": sec,
                                "title": ch_title,
                                "script_text": script,
                            }
                        )
            if valid_entries:
                per_chapter = max(15, target_duration_seconds // len(valid_entries))
                cursor = 0
                for idx, item in enumerate(valid_entries):
                    story_id = stories[idx].story_id if idx < len(stories) else None
                    end = cursor + per_chapter
                    chapters.append(
                        GeneratedChapterScript(
                            order_index=idx,
                            story_id=story_id,
                            section=item["section"],
                            title=item["title"],
                            script_text=tune_script_for_radio_cadence(
                                item["script_text"],
                                language=language,
                            ),
                            duration_seconds=per_chapter,
                            start_seconds=cursor,
                            end_seconds=end,
                        )
                    )
                    cursor = end

        if not chapters:
            duration = max(30, target_duration_seconds)
            chapters = [
                GeneratedChapterScript(
                    order_index=0,
                    story_id=stories[0].story_id if stories else None,
                    section=stories[0].section if stories else "overview",
                    title=stories[0].title[:255] if stories else title,
                    script_text=tune_script_for_radio_cadence(
                        cleaned,
                        language=language,
                    ),
                    duration_seconds=duration,
                    start_seconds=0,
                    end_seconds=duration,
                )
            ]

        full_script = "\n\n".join(ch.script_text for ch in chapters)
        return ScriptGenerationResult(
            title=title,
            summary=summary,
            language=language,
            used_fallback=False,
            fallback_reason=None,
            chapters=chapters,
            full_script=full_script,
        )
