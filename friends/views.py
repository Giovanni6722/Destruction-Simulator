import json

from django.http import JsonResponse
from django.views.decorators.http import require_GET, require_POST

from accounts import users
from . import messages
from .mongo import get_friends


def serialize_message(message):
    """Convert a MongoDB message into a JSON-safe response."""
    return {
        "id": str(message["_id"]),
        "sender_id": str(message["sender_id"]),
        "recipient_id": str(message["recipient_id"]),
        "message_type": message["message_type"],
        "content": message.get("content"),
        "creation_id": (
            str(message["creation_id"])
            if "creation_id" in message else None
        ),
        "created_at": message["created_at"].isoformat()
    }


@require_POST
def send_message(request):
    user = users.current_user(request)

    if user is None:
        return JsonResponse(
            {"error": "Authentication required."},
            status=401
        )

    try:
        data = json.loads(request.body)

        if not isinstance(data, dict):
            raise ValueError("JSON must be an object.")

        message = messages.send_message(
            str(user["_id"]),
            data.get("recipient_id"),
            data.get("content")
        )

    except ValueError as error:
        return JsonResponse(
            {"error": str(error)}, status=400
        )

    return JsonResponse(
        serialize_message(message), status=201
    )


@require_GET
def get_conversation(request, friend_id):
    user = users.current_user(request)

    if user is None:
        return JsonResponse(
            {"error": "Authentication required."},
            status=401
        )

    try:
        conversation = messages.get_conversation(
            str(user["_id"]),
            friend_id
        )

    except ValueError as error:
        return JsonResponse(
            {"error": str(error)}, status=400
        )

    return JsonResponse({
        "messages": [
            serialize_message(message)
            for message in conversation
        ]
    })


@require_POST
def share_creation(request):
    user = users.current_user(request)

    if user is None:
        return JsonResponse(
            {"error": "Authentication required."},
            status=401
        )

    try:
        data = json.loads(request.body)

        if not isinstance(data, dict):
            raise ValueError("JSON must be an object.")

        message = messages.share_creation(
            str(user["_id"]),
            data.get("recipient_id"),
            data.get("creation_id")
        )

    except ValueError as error:
        return JsonResponse(
            {"error": str(error)}, status=400
        )

    return JsonResponse(
        serialize_message(message), status=201
    )


@require_GET
def list_friends(request):
    user = users.current_user(request)

    if user is None:
        return JsonResponse(
            {"error": "Authentication required."},
            status=401
        )

    try:
        friends = get_friends(str(user["_id"]))
    except ValueError as error:
        return JsonResponse(
            {"error": str(error)}, status=400
        )

    return JsonResponse({
        "friends": [
            {
                "id": friend["id"],
                "username": friend["username"]
            }
            for friend in friends
        ]
    })