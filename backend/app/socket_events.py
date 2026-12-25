import logging
import time
from threading import Event, Lock

import jwt
from bson.errors import InvalidId
from flask import current_app, request, session
from flask_socketio import disconnect, emit
from pymongo.errors import PyMongoError

from .extensions import socketio
from .services.ai_service import AIProviderError
from .services.chat_service import ChatCancelled, process_chat
from .utils.rate_limit import chat_rate_limiter

logger = logging.getLogger(__name__)
active_requests = {}
active_requests_lock = Lock()


@socketio.on("connect")
def handle_connect(auth):
    token = auth.get("token") if isinstance(auth, dict) else None
    if not token:
        return False

    try:
        payload = jwt.decode(
            token,
            current_app.config["JWT_SECRET"],
            algorithms=["HS256"],
            options={"require": ["exp", "sub"]},
        )
        session["user_id"] = payload["sub"]
        session["expires_at"] = payload["exp"]
    except (jwt.InvalidTokenError, KeyError):
        return False


@socketio.on("chat:send")
def handle_chat_send(data):
    logger.info("CHAT EVENT RECEIVED from client %s", request.sid)
    user_id = session.get("user_id")
    if not user_id or session.get("expires_at", 0) <= time.time():
        emit("chat:error", {"error": "Your session expired. Please sign in again."})
        disconnect()
        return

    if not isinstance(data, dict):
        emit("chat:error", {"error": "Invalid message payload"})
        return

    message = str(data.get("message", "")).strip()
    conversation_id = data.get("conversation_id")
    category = data.get("category", "general")
    request_id = data.get("request_id")
    attachments = data.get("attachments")
    has_attachments = isinstance(attachments, list) and len(attachments) > 0
    if not message and not has_attachments:
        emit("chat:error", {"error": "Message cannot be empty"})
        return
    if len(message) > current_app.config["MAX_MESSAGE_LENGTH"]:
        emit("chat:error", {"error": "Message is too long"})
        return
    if not isinstance(category, str):
        emit("chat:error", {"error": "Invalid conversation category"})
        return
    if not isinstance(request_id, str) or len(request_id) > 100:
        emit("chat:error", {"error": "Invalid request ID"})
        return
    if not chat_rate_limiter.allow(
        f"chat:{user_id}",
        current_app.config["CHAT_RATE_LIMIT_REQUESTS"],
        current_app.config["CHAT_RATE_LIMIT_WINDOW_SECONDS"],
    ):
        emit("chat:error", {"error": "Too many chat requests. Please try again shortly."})
        return

    cancel_event = Event()
    with active_requests_lock:
        active_requests[(user_id, request_id)] = cancel_event

    socketio.start_background_task(
        run_chat_request,
        current_app._get_current_object(),
        user_id,
        message,
        conversation_id,
        category,
        attachments,
        request_id,
        cancel_event,
        request.sid,
    )


@socketio.on("chat:stop")
def handle_chat_stop(data):
    user_id = session.get("user_id")
    request_id = data.get("request_id") if isinstance(data, dict) else None
    if user_id and request_id:
        with active_requests_lock:
            cancel_event = active_requests.get((user_id, request_id))
        if cancel_event:
            cancel_event.set()


def run_chat_request(
    app,
    user_id,
    message,
    conversation_id,
    category,
    attachments,
    request_id,
    cancel_event,
    client_id,
):
    # Socket.IO background tasks run outside the originating request context.
    # Push an app context so services can safely read current_app.config.
    with app.app_context():
        _run_chat_request(
            user_id,
            message,
            conversation_id,
            category,
            attachments,
            request_id,
            cancel_event,
            client_id,
        )


def _run_chat_request(
    user_id,
    message,
    conversation_id,
    category,
    attachments,
    request_id,
    cancel_event,
    client_id,
):
    logger.info("CHAT PROCESSING STARTED request_id=%s", request_id)

    def emit_chunk(chunk):
        socketio.emit("chat:chunk", {"request_id": request_id, "content": chunk}, to=client_id)

    try:
        logger.info("Calling AI provider for request_id=%s", request_id)
        result = process_chat(
            user_id,
            message,
            conversation_id,
            category,
            attachments,
            on_chunk=emit_chunk,
            should_stop=cancel_event.is_set,
        )
        socketio.emit("chat:reply", {"request_id": request_id, **result}, to=client_id)
    except ChatCancelled:
        socketio.emit("chat:cancelled", {"request_id": request_id}, to=client_id)
    except LookupError as exc:
        socketio.emit("chat:error", {"request_id": request_id, "error": str(exc)}, to=client_id)
    except InvalidId:
        socketio.emit("chat:error", {"request_id": request_id, "error": "Invalid conversation ID"}, to=client_id)
    except ValueError as exc:
        socketio.emit("chat:error", {"request_id": request_id, "error": str(exc)}, to=client_id)
    except AIProviderError as exc:
        socketio.emit("chat:error", {"request_id": request_id, "error": str(exc), "conversation_id": conversation_id}, to=client_id)
    except PyMongoError:
        logger.exception("Database error while processing socket chat request")
        socketio.emit("chat:error", {"request_id": request_id, "error": "Database operation failed"}, to=client_id)
    except Exception:
        logger.exception("UNEXPECTED CHAT ERROR")
        socketio.emit(
            "chat:error",
            {"request_id": request_id, "error": "An unexpected server error occurred."},
            to=client_id,
        )
    finally:
        with active_requests_lock:
            active_requests.pop((user_id, request_id), None)
