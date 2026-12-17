# BriefAI Backend

Audio morning briefing app backend powered by FastAPI (Python 3.12), Pydantic v2, and Supabase.

## Architecture
- `API -> services -> repositories`
- Pipeline stages sit behind `typing.Protocol` interfaces in `providers/`
- Strict typing with `mypy --strict`
- Structured logs with `request_id`
