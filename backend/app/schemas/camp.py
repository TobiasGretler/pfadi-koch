import re
from datetime import date
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, StringConstraints, field_validator, model_validator

from app.schemas.common import Name, PositiveInt32, Text


class CampCreate(BaseModel):
    name: Name
    location: Annotated[Text, StringConstraints(strip_whitespace=True, max_length=255)] | None = (
        None
    )
    start_date: date
    end_date: date
    headcount: PositiveInt32

    @field_validator("start_date", "end_date", mode="before")
    @classmethod
    def calendar_date(cls, value: object) -> object:
        if isinstance(value, date) or (
            isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value)
        ):
            return value
        raise ValueError("Datum im Format JJJJ-MM-TT angeben")

    @model_validator(mode="after")
    def valid_dates(self) -> Self:
        if self.end_date < self.start_date:
            raise ValueError("Das Enddatum muss am oder nach dem Startdatum liegen")
        return self


class CampResponse(CampCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int
