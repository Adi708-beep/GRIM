"""Pydantic schemas for the GRIM FastAPI service."""

from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field


class MonthlyIndexRecord(BaseModel):
    date: str | None = None
    year: int | None = None
    month: int = Field(..., ge=1, le=12)
    oni_anomaly_c: float
    roni_anomaly_c: float
    soi_3month: float


class LiveForecastRequest(BaseModel):
    query: str = Field(
        default=(
            "Capture the current date and live Pacific/global El Nino status, predict "
            "next month's ONI and phase, and explain India monsoon implications and caveats."
        )
    )
    use_llm: bool = True


class HistoryPredictRequest(BaseModel):
    history: list[MonthlyIndexRecord] = Field(..., min_length=13)
    use_llm: bool = False
    question: str = Field(
        default="Explain this custom 13-month ENSO forecast and its implications for India."
    )


class ReplayRequest(BaseModel):
    origin_date: str = Field(..., description="YYYY-MM-DD origin date present in enso_cleaned.csv")


class AssistantChatRequest(BaseModel):
    question: str = Field(..., min_length=2)
    use_live_tools: bool = True
    context: dict[str, Any] | None = None


class PipelineRunRequest(BaseModel):
    query: str = Field(
        default=(
            "Capture the current date and live Pacific/global El Nino status, predict "
            "next month's ONI and phase, and explain India monsoon implications and caveats."
        )
    )
    use_llm: bool = True
