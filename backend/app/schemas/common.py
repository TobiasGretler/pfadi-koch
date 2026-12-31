from typing import Annotated

from pydantic import Field, StringConstraints

MAX_INT = 2_147_483_647
PositiveInt32 = Annotated[int, Field(strict=True, gt=0, le=MAX_INT)]
Text = Annotated[str, StringConstraints(pattern=r"^[^\x00]*$")]
Name = Annotated[Text, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
