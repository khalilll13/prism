"""Prism ML service: the five screening models behind a small HTTP API.

Run:  uvicorn app.main:app --port 8000   (from the ml-service folder)
"""
from typing import Any, Literal

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from .documents.export import build_pdf
from .documents.extract import read_document
from .fields import InputError
from .predict import describe_models, load_models, predict

app = FastAPI(title="Prism ML service", version="1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
MODELS = load_models()


class PredictRequest(BaseModel):
    values: dict[str, Any] = {}
    sex: Literal["female", "male"]


@app.get("/health")
def health():
    return {"status": "ok", "models": list(MODELS)}


@app.get("/models")
def models():
    return describe_models(MODELS)


@app.post("/predict/{disease}")
def predict_disease(disease: str, request: PredictRequest):
    if disease not in MODELS:
        raise HTTPException(404, {"message": f"Unknown disease: {disease}. Use one of {', '.join(MODELS)}."})
    try:
        return predict(MODELS, disease, request.values, request.sex)
    except InputError as error:
        raise HTTPException(422, {"message": error.message, "fields": error.fields})


class ExportRequest(BaseModel):
    patient: dict[str, Any]
    visit: dict[str, Any]           # {"date": ..., "gpName": ...}
    values: dict[str, Any]          # {key: {"value": ..., "measuredAt": ...}}
    screenings: list[dict[str, Any]] = []
    documentId: str
    exportedBy: str


@app.post("/documents/export")
def export_document(request: ExportRequest):
    """The visit summary as a PDF, with its data attached and in a QR code."""
    pdf = build_pdf(request.patient, request.visit, request.values, request.screenings, request.documentId, request.exportedBy)
    return Response(pdf, media_type="application/pdf")


MAX_UPLOAD = 15 * 1024 * 1024


@app.post("/ocr/extract")
async def extract(file: UploadFile = File(...)):
    """Values found in a document, for the GP to review. The file is read in memory and not kept."""
    content = await file.read()
    if len(content) > MAX_UPLOAD:
        raise HTTPException(413, {"message": "The file is larger than 15 MB."})
    try:
        return read_document(content, file.filename or "", file.content_type or "")
    except ValueError as error:
        raise HTTPException(422, {"message": str(error)})
    finally:
        del content
