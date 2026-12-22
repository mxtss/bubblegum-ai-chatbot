import logging

from flask import Flask, jsonify
from flask_cors import CORS
from .config import Config
from .extensions import ensure_indexes, socketio
from .routes.auth import auth_bp
from .routes.admin import admin_bp
from .routes.images import images_bp
from .routes.chat import chat_bp
from .routes.health import health_bp
from . import socket_events


def create_app():
    logger = logging.getLogger(__name__)
    app = Flask(__name__)
    app.config.from_object(Config)
    CORS(app, resources={r"/api/*": {"origins": app.config["FRONTEND_ORIGIN"]}})
    socketio.init_app(app, cors_allowed_origins=[app.config["FRONTEND_ORIGIN"]])
    ensure_indexes(app, logger)

    app.register_blueprint(health_bp, url_prefix="/api")
    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(admin_bp, url_prefix="/api/admin")
    app.register_blueprint(images_bp, url_prefix="/api/images")
    app.register_blueprint(chat_bp, url_prefix="/api")

    @app.errorhandler(404)
    def not_found(_error):
        return jsonify({"error": "Route not found"}), 404

    @app.errorhandler(500)
    def internal_error(_error):
        logger.exception("Unhandled server error")
        return jsonify({"error": "Internal server error"}), 500

    @app.after_request
    def add_security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        return response

    return app
