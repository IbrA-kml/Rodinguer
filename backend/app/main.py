import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.api.demo import router as demo_router
from app.api.rapid import router as rapid_router
from app.api.recon import router as recon_router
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
app.include_router(recon_router)

# Timamfaya 3D viewer (timamfaya/, `vite build` -> app/demo/3d). Mounted after the /demo
# router so it never shadows its routes; skipped when the app has not been built.
_DEMO_3D = Path(__file__).resolve().parent / "demo" / "3d"
if (_DEMO_3D / "index.html").is_file():
    @app.get("/demo/3d", include_in_schema=False)
    def demo_3d_slash(request: Request) -> RedirectResponse:
        q = request.url.query
        return RedirectResponse("/demo/3d/" + (f"?{q}" if q else ""))

    class _Demo3DFiles(StaticFiles):
        """index.html must be revalidated on every load (hashed assets can be cached): without
        it phones kept showing the previous deploy."""

        async def get_response(self, path, scope):
            response = await super().get_response(path, scope)
            if path in ("", ".", "index.html") or path.endswith(".html") or path.endswith(".json"):
                response.headers["Cache-Control"] = "no-cache"
            return response

    app.mount("/demo/3d", _Demo3DFiles(directory=_DEMO_3D, html=True), name="demo-3d")


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
