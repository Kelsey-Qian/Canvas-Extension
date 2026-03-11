from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import text
import uvicorn
from app.database import get_db, engine

app = FastAPI(
    title="LLM Chatbot Service",
    description="FastAPI service for LLM chatbot functionality",
    version="1.0.0"
)

# CORS configuration for communication with Spring Boot server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Specify specific origins in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
async def root():
    return {
        "message": "LLM Chatbot Service is running",
        "status": "healthy"
    }

@app.get("/health")
async def health_check():
    return {"status": "ok"}

@app.get("/db/test")
async def test_database_connection(db: Session = Depends(get_db)):
    """Test database connection"""
    try:
        # Execute a simple query to test connection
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
    """Get database information"""
    try:
        # Get database version
        result = db.execute(text("SELECT VERSION()"))
        version = result.scalar()

        # Get current database name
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
