import json

from django.http import JsonResponse
from django.views.decorators.http import require_GET, require_POST

from accounts import users
from . import messages
from .mongo import (
    get_friends,
    send_friend_request,
    accept_friend_request,
    reject_friend_request,
    remove_friend,
    get_incoming_requests,
    get_outgoing_requests
)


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


def serialize_friend_request(friend_request):
    """Convert a MongoDB friend request into a JSON-safe response."""
    return {
        "id": str(friend_request["_id"]),
        "requester_id": str(friend_request["requester_id"]),
        "recipient_id": str(friend_request["recipient_id"]),
        "status": friend_request["status"],
        "created_at": friend_request["created_at"].isoformat(),
        "updated_at": (
            friend_request["updated_at"].isoformat()
            if "updated_at" in friend_request else None
        )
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


@require_POST
def send_request(request):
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

        recipient_id = data.get("recipient_id")

        if not isinstance(recipient_id, str) or not recipient_id.strip():
            raise ValueError("Recipient ID is required.")

        friend_request = send_friend_request(
            str(user["_id"]),
            recipient_id
        )

    except ValueError as error:
        return JsonResponse(
            {"error": str(error)}, status=400
        )

    return JsonResponse(
        serialize_friend_request(friend_request), status=201
    )

@require_POST
def accept_request(request):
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

        request_id = data.get("request_id")

        if not isinstance(request_id, str) or not request_id.strip():
            raise ValueError("Request ID is required.")

        friend_request = accept_friend_request(
            request_id,
            str(user["_id"])
        )

    except ValueError as error:
        return JsonResponse(
            {"error": str(error)}, status=400
        )

    return JsonResponse(
        serialize_friend_request(friend_request)
    )

@require_POST
def reject_request(request):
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

        request_id = data.get("request_id")

        if not isinstance(request_id, str) or not request_id.strip():
            raise ValueError("Request ID is required.")

        friend_request = reject_friend_request(
            request_id,
            str(user["_id"])
        )

    except ValueError as error:
        return JsonResponse(
            {"error": str(error)}, status=400
        )

    return JsonResponse(
        serialize_friend_request(friend_request)
    )

@require_GET
def incoming_requests(request):
    user = users.current_user(request)

    if user is None:
        return JsonResponse(
            {"error": "Authentication required."},
            status=401
        )

    try:
        requests = get_incoming_requests(str(user["_id"]))

    except ValueError as error:
        return JsonResponse(
            {"error": str(error)}, status=400
        )

    return JsonResponse({
        "requests": [
            serialize_friend_request(friend_request)
            for friend_request in requests
        ]
    })

@require_GET
def outgoing_requests(request):
    user = users.current_user(request)

    if user is None:
        return JsonResponse(
            {"error": "Authentication required."},
            status=401
        )

    try:
        requests = get_outgoing_requests(str(user["_id"]))

    except ValueError as error:
        return JsonResponse(
            {"error": str(error)}, status=400
        )

    return JsonResponse({
        "requests": [
            serialize_friend_request(friend_request)
            for friend_request in requests
        ]
    })

@require_POST
def remove_request(request):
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

        friend_id = data.get("friend_id")

        if not isinstance(friend_id, str) or not friend_id.strip():
            raise ValueError("Friend ID is required.")

        removed = remove_friend(
            str(user["_id"]),
            friend_id
        )

        if not removed:
            raise ValueError("Friendship not found.")

    except ValueError as error:
        return JsonResponse(
            {"error": str(error)}, status=400
        )

    return JsonResponse({"success": True}) 
