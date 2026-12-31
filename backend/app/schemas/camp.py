import re
from datetime import date
from typing import Annotated, Literal, Self

from pydantic import (
    MISSING,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    StringConstraints,
    model_validator,
)

from app.schemas.common import Name, PositiveInt32, Text

INVALID_CAMP_DATES = "Das Enddatum muss am oder nach dem Startdatum liegen"
_Location = Annotated[Text, StringConstraints(strip_whitespace=True, max_length=255)]


def _calendar_date(value: object) -> object:
    if isinstance(value, date) or (
        isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value)
    ):
        return value
    raise ValueError("Datum im Format JJJJ-MM-TT angeben")


_CalendarDate = Annotated[date, BeforeValidator(_calendar_date)]


class CampCreate(BaseModel):
    name: Name
    location: _Location | None = None
    start_date: _CalendarDate
    end_date: _CalendarDate
    headcount: PositiveInt32

    @model_validator(mode="after")
    def valid_dates(self) -> Self:
        if self.end_date < self.start_date:
            raise ValueError(INVALID_CAMP_DATES)
        return self


class CampUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name | MISSING = MISSING
    location: _Location | None | MISSING = MISSING
    start_date: _CalendarDate | MISSING = MISSING
    end_date: _CalendarDate | MISSING = MISSING
    headcount: PositiveInt32 | MISSING = MISSING


class CampResponse(CampCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int


class CampDatesConflictDetail(BaseModel):
    code: Literal["camp_dates_conflict"]
    message: str


class CampDatesConflictResponse(BaseModel):
    detail: CampDatesConflictDetail
