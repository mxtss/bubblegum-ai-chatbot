import logging
import re

from datetime import datetime, timezone
from flask import Blueprint, request, jsonify, current_app
from werkzeug.security import generate_password_hash, check_password_hash
from pymongo.errors import PyMongoError
from ..extensions import get_database
from ..utils.auth import create_token

auth_bp = Blueprint("auth", __name__)
logger = logging.getLogger(__name__)
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


@auth_bp.post("/register")
def register():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password", "")

    if not name or len(name) > 80 or not email or len(email) > 254 or not isinstance(password, str) or not 8 <= len(password) <= 128:
        return jsonify({"error": "Name, valid email, and password (at least 8 characters) are required"}), 400
    if not EMAIL_PATTERN.fullmatch(email):
        return jsonify({"error": "Please provide a valid email address"}), 400

    try:
        users = get_database(current_app).users
        if users.find_one({"email": email}):
            return jsonify({"error": "An account with this email already exists"}), 409
        result = users.insert_one({
            "name": name,
            "email": email,
            "password_hash": generate_password_hash(password),
            "created_at": datetime.now(timezone.utc),
        })
        user_id = str(result.inserted_id)
        return jsonify({"message": "Account created", "token": create_token(user_id),
                        "user": {"id": user_id, "name": name, "email": email}}), 201
    except PyMongoError:
        logger.exception("Database error while registering user")
        return jsonify({"error": "Database unavailable. Check your MongoDB connection."}), 503


@auth_bp.post("/login")
def login():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password", "")
    if not email or len(email) > 254 or not isinstance(password, str) or not 1 <= len(password) <= 128:
        return jsonify({"error": "Email and password are required"}), 400
    try:
        user = get_database(current_app).users.find_one({"email": email})
        if not user or not check_password_hash(user["password_hash"], password):
            return jsonify({"error": "Invalid email or password"}), 401
        user_id = str(user["_id"])
        return jsonify({"message": "Login successful", "token": create_token(user_id),
                        "user": {"id": user_id, "name": user["name"], "email": user["email"]}}), 200
    except PyMongoError:
        logger.exception("Database error while logging in user")
        return jsonify({"error": "Database unavailable. Check your MongoDB connection."}), 503
