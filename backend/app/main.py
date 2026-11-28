from fastapi import FastAPI

from app.api.tires import router as tires_router

app = FastAPI(title="Rodi Vision - Tire AI", version="0.1.0")
app.include_router(tires_router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
