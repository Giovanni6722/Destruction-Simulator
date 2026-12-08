"""User storage in MongoDB, with session and account recovery helpers."""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from bson import ObjectId
from bson.errors import InvalidId
from django.contrib.auth.hashers import check_password, make_password
from django.middleware.csrf import rotate_token
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from .mongo import (
    users_collection,
    recovery_tokens_collection,
    recovery_rate_limits_collection,
)

SESSION_USER_KEY = "user_id"
RESET_TOKEN_EXPIRY_MINUTES = 30
RECOVERY_EMAIL_LIMIT_PER_HOUR = 3
RECOVERY_EMAIL_WINDOW_SECONDS = 60 * 60


def to_public(user):
    return {
        "id": str(user["_id"]),
        "username": user["username"],
        "email": user["email"],
    }


def create_user(username, email, password):
    """Insert a user. Raises DuplicateKeyError if username/email is taken."""
    user = {
        "username": username,
        "email": email.lower(),
        "password": make_password(password),
    }
    result = users_collection().insert_one(user)
    user["_id"] = result.inserted_id
    return user


def get_by_id(user_id):
    try:
        oid = ObjectId(user_id)
    except (InvalidId, TypeError):
        return None
    return users_collection().find_one({"_id": oid})


def get_by_email(email):
    """Find a user by email address."""
    return users_collection().find_one({"email": email.lower().strip()})


def authenticate(username, password):
    user = users_collection().find_one({"username": username})

    if user is None:
        # Keep response timing from revealing whether the username exists.
        make_password(password)
        return None

    if not check_password(password, user["password"]):
        return None

    return user


def email_taken(email, exclude_id=None):
    query = {"email": email.lower(), "_id": {"$ne": exclude_id}}
    return users_collection().count_documents(query, limit=1) > 0


def update_user(user, username, email):
    """Update a user's username/email."""
    email = email.lower()

    users_collection().update_one(
        {"_id": user["_id"]},
        {"$set": {"username": username, "email": email}},
    )

    return {**user, "username": username, "email": email}


def allow_recovery_email(email):
    """Allow at most three recovery emails per address in each hour."""
    now = datetime.now(timezone.utc)
    window_start = int(now.timestamp()) // RECOVERY_EMAIL_WINDOW_SECONDS
    email_hash = hashlib.sha256(
        email.lower().strip().encode()
    ).hexdigest()
    bucket_id = f"{window_start}:{email_hash}"
    expires_at = datetime.fromtimestamp(
        (window_start + 1) * RECOVERY_EMAIL_WINDOW_SECONDS,
        timezone.utc,
    )
    collection = recovery_rate_limits_collection()

    try:
        record = collection.find_one_and_update(
            {"_id": bucket_id},
            {
                "$inc": {"count": 1},
                "$setOnInsert": {"expires_at": expires_at},
            },
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError:
        record = collection.find_one_and_update(
            {"_id": bucket_id},
            {"$inc": {"count": 1}},
            return_document=ReturnDocument.AFTER,
        )

    return record["count"] <= RECOVERY_EMAIL_LIMIT_PER_HOUR


def create_password_reset_token(user):
    """Generate a secure, single-use password reset token."""
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()

    collection = recovery_tokens_collection()

    # Invalidate any previously issued reset tokens for this account.
    collection.delete_many({
        "user_id": user["_id"],
        "purpose": "password_reset",
    })

    now = datetime.now(timezone.utc)

    collection.insert_one({
        "user_id": user["_id"],
        "token_hash": token_hash,
        "purpose": "password_reset",
        "created_at": now,
        "expires_at": now + timedelta(
            minutes=RESET_TOKEN_EXPIRY_MINUTES
        ),
    })

    # Only the raw token is sent to the user.
    # MongoDB stores its SHA-256 hash.
    return raw_token


def discard_password_reset_token(raw_token):
    """Remove a reset token when its email could not be delivered."""
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    recovery_tokens_collection().delete_one({
        "token_hash": token_hash,
        "purpose": "password_reset",
    })


def get_password_reset_user(raw_token):
    """Find the account associated with a valid, unexpired reset token."""
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()

    record = recovery_tokens_collection().find_one({
        "token_hash": token_hash,
        "purpose": "password_reset",
        "expires_at": {"$gt": datetime.now(timezone.utc)},
    })

    if record is None:
        return None

    return users_collection().find_one({
        "_id": record["user_id"],
    })


def reset_password(raw_token, new_password):
    """Consume a valid reset token and update the account password."""
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()

    # find_one_and_delete ensures a token can only be consumed once.
    record = recovery_tokens_collection().find_one_and_delete({
        "token_hash": token_hash,
        "purpose": "password_reset",
        "expires_at": {"$gt": datetime.now(timezone.utc)},
    })

    if record is None:
        return None

    users_collection().update_one(
        {"_id": record["user_id"]},
        {"$set": {"password": make_password(new_password)}},
    )

    return get_by_id(str(record["user_id"]))


def login(request, user):
    request.session.cycle_key()
    request.session[SESSION_USER_KEY] = str(user["_id"])
    rotate_token(request)


def logout(request):
    request.session.flush()


def current_user(request):
    user_id = request.session.get(SESSION_USER_KEY)

    if user_id is None:
        return None

    user = get_by_id(user_id)

    if user is None:
        request.session.flush()

    return user