# Recrify backend: FastAPI + WebSockets
FROM python:3.11-slim

# ffmpeg is needed by pydub for voice answers; Tesseract (English and Arabic) reads scanned CVs
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg tesseract-ocr tesseract-ocr-eng tesseract-ocr-ara \
    && rm -rf /var/lib/apt/lists/*

# Run as a non-root user (required by Hugging Face Spaces, good practice elsewhere)
RUN useradd -m -u 1000 user && mkdir -p /app && chown user /app
WORKDIR /app

COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=user . .
USER user

# Hugging Face Spaces expects port 7860; Render and others pass PORT
ENV PORT=7860
EXPOSE 7860
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*'"]
