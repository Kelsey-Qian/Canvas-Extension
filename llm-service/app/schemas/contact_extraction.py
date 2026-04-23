from pydantic import BaseModel, Field


class PolicyDocumentInput(BaseModel):
    sourceType: str | None = None
    title: str | None = None
    contentText: str
    sourceUrl: str | None = None


class CourseContactExtractionRequest(BaseModel):
    canvasCourseId: int | None = None
    courseName: str | None = None
    documents: list[PolicyDocumentInput] = Field(default_factory=list)


class ContactPerson(BaseModel):
    name: str | None = None
    email: str | None = None


class CourseContactExtractionResponse(BaseModel):
    instructors: list[ContactPerson] = Field(default_factory=list)
    tas: list[ContactPerson] = Field(default_factory=list)
    preferredContactMethod: str | None = None
    preferredContactNotes: str | None = None
