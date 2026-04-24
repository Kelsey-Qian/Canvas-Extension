from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import text
import uvicorn
import os
import logging

from app.database import get_db, engine
from app.api.routes.chat import router as chat_router
from app.api.routes.contact_extraction import router as contact_extraction_router
from app.api.routes.piazza_folder_selection import (
    router as piazza_folder_selection_router,
)
from app.core.config import settings
from app.llm.phi_middleware import anonymize_for_llm

logger = logging.getLogger(__name__)

# Initialize LangSmith tracing
if settings.langsmith_tracing and settings.langsmith_tracing.lower() == "true":
    if settings.langsmith_api_key:
        os.environ["LANGCHAIN_TRACING_V2"] = "true"
        os.environ["LANGCHAIN_API_KEY"] = settings.langsmith_api_key
        if settings.langsmith_project:
            os.environ["LANGCHAIN_PROJECT"] = settings.langsmith_project
        print(f"LangSmith tracing enabled for project: {settings.langsmith_project}")
    else:
        print("Warning: LANGSMITH_TRACING is enabled but LANGSMITH_API_KEY is not set")
else:
    print("LangSmith tracing is disabled")

app = FastAPI(
    title="LLM Chatbot Service",
    description="FastAPI service for LLM chatbot functionality",
    version="1.0.0"
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(chat_router, prefix="/chat", tags=["chat"])
app.include_router(contact_extraction_router, prefix="/extract", tags=["extract"])
app.include_router(piazza_folder_selection_router, prefix="/chat", tags=["chat"])

@app.get("/")
async def root():
    return {
        "message": "LLM Chatbot Service is running",
        "status": "healthy"
    }

@app.get("/health")
async def health_check():
    return {"status": "ok"}

@app.on_event("startup")
async def warm_phi_anonymizer():
    try:
        anonymize_for_llm(
            "Warmup request for Presidio. Contact student@example.com on 2026-04-24."
        )
        logger.info("PHI anonymizer warm-up complete")
    except Exception:
        logger.exception("PHI anonymizer warm-up failed")
        raise

@app.get("/db/test")
async def test_database_connection(db: Session = Depends(get_db)):
    try:
        result = db.execute(text("SELECT 1"))
        db.commit()
        return {
            "status": "success",
            "message": "Database connection is working",
            "database": "MySQL"
        }
    except Exception as e:
        return {
            "status": "error",
            "message": f"Database connection failed: {str(e)}"
        }

@app.get("/db/info")
async def database_info(db: Session = Depends(get_db)):
    try:
        result = db.execute(text("SELECT VERSION()"))
        version = result.scalar()

        result = db.execute(text("SELECT DATABASE()"))
        database_name = result.scalar()

        return {
            "status": "success",
            "mysql_version": version,
            "database_name": database_name
        }
    except Exception as e:
        return {
            "status": "error",
            "message": f"Failed to get database info: {str(e)}"
        }

if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=8001, reload=True)
