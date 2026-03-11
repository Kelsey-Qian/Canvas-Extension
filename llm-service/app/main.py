from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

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

if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=8001, reload=True)
