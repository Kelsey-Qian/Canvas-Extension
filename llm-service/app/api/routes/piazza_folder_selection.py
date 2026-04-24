from fastapi import APIRouter

from app.schemas.piazza_folder_selection import (
    PiazzaFolderSelectionRequest,
    PiazzaFolderSelectionResponse,
)
from app.services.piazza_folder_selection_service import (
    PiazzaFolderSelectionService,
)

router = APIRouter()
piazza_folder_selection_service = PiazzaFolderSelectionService()


@router.post("/piazza-folder-selection", response_model=PiazzaFolderSelectionResponse)
def select_piazza_folder(
    request: PiazzaFolderSelectionRequest,
):
    return piazza_folder_selection_service.select_folder(request)
