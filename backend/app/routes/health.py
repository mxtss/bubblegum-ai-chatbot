from flask import Blueprint, jsonify, current_app
from pymongo.errors import PyMongoError
from ..extensions import get_database

health_bp = Blueprint("health", __name__)


@health_bp.get("/health")
def health():
    database_status = "disconnected"
    try:
        get_database(current_app).command("ping")
        database_status = "connected"
    except PyMongoError:
        pass
    status_code = 200 if database_status == "connected" else 503
    status = "ok" if database_status == "connected" else "unavailable"
    return jsonify({"status": status, "database": database_status}), status_code
