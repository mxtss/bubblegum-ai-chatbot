import logging

from bson import ObjectId
from bson.errors import InvalidId
from flask import Blueprint, request, jsonify, current_app
from pymongo.errors import PyMongoError
from ..extensions import get_database
from ..services.ai_service import AIProviderError
from ..services.chat_service import process_chat
from ..utils.auth import token_required
from ..utils.rate_limit import chat_rate_limiter
from ..utils.timestamp import format_timestamp

chat_bp = Blueprint("chat", __name__)
logger = logging.getLogger(__name__)


@chat_bp.get("/conversations")
@token_required
def list_conversations():
    try:
        docs = get_database(current_app).conversations.find(
            {"user_id": request.user_id}
        ).sort("updated_at", -1)
        items = [{"id": str(doc["_id"]), "title": doc.get("title", "New chat"),
                  "category": doc.get("category", "general"),
                  "updated_at": format_timestamp(doc.get("updated_at"))}
                 for doc in docs]
        return jsonify({"conversations": items})
    except PyMongoError:
        logger.exception("Database error while listing conversations")
        return jsonify({"error": "Could not load conversations"}), 503


@chat_bp.get("/conversations/<conversation_id>/messages")
@token_required
def get_messages(conversation_id):
    try:
        oid = ObjectId(conversation_id)
    except InvalidId:
        return jsonify({"error": "Invalid conversation ID"}), 400
    try:
        db = get_database(current_app)
        conversation = db.conversations.find_one({"_id": oid, "user_id": request.user_id})
        if not conversation:
            return jsonify({"error": "Conversation not found"}), 404
        messages = list(db.messages.find(
            {"conversation_id": conversation_id, "user_id": request.user_id}
        ).sort("created_at", 1))
        return jsonify({"messages": [
            {"id": str(m["_id"]), "role": m["role"], "content": m["content"],
             "created_at": format_timestamp(m.get("created_at")),
             "feedback": m.get("feedback"),
             "attachments": m.get("attachments", [])}
            for m in messages
        ]})
    except PyMongoError:
        logger.exception("Database error while loading conversation messages")
        return jsonify({"error": "Could not load messages"}), 503


@chat_bp.post("/messages/<message_id>/feedback")
@token_required
def add_feedback(message_id):
    data = request.get_json(silent=True) or {}
    rating = data.get("rating")
    if rating not in {"up", "down"}:
        return jsonify({"error": "Feedback rating must be 'up' or 'down'"}), 400

    try:
        message_oid = ObjectId(message_id)
    except InvalidId:
        return jsonify({"error": "Invalid message ID"}), 400

    try:
        result = get_database(current_app).messages.update_one(
            {"_id": message_oid, "user_id": request.user_id, "role": "assistant"},
            {"$set": {"feedback": rating}},
        )
        if result.matched_count == 0:
            return jsonify({"error": "Assistant message not found"}), 404
        return jsonify({"message_id": message_id, "rating": rating}), 200
    except PyMongoError:
        logger.exception("Database error while saving message feedback")
        return jsonify({"error": "Could not save feedback"}), 503


@chat_bp.post("/chat")
@token_required
def chat():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400
    message = str(data.get("message", "")).strip()
    conversation_id = data.get("conversation_id")
    category = data.get("category", "general")
    attachments = data.get("attachments")
    has_attachments = isinstance(attachments, list) and len(attachments) > 0
    if not message and not has_attachments:
        return jsonify({"error": "Message cannot be empty"}), 400
    if len(message) > current_app.config["MAX_MESSAGE_LENGTH"]:
        return jsonify({"error": "Message is too long (maximum 8000 characters)"}), 400
    if conversation_id is not None and (not isinstance(conversation_id, str) or len(conversation_id) > 64):
        return jsonify({"error": "Invalid conversation ID"}), 400
    if not isinstance(category, str):
        return jsonify({"error": "Invalid conversation category"}), 400
    if not chat_rate_limiter.allow(
        f"chat:{request.user_id}",
        current_app.config["CHAT_RATE_LIMIT_REQUESTS"],
        current_app.config["CHAT_RATE_LIMIT_WINDOW_SECONDS"],
    ):
        return jsonify({"error": "Too many chat requests. Please try again shortly."}), 429

    db = get_database(current_app)
    try:
        try:
            result = process_chat(request.user_id, message, conversation_id, category, attachments)
        except LookupError as exc:
            return jsonify({"error": str(exc)}), 404
        except InvalidId:
            return jsonify({"error": "Invalid conversation ID"}), 400
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        except AIProviderError as exc:
            return jsonify({"error": str(exc), "conversation_id": conversation_id}), 502
        return jsonify(result), 200
    except PyMongoError:
        logger.exception("Database error while processing chat request")
        return jsonify({"error": "Database operation failed"}), 503
