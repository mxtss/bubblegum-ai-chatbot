from bson import ObjectId
from bson.errors import InvalidId
from flask import Blueprint, current_app, jsonify, request
from pymongo.errors import PyMongoError

from ..extensions import get_database
from ..utils.auth import token_required

admin_bp = Blueprint("admin", __name__)


@admin_bp.get("/analytics")
@token_required
def analytics():
    admin_email = current_app.config["ADMIN_EMAIL"]
    if not admin_email:
        return jsonify({"error": "Admin dashboard is not configured"}), 403

    try:
        db = get_database(current_app)
        try:
            user_id = ObjectId(request.user_id)
        except InvalidId:
            return jsonify({"error": "Admin access is required"}), 403
        user = db.users.find_one({"_id": user_id}, {"email": 1})
        if not user or user.get("email", "").lower() != admin_email:
            return jsonify({"error": "Admin access is required"}), 403

        return jsonify({
            "users": db.users.count_documents({}),
            "conversations": db.conversations.count_documents({}),
            "messages": db.messages.count_documents({}),
            "positive_feedback": db.messages.count_documents({"feedback": "up"}),
            "negative_feedback": db.messages.count_documents({"feedback": "down"}),
            "recent_conversations": [
                {
                    "title": item.get("title", "New chat"),
                    "category": item.get("category", "general"),
                    "updated_at": item.get("updated_at").isoformat() if item.get("updated_at") else None,
                }
                for item in db.conversations.find(
                    {}, {"title": 1, "category": 1, "updated_at": 1}
                ).sort("updated_at", -1).limit(10)
            ],
        })
    except PyMongoError:
        return jsonify({"error": "Could not load admin analytics"}), 503
