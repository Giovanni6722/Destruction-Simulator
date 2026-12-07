from datetime import datetime, timezone

from accounts.mongo import users_collection
from database.message_schema import message_schema, MESSAGE_MAX_LENGTH
from friends.mongo import (
    validate_user,
    get_pair_key,
    friends_collection
)
from creations.mongo import get_creation


def messages_collection():
    """Get the MongoDB collection for messages."""
    db = users_collection().database

    if "messages" not in db.list_collection_names():
        if db.client.__class__.__module__.startswith("mongomock"):
            db.create_collection("messages")
        else:
            db.create_collection(
                "messages",
                validator=message_schema
            )

    messages = db["messages"]
    messages.create_index([
        ("sender_id", 1),
        ("recipient_id", 1),
        ("created_at", 1)
    ])

    return messages


def validate_friendship(sender_id, recipient_id):
    """Verify that two users are accepted friends."""
    sender_id = validate_user(sender_id)
    recipient_id = validate_user(recipient_id)

    if sender_id == recipient_id:
        raise ValueError("You cannot message yourself.")

    pair_key = get_pair_key(sender_id, recipient_id)

    friendship = friends_collection().find_one({
        "pair_key": pair_key,
        "status": "accepted"
    })

    if friendship is None:
        raise ValueError("You can only message accepted friends.")

    return sender_id, recipient_id


def send_message(sender_id, recipient_id, content):
    """Send a text message to a friend."""
    sender_id, recipient_id = validate_friendship(
        sender_id, recipient_id
    )

    if not isinstance(content, str) or not content.strip():
        raise ValueError("Message cannot be empty.")

    content = content.strip()

    if len(content) > MESSAGE_MAX_LENGTH:
        raise ValueError("Message is too long.")

    message = {
        "sender_id": sender_id,
        "recipient_id": recipient_id,
        "message_type": "text",
        "content": content,
        "created_at": datetime.now(timezone.utc)
    }

    messages_collection().insert_one(message)

    return message


def get_conversation(user_id, friend_id):
    """Retrieve the conversation between two friends."""
    user_id, friend_id = validate_friendship(
        user_id, friend_id
    )

    messages = messages_collection().find({
        "$or": [
            {
                "sender_id": user_id,
                "recipient_id": friend_id
            },
            {
                "sender_id": friend_id,
                "recipient_id": user_id
            }
        ]
    }).sort("created_at", 1)

    return list(messages)


def share_creation(sender_id, recipient_id, creation_id):
    """Share a saved creation with a friend."""
    sender_id, recipient_id = validate_friendship(
        sender_id, recipient_id
    )

    creation = get_creation(creation_id)

    if creation is None:
        raise ValueError("Creation not found.")

    if creation["user_id"] != sender_id:
        raise ValueError("You can only share your own creations.")

    if creation["moderation_status"] != "approved":
        raise ValueError("Only approved creations can be shared.")

    message = {
        "sender_id": sender_id,
        "recipient_id": recipient_id,
        "message_type": "creation",
        "creation_id": creation["_id"],
        "created_at": datetime.now(timezone.utc)
    }

    messages_collection().insert_one(message)

    return message
