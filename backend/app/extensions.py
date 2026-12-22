from flask_socketio import SocketIO
from pymongo import MongoClient
from pymongo.errors import PyMongoError

socketio = SocketIO()
mongo_client = None
mongo_db = None


def get_database(app):
    global mongo_client, mongo_db
    if mongo_db is None:
        mongo_client = MongoClient(app.config["MONGO_URI"], serverSelectionTimeoutMS=3000)
        mongo_db = mongo_client[app.config["MONGO_DB_NAME"]]
    return mongo_db


def ensure_indexes(app, logger):
    try:
        db = get_database(app)
        db.users.create_index("email", unique=True)
        db.conversations.create_index([("user_id", 1), ("updated_at", -1)])
        db.messages.create_index([("conversation_id", 1), ("created_at", 1)])
        db.messages.create_index([("user_id", 1), ("conversation_id", 1), ("created_at", 1)])
    except PyMongoError:
        logger.warning("MongoDB indexes could not be verified during startup", exc_info=True)
