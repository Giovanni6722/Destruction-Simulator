import json
import logging
import smtplib

from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.validators import UnicodeUsernameValidator
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.validators import MaxLengthValidator, validate_email
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import (
    require_GET,
    require_POST,
    require_http_methods,
)
from pymongo.errors import DuplicateKeyError

from . import users

logger = logging.getLogger(__name__)

USERNAME_MAX_LENGTH = 25

RECOVERY_MESSAGE = (
    "If an account exists with that email address, "
    "instructions have been sent."
)
RECOVERY_RATE_LIMIT_MESSAGE = (
    "Too many recovery requests. Please try again later."
)
RECOVERY_SEND_FAILED_MESSAGE = (
    "We couldn't send the email right now. Please try again later."
)


def recovery_email_configuration_error():
    backend = settings.MAILERS["default"]["BACKEND"]
    if backend != "django.core.mail.backends.smtp.EmailBackend":
        return None

    if settings.RESEND_API_KEY and settings.RESEND_FROM_EMAIL:
        return None

    return JsonResponse(
        {"error": "Recovery email delivery is not configured."},
        status=503,
    )


def send_recovery_email(subject, message, email):
    """Send one recovery email. Returns False (and logs why) if the mail server refuses it.

    Resend refuses every recipient but the Resend account's own address until the sender's
    domain is verified, so a refusal here usually means RESEND_FROM_EMAIL needs a verified domain.
    """
    try:
        send_mail(
            subject=subject,
            message=message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[email],
            fail_silently=False,
        )
    except (smtplib.SMTPException, OSError):
        logger.exception("Recovery email could not be sent")
        return False
    return True


def parse_json(request):
    """Parse JSON request data and ensure it is an object."""
    try:
        data = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None, JsonResponse({"error": "Invalid JSON."}, status=400)

    if not isinstance(data, dict):
        return None, JsonResponse(
            {"error": "JSON must be an object."},
            status=400,
        )

    return data, None


def get_string(data, key, default=""):
    """Return a stripped string value without crashing on other JSON types."""
    value = data.get(key, default)

    if not isinstance(value, str):
        return ""

    return value.strip()


def validate_username(username):
    MaxLengthValidator(USERNAME_MAX_LENGTH)(username)
    UnicodeUsernameValidator()(username)


def duplicate_response(email, exclude_id=None):
    field = "Email" if users.email_taken(email, exclude_id) else "Username"
    return JsonResponse({"error": f"{field} already exists."}, status=409)


@require_GET
@ensure_csrf_cookie
def csrf_token(request):
    return JsonResponse({"csrfToken": get_token(request)})


@require_POST
def register(request):
    data, error_response = parse_json(request)
    if error_response:
        return error_response

    username = get_string(data, "username")
    email = get_string(data, "email").lower()
    password = data.get("password", "")

    if not isinstance(password, str):
        password = ""

    if not username or not email or not password:
        return JsonResponse(
            {"error": "Username, email, and password are required."},
            status=400,
        )

    try:
        validate_username(username)
    except ValidationError as error:
        return JsonResponse({"error": error.messages}, status=400)

    try:
        candidate_user = User(username=username, email=email)
        validate_password(password, user=candidate_user)
    except ValidationError as error:
        return JsonResponse({"error": error.messages}, status=400)

    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({"error": "Invalid email address."}, status=400)

    try:
        user = users.create_user(username, email, password)
    except DuplicateKeyError:
        return duplicate_response(email)

    return JsonResponse(
        {
            "message": "Account created successfully.",
            "user": users.to_public(user),
        },
        status=201,
    )


@require_POST
def user_login(request):
    data, error_response = parse_json(request)
    if error_response:
        return error_response

    username = get_string(data, "username")
    password = data.get("password", "")

    if not isinstance(password, str):
        password = ""

    if not username or not password:
        return JsonResponse(
            {"error": "Username and password are required."},
            status=400,
        )

    user = users.authenticate(username, password)

    if user is None:
        return JsonResponse(
            {"error": "Invalid username or password."},
            status=401,
        )

    users.login(request, user)

    return JsonResponse(
        {
            "message": "Login successful.",
            "user": users.to_public(user),
        },
        status=200,
    )


@require_POST
def user_logout(request):
    if users.current_user(request) is None:
        return JsonResponse(
            {"error": "You must be logged in to log out."},
            status=401,
        )

    users.logout(request)
    return JsonResponse({"message": "Logout successful."}, status=200)


@require_GET
def user_profile(request):
    user = users.current_user(request)

    if user is None:
        return JsonResponse(
            {"error": "Authentication required."},
            status=401,
        )

    return JsonResponse(users.to_public(user), status=200)


@require_http_methods(["PUT"])
def update_profile(request):
    user = users.current_user(request)

    if user is None:
        return JsonResponse(
            {"error": "Authentication required."},
            status=401,
        )

    data, error_response = parse_json(request)
    if error_response:
        return error_response

    username = get_string(data, "username", user["username"])
    email = get_string(data, "email", user["email"]).lower()

    if not username or not email:
        return JsonResponse(
            {"error": "Username and email cannot be empty."},
            status=400,
        )

    try:
        validate_username(username)
    except ValidationError as error:
        return JsonResponse({"error": error.messages}, status=400)

    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({"error": "Invalid email address."}, status=400)

    try:
        user = users.update_user(user, username, email)
    except DuplicateKeyError:
        return duplicate_response(email, exclude_id=user["_id"])

    return JsonResponse(
        {
            "message": "Profile updated successfully.",
            "user": users.to_public(user),
        },
        status=200,
    )


@require_POST
def forgot_username(request):
    data, error_response = parse_json(request)
    if error_response:
        return error_response

    email = get_string(data, "email").lower()

    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({"error": "Invalid email address."}, status=400)

    config_error = recovery_email_configuration_error()
    if config_error:
        return config_error

    if not users.allow_recovery_email(email):
        return JsonResponse(
            {"error": RECOVERY_RATE_LIMIT_MESSAGE},
            status=429,
        )

    user = users.get_by_email(email)

    if user and not send_recovery_email(
        subject="Your Destruction Simulator username",
        message=(
            f"Hello,\n\nYour username is: {user['username']}\n\n"
            "If you did not request this email, you can ignore it."
        ),
        email=email,
    ):
        return JsonResponse({"error": RECOVERY_SEND_FAILED_MESSAGE}, status=502)

    return JsonResponse({"message": RECOVERY_MESSAGE})


@require_POST
def forgot_password(request):
    data, error_response = parse_json(request)
    if error_response:
        return error_response

    email = get_string(data, "email").lower()

    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({"error": "Invalid email address."}, status=400)

    config_error = recovery_email_configuration_error()
    if config_error:
        return config_error

    if not users.allow_recovery_email(email):
        return JsonResponse(
            {"error": RECOVERY_RATE_LIMIT_MESSAGE},
            status=429,
        )

    user = users.get_by_email(email)

    if user:
        token = users.create_password_reset_token(user)

        # The token rides in the # part of the link, which browsers never send to a server,
        # so it can't end up in Render's request logs.
        reset_url = request.build_absolute_uri("/frontend/") + "#reset=" + token

        if not send_recovery_email(
            subject="Reset your Destruction Simulator password",
            message=(
                "Hello,\n\n"
                "A password reset was requested for your account.\n\n"
                f"Reset your password using this link:\n{reset_url}\n\n"
                "This link expires in 30 minutes and can only be used once.\n\n"
                "If you did not request this, you can ignore this email."
            ),
            email=email,
        ):
            users.delete_password_reset_tokens(user)
            return JsonResponse({"error": RECOVERY_SEND_FAILED_MESSAGE}, status=502)

    return JsonResponse({"message": RECOVERY_MESSAGE})


@require_POST
def reset_password(request):
    data, error_response = parse_json(request)
    if error_response:
        return error_response

    token = get_string(data, "token")
    password = data.get("password", "")

    if not isinstance(password, str):
        password = ""

    if not token or not password:
        return JsonResponse(
            {"error": "Token and new password are required."},
            status=400,
        )

    account = users.get_password_reset_user(token)

    if account is None:
        return JsonResponse(
            {"error": "This password reset link is invalid or has expired."},
            status=400,
        )

    try:
        candidate_user = User(
            username=account["username"],
            email=account["email"],
        )
        validate_password(password, user=candidate_user)
    except ValidationError as error:
        return JsonResponse({"error": error.messages}, status=400)

    updated_user = users.reset_password(token, password)

    if updated_user is None:
        return JsonResponse(
            {"error": "This password reset link is invalid or has expired."},
            status=400,
        )

    return JsonResponse(
        {"message": "Your password has been reset successfully."},
        status=200,
    )