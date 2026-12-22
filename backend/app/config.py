import os
from dotenv import load_dotenv

load_dotenv()


class Config:
    SECRET_KEY = os.getenv("SECRET_KEY", "development-only-change-me")
    JWT_SECRET = os.getenv("JWT_SECRET", "development-only-change-me-too")
    JWT_EXPIRES_HOURS = int(os.getenv("JWT_EXPIRES_HOURS", "24"))
    MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017/")
    MONGO_DB_NAME = os.getenv("MONGO_DB_NAME", "ai_chatbot")
    FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:3000")
    ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "").strip().lower()
    AI_PROVIDER = os.getenv("AI_PROVIDER", "ollama")
    AI_BASE_URL = os.getenv("AI_BASE_URL", "http://127.0.0.1:11434/v1")
    AI_MODEL = os.getenv("AI_MODEL", "llama3.2")
    AI_API_KEY = os.getenv("AI_API_KEY", "")
    AI_TIMEOUT_SECONDS = int(os.getenv("AI_TIMEOUT_SECONDS", "60"))
    AI_STREAM_READ_TIMEOUT_SECONDS = int(os.getenv("AI_STREAM_READ_TIMEOUT_SECONDS", "30"))
    AI_VISION_ENABLED = os.getenv("AI_VISION_ENABLED", "false").lower() == "true"
    CHAT_RATE_LIMIT_REQUESTS = int(os.getenv("CHAT_RATE_LIMIT_REQUESTS", "10"))
    CHAT_RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("CHAT_RATE_LIMIT_WINDOW_SECONDS", "60"))
    MAX_MESSAGE_LENGTH = int(os.getenv("MAX_MESSAGE_LENGTH", "8000"))
    MAX_ATTACHMENT_BYTES = int(os.getenv("MAX_ATTACHMENT_BYTES", str(8 * 1024 * 1024)))
    MAX_ATTACHMENTS_PER_MESSAGE = int(os.getenv("MAX_ATTACHMENTS_PER_MESSAGE", "3"))
    IMAGE_BASE_URL = os.getenv("IMAGE_BASE_URL", "http://127.0.0.1:8188")
    IMAGE_CHECKPOINT = os.getenv("IMAGE_CHECKPOINT", "sd_xl_base_1.0.safetensors")
    IMAGE_TIMEOUT_SECONDS = int(os.getenv("IMAGE_TIMEOUT_SECONDS", "180"))
