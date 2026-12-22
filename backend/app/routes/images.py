from flask import Blueprint, current_app, jsonify, request

from ..services.image_service import ImageProviderError, generate_image
from ..utils.auth import token_required

images_bp = Blueprint("images", __name__)


@images_bp.post("/generate")
@token_required
def generate():
    data = request.get_json(silent=True) or {}
    prompt = str(data.get("prompt", "")).strip()
    if not prompt:
        return jsonify({"error": "Image prompt cannot be empty"}), 400
    if len(prompt) > 2000:
        return jsonify({"error": "Image prompt is too long"}), 400

    try:
        return jsonify({"image": generate_image(prompt)}), 200
    except ImageProviderError as exc:
        return jsonify({"error": str(exc)}), 503
