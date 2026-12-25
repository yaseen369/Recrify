"""Reads text from scanned CVs: image-only PDFs and photos of a CV (English and Arabic).

Uses Tesseract (free, runs on the server; installed in the Dockerfile) through pytesseract,
and PyMuPDF to turn PDF pages into images. If either is missing, OCR is simply reported as off.
"""
import io
import logging
import os
import shutil

log = logging.getLogger("recrify.ocr")

MAX_PAGES = int(os.getenv("OCR_MAX_PAGES", "4"))
LANGS = os.getenv("OCR_LANGS", "eng+ara")
IMAGE_TYPES = ("png", "jpg", "jpeg", "webp")

try:
    import pymupdf as fitz  # PyMuPDF
except Exception:  # pragma: no cover
    fitz = None
try:
    import pytesseract
    from PIL import Image, ImageOps
except Exception:  # pragma: no cover
    pytesseract = None


def available() -> bool:
    return bool(pytesseract and fitz and shutil.which("tesseract"))


def _langs() -> str:
    """Only ask for the languages that are installed, so a missing Arabic pack doesn't stop English."""
    try:
        have = set(pytesseract.get_languages(config=""))
        wanted = [l for l in LANGS.split("+") if l in have]
        return "+".join(wanted) or "eng"
    except Exception:
        return "eng"


def _read_image(img) -> str:
    img = ImageOps.exif_transpose(img).convert("L")
    # Small photos read better a little larger.
    if img.width < 1400:
        scale = 1400 / max(1, img.width)
        img = img.resize((int(img.width * scale), int(img.height * scale)))
    return pytesseract.image_to_string(img, lang=_langs(), config="--psm 3")


def image_bytes_to_text(data: bytes) -> str:
    if not available():
        return ""
    try:
        return _read_image(Image.open(io.BytesIO(data)))
    except Exception as e:
        log.warning("OCR of an image failed: %s", e)
        return ""


def pdf_to_text(path: str) -> str:
    """Renders the first pages of a PDF and reads them. Returns "" when OCR is off or finds nothing."""
    if not available():
        return ""
    out = []
    try:
        with fitz.open(path) as doc:
            for i, page in enumerate(doc):
                if i >= MAX_PAGES:
                    break
                pix = page.get_pixmap(dpi=220)
                img = Image.open(io.BytesIO(pix.tobytes("png")))
                out.append(_read_image(img))
    except Exception as e:
        log.warning("OCR of a PDF failed: %s", e)
    return "\n".join(t for t in out if t.strip())
