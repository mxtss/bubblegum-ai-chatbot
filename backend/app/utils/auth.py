from functools import wraps
from datetime import datetime, timedelta, timezone
from flask import current_app, request, jsonify
import jwt


def create_token(user_id):
    expires_at = datetime.now(timezone.utc) + timedelta(
        hours=current_app.config["JWT_EXPIRES_HOURS"]
    )
    return jwt.encode(
        {"sub": str(user_id), "exp": expires_at},
        current_app.config["JWT_SECRET"],
        algorithm="HS256",
    )


def token_required(handler):
    @wraps(handler)
    def wrapper(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return jsonify({"error": "Authorization token is required"}), 401
        try:
            payload = jwt.decode(
                header.split(" ", 1)[1],
                current_app.config["JWT_SECRET"],
                algorithms=["HS256"],
                options={"require": ["exp", "sub"]},
            )
            request.user_id = payload["sub"]
        except (jwt.InvalidTokenError, KeyError):
            return jsonify({"error": "Invalid or expired token"}), 401
        return handler(*args, **kwargs)
    return wrapper
