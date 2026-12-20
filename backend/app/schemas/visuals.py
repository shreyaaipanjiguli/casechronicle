"""Pydantic schemas for Swimlane Overview, Activity Heatmap, Connection Graph, and Story View."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


GroupByMode = Literal["user", "ip", "device", "source"]


class SwimlaneEventPoint(BaseModel):
    """Compact event representation for the visual swimlane timeline."""

    id: uuid.UUID
    lane_key: str
    evidence_file_id: uuid.UUID
    source_filename: str
    record_index: int
    normalized_timestamp_utc: datetime
    raw_timestamp: str | None
    event_type: str | None
    actor_identifier: str | None
    source_ip: str | None
    device_identifier: str | None
    transaction_id: str | None
    summary: str | None
    duplicate_group_id: str | None
    is_cross_source: bool = False


class SwimlaneLane(BaseModel):
    """Single horizontal swimlane grouped by user, IP, device, or source file."""

    lane_key: str
    lane_label: str
    event_count: int
    events: list[SwimlaneEventPoint]


class QuietGapSpan(BaseModel):
    """Significant quiet gap between consecutive valid events on the timeline."""

    start_utc: datetime
    end_utc: datetime
    duration_minutes: int


class HeatmapCell(BaseModel):
    """Single day x hour count bucket for the activity heatmap."""

    date: str
    hour: int
    count: int


class TimelineOverviewResponse(BaseModel):
    """Visual timeline overview payload capped safely at 5,000 events."""

    case_id: uuid.UUID
    case_timezone: str
    group_by: GroupByMode
    total_events: int
    returned_events: int
    is_truncated: bool
    truncation_note: str | None = None
    earliest_utc: datetime | None = None
    latest_utc: datetime | None = None
    lanes: list[SwimlaneLane]
    quiet_gaps: list[QuietGapSpan] = Field(default_factory=list)
    heatmap: list[HeatmapCell] = Field(default_factory=list)


class GraphNode(BaseModel):
    """Identifier node in the deterministic connection graph."""

    id: uuid.UUID
    entity_type: str
    identifier_value: str
    label: str
    event_count: int
    source_file_count: int
    source_filenames: list[str] = Field(default_factory=list)
    column_bucket: Literal["left", "middle", "right"]


class GraphEdge(BaseModel):
    """Co-occurrence link between two entities appearing in the same event."""

    source_id: uuid.UUID
    target_id: uuid.UUID
    weight: int
    cross_source: bool
    event_ids: list[uuid.UUID] = Field(default_factory=list)


class ConnectionGraphResponse(BaseModel):
    """Deterministic exact-identifier graph built from Entity & EventEntity records."""

    case_id: uuid.UUID
    total_nodes: int
    returned_nodes: int
    has_more: bool
    disclaimer: str = "Connections show shared details, not proof of identity."
    nodes: list[GraphNode]
    edges: list[GraphEdge]


class StorySessionItem(BaseModel):
    """One deterministic plain-English activity session separated by >30-minute gaps."""

    account_label: str
    start_utc: datetime
    end_utc: datetime
    sentence: str
    event_ids: list[uuid.UUID]
    event_count: int
    source_filenames: list[str] = Field(default_factory=list)


class CaseStoryResponse(BaseModel):
    """Deterministic timeline narrative grouped by account without AI inference."""

    case_id: uuid.UUID
    case_timezone: str
    total_events_summarized: int
    sessions: list[StorySessionItem]
    methodology_note: str = (
        "Generated deterministically from chronological records grouped by account "
        "and split on 30-minute gaps. Neutral wording only; no intent is inferred."
    )
