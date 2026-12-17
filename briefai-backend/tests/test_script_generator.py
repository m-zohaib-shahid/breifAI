"""Unit tests for P6 LLMScriptGenerator target-language prompts and fallback."""

import json
import uuid

import httpx
import pytest
import respx

from briefai.providers.script_generator import (
    LLMScriptGenerator,
    OllamaHttpLLMClient,
    ScriptGenerationRequest,
    StoryInput,
)


class _RecordingLLMClient:
    """Mock LLM client returning target-language JSON script and recording prompts."""

    def __init__(self, response_text: str) -> None:
        self.prompts: list[str] = []
        self.response_text = response_text

    async def generate(self, prompt: str) -> str:
        self.prompts.append(prompt)
        return self.response_text


class _FailingForUrduLLMClient:
    """Mock LLM client failing on Urdu prompt to test English fallback."""

    def __init__(self) -> None:
        self.prompts: list[str] = []

    async def generate(self, prompt: str) -> str:
        self.prompts.append(prompt)
        if "Urdu" in prompt:
            raise RuntimeError("Local Ollama Urdu model unavailable")
        return json.dumps(
            {
                "title": "Fallback English Morning Briefing",
                "summary": "Delivered reliably in English.",
                "chapters": [
                    {
                        "section": "tech",
                        "title": "FastAPI Release",
                        "script_text": "FastAPI 0.115 brings strict async typing.",
                    }
                ],
            }
        )


@pytest.mark.asyncio
async def test_script_generator_instructs_urdu_and_latin_tech_terms() -> None:
    """Prompt demands target-language generation with Latin technical terms."""
    urdu_json = json.dumps(
        {
            "title": "صبح بخیر بریفنگ",
            "summary": "آج کی ٹیک خبریں",
            "chapters": [
                {
                    "section": "tech",
                    "title": "FastAPI اپڈیٹ",
                    "script_text": (
                        "صبح بخیر! آج FastAPI اور PostgreSQL کی نئی "
                        "اپڈیٹ جاری ہوئی ہے\u06d4"
                    ),
                }
            ],
        },
        ensure_ascii=False,
    )
    client = _RecordingLLMClient(urdu_json)
    generator = LLMScriptGenerator(llm_client=client)

    req = ScriptGenerationRequest(
        stories=[
            StoryInput(
                story_id=uuid.uuid4(),
                section="tech",
                title="FastAPI 0.115 Released",
                summary="Improved Pydantic v2 validation and async performance.",
            )
        ],
        target_language="ur",
        target_duration_seconds=180,
        user_name="Zain",
    )
    result = await generator.generate_script(req)

    assert len(client.prompts) == 1
    prompt = client.prompts[0]
    assert "Urdu" in prompt
    assert "Latin script" in prompt
    assert "FastAPI" in prompt
    assert result.language == "ur"
    assert result.used_fallback is False
    assert "FastAPI" in result.full_script


@pytest.mark.asyncio
async def test_script_generator_falls_back_to_english_on_failure() -> None:
    """Failure generating Urdu must fall back cleanly to English script."""
    client = _FailingForUrduLLMClient()
    generator = LLMScriptGenerator(llm_client=client)

    req = ScriptGenerationRequest(
        stories=[
            StoryInput(
                section="tech",
                title="FastAPI Async Improvements",
                summary="Lower latency for API pipelines.",
            )
        ],
        target_language="ur",
        target_duration_seconds=180,
        user_name="Amina",
    )
    result = await generator.generate_script(req)

    assert result.language == "en"
    assert result.used_fallback is True
    assert result.fallback_reason is not None
    assert "Urdu" in result.fallback_reason
    assert "FastAPI" in result.full_script
    assert len(client.prompts) == 2


@pytest.mark.asyncio
async def test_script_generator_uses_deterministic_template_without_llm() -> None:
    """Without an LLM client, Urdu falls back cleanly to deterministic English."""
    generator = LLMScriptGenerator(llm_client=None)
    req = ScriptGenerationRequest(
        stories=[
            StoryInput(
                section="tech",
                title="Python 3.12 Performance",
                summary="Faster async execution.",
                source_name="Python Insider",
            )
        ],
        target_language="ur",
        target_duration_seconds=120,
        user_name="Sara",
    )
    result = await generator.generate_script(req)
    assert result.language == "en"
    assert result.used_fallback is True
    assert "Python Insider" in result.full_script


@pytest.mark.asyncio
@respx.mock
async def test_ollama_http_client_calls_free_local_endpoint() -> None:
    """OllamaHttpLLMClient posts prompt to /api/generate and parses text."""
    respx.post("http://localhost:11434/api/generate").mock(
        return_value=httpx.Response(
            200,
            json={"response": "Good morning! FastAPI pipelines are ready."},
        )
    )
    client = OllamaHttpLLMClient()
    assert client.timeout == 20.0
    text = await client.generate("Write a brief script")
    assert "FastAPI" in text


@pytest.mark.asyncio
@respx.mock
async def test_script_generator_falls_back_to_template_on_429_rate_limit() -> None:
    """HTTP 429 rate limit must fall back gracefully to TemplateScriptGenerator."""
    respx.post("http://localhost:11434/api/generate").mock(
        return_value=httpx.Response(429, text="Too Many Requests")
    )
    generator = LLMScriptGenerator(llm_client=OllamaHttpLLMClient(timeout=20.0))
    req = ScriptGenerationRequest(
        stories=[
            StoryInput(
                section="tech",
                title="Pydantic v2 Validation Upgrade",
                summary="Faster schema serialization for BriefAI APIs.",
                source_name="Ars Technica",
            )
        ],
        target_language="en",
        target_duration_seconds=120,
        user_name="Zain",
    )
    result = await generator.generate_script(req)

    assert result.language == "en"
    assert result.used_fallback is True
    assert result.fallback_reason is not None
    assert "429" in result.fallback_reason
    assert "Good morning, Zain..." in result.full_script
    assert "Pydantic v2 Validation Upgrade" in result.full_script


@pytest.mark.asyncio
@respx.mock
async def test_script_generator_falls_back_to_template_on_20s_timeout() -> None:
    """Timeout after 20s must fall back cleanly to TemplateScriptGenerator."""
    respx.post("http://localhost:11434/api/generate").mock(
        side_effect=httpx.ReadTimeout("Timed out waiting 20s for Ollama")
    )
    generator = LLMScriptGenerator(llm_client=OllamaHttpLLMClient(timeout=20.0))
    req = ScriptGenerationRequest(
        stories=[
            StoryInput(
                section="world",
                title="Renewable Grid Accord",
                summary="Regional energy partners finalize solar interconnect.",
            )
        ],
        target_language="ur",
        target_duration_seconds=180,
        user_name="Amina",
    )
    result = await generator.generate_script(req)

    assert result.language == "en"
    assert result.used_fallback is True
    assert result.fallback_reason is not None
    assert "timed out" in result.fallback_reason.lower()
    assert "Good morning, Amina..." in result.full_script
    assert "Renewable Grid Accord" in result.full_script


def test_script_generator_formats_natural_radio_host_cadence() -> None:
    """P6 prompt & cadence tuner add breathing pauses, commas, and em-dashes."""
    from briefai.providers.script_generator import tune_script_for_radio_cadence

    client = _RecordingLLMClient('{"title":"T","summary":"S","chapters":[]}')
    generator = LLMScriptGenerator(llm_client=client)
    req = ScriptGenerationRequest(
        stories=[
            StoryInput(
                section="ai",
                title="Open Weights Model Update: Faster Edge Inference",
                summary=(
                    "Teams across mobile devices see major latency reductions "
                    "across the stack and developers ship calmer morning audio"
                ),
            )
        ],
        target_language="en",
        user_name="Zain",
    )

    prompt = generator.build_prompt(req, "en")
    assert "EXPRESSIVE PACING & BREATHING CADENCE" in prompt
    assert "Do NOT output raw SSML/XML tags" in prompt

    tuned = tune_script_for_radio_cadence(
        "AI Update: FastAPI powers voice pipelines cleanly "
        "through every morning briefing run across servers "
        "and edge workers remain lightweight",
        language="en",
    )
    assert "AI Update — FastAPI" in tuned
    assert ", and edge workers" in tuned
    assert tuned.endswith(".")

