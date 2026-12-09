FROM python:3.13-slim-bookworm

# libgomp1: LightGBM and CatBoost. tesseract-ocr (English, French): reads photos and scans.
# libgl1, libglib2.0-0: OpenCV, which finds the QR code on a photo of a Prism page.
RUN apt-get update && apt-get install -y --no-install-recommends \
        libgomp1 tesseract-ocr tesseract-ocr-eng tesseract-ocr-fra libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /service
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY data ./data
COPY train ./train
COPY models ./models
COPY app ./app
COPY samples ./samples
COPY tests ./tests

# The trained models are committed in models/. To retrain them in the build instead:
#   docker build --build-arg RETRAIN=1 .
ARG RETRAIN=0
RUN if [ "$RETRAIN" = "1" ]; then cd train && python train_all.py; fi

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
