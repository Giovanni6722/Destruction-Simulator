"""MongoDB connection for user accounts and recovery tokens."""

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from pymongo import ASCENDING, MongoClient

from database.user_schema import user_schema

_client = None
_users = None
_recovery_tokens = None
_recovery_rate_limits = None


def _prepare_users(db, apply_schema=True):
    """Create the users collection and its unique indexes."""
    if apply_schema and "users" not in db.list_collection_names():
        db.create_collection("users", validator=user_schema)

    users = db["users"]
    users.create_index([("username", ASCENDING)], unique=True)
    users.create_index([("email", ASCENDING)], unique=True)
    return users


def users_collection():
    """Return the users collection, connecting on first use."""
    global _client, _users

    if _users is None:
        if not settings.MONGODB_URI:
            raise ImproperlyConfigured("MONGODB_URI is not set.")

        _client = MongoClient(
            settings.MONGODB_URI,
            serverSelectionTimeoutMS=5000,
        )

        db = _client[settings.MONGODB_DB_NAME]
        _users = _prepare_users(db)

    return _users


def recovery_tokens_collection():
    """Return the collection used for password recovery tokens."""
    global _recovery_tokens

    if _recovery_tokens is None:
        db = users_collection().database
        _recovery_tokens = db["recovery_tokens"]

        # MongoDB automatically removes expired tokens.
        # Token expiration is also checked when a token is used.
        _recovery_tokens.create_index(
            "expires_at",
            expireAfterSeconds=0,
        )

        _recovery_tokens.create_index(
            [
                ("user_id", ASCENDING),
                ("purpose", ASCENDING),
            ]
        )

    return _recovery_tokens


def recovery_rate_limits_collection():
    """Return the collection used to limit recovery email requests."""
    global _recovery_rate_limits

    if _recovery_rate_limits is None:
        db = users_collection().database
        _recovery_rate_limits = db["recovery_rate_limits"]
        _recovery_rate_limits.create_index(
            "expires_at",
            expireAfterSeconds=0,
        )

    return _recovery_rate_limits


def use_test_database(db):
    """Point the accounts app at a test database."""
    global _client, _users, _recovery_tokens, _recovery_rate_limits

    _client = None
    _users = _prepare_users(db, apply_schema=False)
    _recovery_tokens = None
    _recovery_rate_limits = None