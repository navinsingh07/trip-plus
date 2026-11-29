"""HTML sanitization, PDF text extraction (<=2 pages), and 6,000-char truncation."""

import io
import re
from bs4 import BeautifulSoup
from pypdf import PdfReader

from app.config import get_settings


def strip_html_to_text(html_content: str) -> str:
    """Strip scripts, styles, hidden elements, and normalize whitespace."""
    if not html_content:
        return ""
    soup = BeautifulSoup(html_content, "html.parser")
    for tag in soup(["script", "style", "head", "img", "svg", "noscript"]):
        tag.decompose()
    for hidden in soup.select('[style*="display:none"], [style*="display: none"]'):
        hidden.decompose()
    text = soup.get_text(separator=" ")
    return re.sub(r"\s+", " ", text).strip()


def extract_pdf_text(pdf_bytes: bytes, max_pages: int | None = None) -> str:
    """Extract text from at most the first `max_pages` pages of a PDF."""
    if not pdf_bytes:
        return ""
    settings = get_settings()
    limit = max_pages or settings.pdf_max_pages
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        chunks: list[str] = []
        for page in reader.pages[:limit]:
            extracted = page.extract_text() or ""
            if extracted.strip():
                chunks.append(extracted.strip())
        return re.sub(r"\s+", " ", " ".join(chunks)).strip()
    except Exception:
        return ""


def build_llm_envelope(
    subject: str,
    sender: str,
    email_date: str,
    plain_body: str,
    html_body: str,
    pdf_texts: list[str],
) -> str:
    """Build a token-optimized text envelope capped at 6,000 characters."""
    settings = get_settings()
    body = plain_body.strip() if len(plain_body.strip()) > 150 else strip_html_to_text(html_body)
    if not body and plain_body.strip():
        body = plain_body.strip()

    combined_pdf = "\n".join(t for t in pdf_texts if t).strip()
    envelope = (
        f"SUBJECT: {subject}\n"
        f"FROM: {sender}\n"
        f"DATE: {email_date}\n"
        f"BODY:\n{body}\n"
    )
    if combined_pdf:
        envelope += f"\nPDF_TEXT:\n{combined_pdf}\n"

    return envelope[: settings.llm_max_input_chars]
