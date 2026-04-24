from pydantic import BaseModel, Field
from typing import Optional, List


class PiazzaFolderSelectionRequest(BaseModel):
    courseName: Optional[str] = None
    draftTitle: str
    draftBody: str
    folderOptions: List[str] = Field(default_factory=list)


class PiazzaFolderSelectionResponse(BaseModel):
    selectedIndex: Optional[int] = None
    reason: Optional[str] = None
    usedFallback: bool = False
