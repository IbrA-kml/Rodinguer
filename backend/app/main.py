import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.demo import router as demo_router
from app.api.rapid import router as rapid_router
from app.api.tires import router as tires_router

app = FastAPI(title="Rodi Vision - Tire AI", version="0.1.0")
# Frontend dev servers (Vite) and the demo device; override with CORS_ORIGINS="a,b"
_origins = os.environ.get(
    "CORS_ORIGINS", "http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174"
).split(",")
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in _origins if o.strip()],
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(tires_router)
app.include_router(rapid_router)
app.include_router(demo_router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
