from fastapi import APIRouter

from app.schemas.contact_extraction import (
    CourseContactExtractionRequest,
    CourseContactExtractionResponse,
)
from app.services.course_contact_extraction_service import CourseContactExtractionService


router = APIRouter()
course_contact_extraction_service = CourseContactExtractionService()


@router.post("/course-contact", response_model=CourseContactExtractionResponse)
def extract_course_contact(
    request: CourseContactExtractionRequest,
):
    return course_contact_extraction_service.extract(request)
