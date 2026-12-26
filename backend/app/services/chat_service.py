import base64
import io
import re

from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from flask import current_app
from ..extensions import get_database
from .ai_service import AIProviderError, AIResponseCancelled, generate_reply_stream

CHAT_CATEGORIES = {"general", "study", "coding", "creative"}
DATA_URL_PATTERN = re.compile(r"^data:(image/[a-z0-9.+-]+|application/pdf);base64,(.+)$", re.IGNORECASE | re.DOTALL)


class ChatCancelled(Exception):
    pass


def prepare_attachments(attachments):
    if attachments is None:
        return [], []
    if not isinstance(attachments, list):
        raise ValueError("Attachments must be a list")
    if len(attachments) > current_app.config["MAX_ATTACHMENTS_PER_MESSAGE"]:
        raise ValueError("Too many attachments")

    metadata = []
    prompt_parts = []
    for attachment in attachments:
        if not isinstance(attachment, dict):
            raise ValueError("Invalid attachment")
        name = str(attachment.get("name", "")).strip()[:120]
        data_url = attachment.get("data_url", "")
        match = DATA_URL_PATTERN.match(data_url) if isinstance(data_url, str) else None
        if not name or not match:
            raise ValueError("Attachments must be images or PDFs")

        mime_type, encoded = match.groups()
        try:
            raw_data = base64.b64decode(encoded, validate=True)
        except (ValueError, base64.binascii.Error) as exc:
            raise ValueError("Invalid attachment data") from exc
        if len(raw_data) > current_app.config["MAX_ATTACHMENT_BYTES"]:
            raise ValueError("Attachment is too large")

        metadata.append({"name": name, "type": mime_type, "size": len(raw_data)})
        if mime_type.lower() == "application/pdf":
            try:
                from pypdf import PdfReader
                reader = PdfReader(io.BytesIO(raw_data))
                extracted = "\n".join((page.extract_text() or "") for page in reader.pages)
            except Exception as exc:
                raise ValueError("Could not read PDF attachment") from exc
            prompt_parts.append(f"\n\nPDF attachment ({name}):\n{extracted[:100000]}")
        else:
            if not current_app.config["AI_VISION_ENABLED"]:
                raise ValueError(
                    "This AI model cannot analyze images. Use a vision-capable model and set AI_VISION_ENABLED=true."
                )
            prompt_parts.append({
                "type": "image_url",
                "image_url": {"url": data_url},
            })

    return metadata, prompt_parts


def process_chat(user_id, message, conversation_id=None, category="general", attachments=None, on_chunk=None, should_stop=None):
    db = get_database(current_app)

    if category not in CHAT_CATEGORIES:
        raise ValueError("Invalid conversation category")
    attachment_metadata, attachment_parts = prepare_attachments(attachments)

    if conversation_id:
        try:
            oid = ObjectId(conversation_id)
        except InvalidId:
            raise
        conversation = db.conversations.find_one({"_id": oid, "user_id": user_id})
        if not conversation:
            raise LookupError("Conversation not found")
    else:
        now = datetime.now(timezone.utc)
        result = db.conversations.insert_one({
            "user_id": user_id,
            "title": message[:48] or attachment_metadata[0]["name"],
            "category": category,
            "created_at": now,
            "updated_at": now,
        })
        conversation_id = str(result.inserted_id)

    now = datetime.now(timezone.utc)
    db.messages.insert_one({
        "conversation_id": conversation_id,
        "user_id": user_id,
        "role": "user",
        "content": message,
        "created_at": now,
        "attachments": attachment_metadata,
    })
    history = list(db.messages.find(
        {"conversation_id": conversation_id, "user_id": user_id}
    ).sort("created_at", -1).limit(12))
    history.reverse()
    system_prompt = """You are bubblegumAI, a helpful, friendly, and intelligent AI assistant.
    RESPONSE FORMATTING RULES:
    - Use clear, well-structured Markdown.
    - Use headings and bullet points when they improve readability.
    - For tables, ALWAYS put each row on a separate line.
    - Always include a Markdown separator row in tables.
    - Never compress an entire Markdown table into one line.
    - Use fenced code blocks with the correct programming language for code.
    - Preserve Unicode characters correctly, including accents, symbols and punctuation.
    - Do not replace special characters with corrupted text.
    - Keep answers natural, accurate, and easy to understand.
    """
    prompt_messages = [
        {"role": "system", "content": system_prompt},
        *[
            {"role": item["role"], "content": item["content"]}
            for item in history
        ],
    ]
    if attachment_parts:
        latest_content = [{"type": "text", "text": message}]
        for part in attachment_parts:
            if isinstance(part, dict):
                latest_content.append(part)
            else:
                latest_content[0]["text"] += part
        prompt_messages[-1]["content"] = latest_content

    reply_parts = []
    try:
        for chunk in generate_reply_stream(prompt_messages, should_stop):
            reply_parts.append(chunk)
            if on_chunk:
                on_chunk(chunk)
    except AIResponseCancelled as exc:
        raise ChatCancelled() from exc
    reply = "".join(reply_parts).strip()
    if not reply:
        raise AIProviderError("The AI provider returned an empty response.")
    assistant_time = datetime.now(timezone.utc)
    assistant_result = db.messages.insert_one({
        "conversation_id": conversation_id,
        "user_id": user_id,
        "role": "assistant",
        "content": reply,
        "created_at": assistant_time,
    })
    db.conversations.update_one(
        {"_id": ObjectId(conversation_id), "user_id": user_id},
        {"$set": {"updated_at": assistant_time}},
    )

    return {
        "conversation_id": conversation_id,
        "reply": reply,
        "message": {
            "id": str(assistant_result.inserted_id),
            "role": "assistant",
            "content": reply,
            "created_at": assistant_time.isoformat(),
        },
    }
