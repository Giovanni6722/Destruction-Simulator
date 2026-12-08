import json
import smtplib
from unittest import mock
from urllib.parse import parse_qs, urlsplit

import mongomock
from django.contrib.auth.hashers import check_password
from django.core import mail
from django.test import SimpleTestCase, override_settings

from . import users
from .mongo import use_test_database


class MongoTestCase(SimpleTestCase):
    """Runs each test against a fresh in-memory MongoDB."""

    def setUp(self):
        use_test_database(mongomock.MongoClient().db)

    def create_user(self, username, email, password="SecurePass123!"):
        return users.create_user(username, email, password)

    def log_in(self, username, password="SecurePass123!"):
        response = self.client.post(
            "/api/accounts/login/",
            data=json.dumps({"username": username, "password": password}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)

    def find(self, **query):
        return users.users_collection().find_one(query)


class RegistrationTests(MongoTestCase):

    def test_successful_registration(self):
        response = self.client.post(
            "/api/accounts/register/",
            data=json.dumps({
                "username": "testuser",
                "email": "test@example.com",
                "password": "SecurePass123!"
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 201)
        user = self.find(username="testuser")
        self.assertIsNotNone(user)
        self.assertTrue(check_password("SecurePass123!", user["password"]))
        self.assertEqual(response.json()["user"]["id"], str(user["_id"]))

    def test_missing_required_fields(self):
        response = self.client.post(
            "/api/accounts/register/",
            data=json.dumps({"username": "testuser"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)

    def test_invalid_email(self):
        response = self.client.post(
            "/api/accounts/register/",
            data=json.dumps({
                "username": "testuser",
                "email": "not-an-email",
                "password": "SecurePass123!"
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)

    def test_duplicate_username(self):
        self.create_user("testuser", "first@example.com")

        response = self.client.post(
            "/api/accounts/register/",
            data=json.dumps({
                "username": "testuser",
                "email": "second@example.com",
                "password": "SecurePass123!"
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 409)

    def test_weak_password_rejected(self):
        response = self.client.post(
            "/api/accounts/register/",
            data=json.dumps({
                "username": "weakuser",
                "email": "weak@example.com",
                "password": "123",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def test_json_array_rejected(self):
        response = self.client.post(
            "/api/accounts/register/",
            data=json.dumps(["not", "an", "object"]),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def test_invalid_username_rejected(self):
        response = self.client.post(
            "/api/accounts/register/",
            data=json.dumps({
                "username": "bad name <script>",
                "email": "bad@example.com",
                "password": "SecurePass123!",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIsNone(self.find(email="bad@example.com"))

    def test_too_long_username_rejected(self):
        response = self.client.post(
            "/api/accounts/register/",
            data=json.dumps({
                "username": "a" * 26,
                "email": "long@example.com",
                "password": "SecurePass123!",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)

    def test_max_length_username_accepted(self):
        response = self.client.post(
            "/api/accounts/register/",
            data=json.dumps({
                "username": "a" * 25,
                "email": "maxlen@example.com",
                "password": "SecurePass123!",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 201)

    def test_email_is_lowercased(self):
        response = self.client.post(
            "/api/accounts/register/",
            data=json.dumps({
                "username": "mixedemail",
                "email": "Mixed@Example.COM",
                "password": "SecurePass123!",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            self.find(username="mixedemail")["email"],
            "mixed@example.com",
        )

    def test_duplicate_email_different_case_rejected(self):
        self.create_user("firstuser", "Same@x.com")

        response = self.client.post(
            "/api/accounts/register/",
            data=json.dumps({
                "username": "seconduser",
                "email": "same@x.com",
                "password": "SecurePass123!",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 409)

class AuthenticationTests(MongoTestCase):

    def setUp(self):
        super().setUp()
        self.user = self.create_user("philtest", "phil@example.com")

    def test_successful_login(self):
        response = self.client.post(
            "/api/accounts/login/",
            data=json.dumps({
                "username": "philtest",
                "password": "SecurePass123!",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get("/api/accounts/profile/").status_code, 200)

    def test_invalid_password(self):
        response = self.client.post(
            "/api/accounts/login/",
            data=json.dumps({
                "username": "philtest",
                "password": "WrongPassword123!",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 401)

    def test_missing_login_fields(self):
        response = self.client.post(
            "/api/accounts/login/",
            data=json.dumps({"username": "philtest"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)

    def test_successful_logout(self):
        self.log_in("philtest")

        response = self.client.post("/api/accounts/logout/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get("/api/accounts/profile/").status_code, 401)

    def test_logout_without_authentication(self):
        response = self.client.post("/api/accounts/logout/")

        self.assertEqual(response.status_code, 401)

    def test_authenticated_profile(self):
        self.log_in("philtest")

        response = self.client.get("/api/accounts/profile/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["username"], "philtest")

    def test_unauthenticated_profile(self):
        response = self.client.get("/api/accounts/profile/")

        self.assertEqual(response.status_code, 401)

    def test_json_array_rejected_during_login(self):
            response = self.client.post(
                "/api/accounts/login/",
                data=json.dumps(["not", "an", "object"]),
                content_type="application/json",
            )
            self.assertEqual(response.status_code, 400)
            self.assertIn("error", response.json())

class ProfileUpdateTests(MongoTestCase):

    def setUp(self):
        super().setUp()
        self.user = self.create_user("profileuser", "profile@example.com")

        self.log_in("profileuser")

    def test_successful_profile_update(self):
        response = self.client.put(
            "/api/accounts/profile/update/",
            data=json.dumps({
                "username": "updateduser",
                "email": "updated@example.com",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)

        user = self.find(_id=self.user["_id"])
        self.assertEqual(user["username"], "updateduser")
        self.assertEqual(user["email"], "updated@example.com")

    def test_invalid_email_update(self):
        response = self.client.put(
            "/api/accounts/profile/update/",
            data=json.dumps({
                "email": "invalid-email",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)

    def test_duplicate_username_update(self):
        self.create_user("takenuser", "taken@example.com")

        response = self.client.put(
            "/api/accounts/profile/update/",
            data=json.dumps({
                "username": "takenuser",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 409)

    def test_invalid_username_update(self):
        response = self.client.put(
            "/api/accounts/profile/update/",
            data=json.dumps({"username": "bad name <script>"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.find(_id=self.user["_id"])["username"], "profileuser")

    def test_duplicate_email_different_case_update(self):
        self.create_user("otheruser", "other@example.com")

        response = self.client.put(
            "/api/accounts/profile/update/",
            data=json.dumps({"email": "OTHER@example.com"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 409)

    def test_unauthenticated_profile_update(self):
        self.client.post("/api/accounts/logout/")

        response = self.client.put(
            "/api/accounts/profile/update/",
            data=json.dumps({
                "username": "newusername",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 401)



class CsrfTokenTests(MongoTestCase):

    def test_csrf_endpoint_returns_token_and_cookie(self):
        response = self.client.get(
            "/api/accounts/csrf/",
            HTTP_HOST="localhost",
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("csrfToken", response.json())
        self.assertTrue(response.json()["csrfToken"])
        self.assertIn("csrftoken", response.cookies)


SMTP_MAILERS = {
    "default": {"BACKEND": "django.core.mail.backends.smtp.EmailBackend"},
}


class PasswordResetTests(MongoTestCase):

    @override_settings(
        MAILERS=SMTP_MAILERS,
        RESEND_API_KEY="",
        RESEND_FROM_EMAIL="",
    )
    def test_password_reset_requires_production_email_configuration(self):
        response = self.client.post(
            "/api/accounts/forgot-password/",
            data=json.dumps({"email": "missing@example.com"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 503)

    def test_password_reset_emails_are_rate_limited_per_address(self):
        user = self.create_user("rateuser", "rate@example.com")

        for _ in range(users.RECOVERY_EMAIL_LIMIT_PER_HOUR):
            response = self.client.post(
                "/api/accounts/forgot-password/",
                data=json.dumps({"email": user["email"]}),
                content_type="application/json",
            )
            self.assertEqual(response.status_code, 200)

        response = self.client.post(
            "/api/accounts/forgot-password/",
            data=json.dumps({"email": user["email"]}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 429)
        self.assertEqual(len(mail.outbox), users.RECOVERY_EMAIL_LIMIT_PER_HOUR)

    def test_reset_email_link_resets_password(self):
        user = self.create_user("resetuser", "reset@example.com")

        response = self.client.post(
            "/api/accounts/forgot-password/",
            data=json.dumps({"email": user["email"]}),
            content_type="application/json",
            HTTP_HOST="localhost:8080",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)

        reset_link = next(
            line for line in mail.outbox[0].body.splitlines()
            if line.startswith("http")
        )
        parsed_link = urlsplit(reset_link)
        self.assertEqual(parsed_link.path, "/frontend/")
        # The token is in the # part, so it never reaches the server or its logs.
        self.assertEqual(parsed_link.query, "")
        token = parse_qs(parsed_link.fragment)["reset"][0]

        redirect = self.client.get("/frontend/")
        self.assertEqual(redirect.status_code, 302)
        self.assertEqual(redirect["Location"], "/static/frontend/index.html")

        # Long lines are sent quoted-printable; a mail client decodes them back to the whole link.
        message = mail.outbox[0].message()
        text_body = message.get_body(preferencelist=("plain",))
        self.assertIn(reset_link, text_body.get_content())

        response = self.client.post(
            "/api/accounts/reset-password/",
            data=json.dumps({
                "token": token,
                "password": "AnotherSecurePass123!",
            }),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        updated_user = self.find(_id=user["_id"])
        self.assertTrue(
            check_password("AnotherSecurePass123!", updated_user["password"])
        )

    def test_reset_link_works_only_once(self):
        user = self.create_user("onceuser", "once@example.com")
        self.client.post(
            "/api/accounts/forgot-password/",
            data=json.dumps({"email": user["email"]}),
            content_type="application/json",
        )
        link = next(
            line for line in mail.outbox[0].body.splitlines()
            if line.startswith("http")
        )
        token = parse_qs(urlsplit(link).fragment)["reset"][0]

        for expected in (200, 400):
            response = self.client.post(
                "/api/accounts/reset-password/",
                data=json.dumps({"token": token, "password": "AnotherSecurePass123!"}),
                content_type="application/json",
            )
            self.assertEqual(response.status_code, expected)

    def test_refused_email_answers_502_and_drops_the_token(self):
        user = self.create_user("refused", "refused@example.com")
        refusal = smtplib.SMTPRecipientsRefused({user["email"]: (550, b"not allowed")})

        with mock.patch("accounts.views.send_mail", side_effect=refusal),                 self.assertLogs("accounts.views", level="ERROR"):
            response = self.client.post(
                "/api/accounts/forgot-password/",
                data=json.dumps({"email": user["email"]}),
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 502)
        self.assertIn("couldn't send", response.json()["error"])
        tokens = users.recovery_tokens_collection().count_documents({"user_id": user["_id"]})
        self.assertEqual(tokens, 0)

    def test_refused_username_email_answers_502(self):
        user = self.create_user("refused2", "refused2@example.com")

        with mock.patch("accounts.views.send_mail", side_effect=OSError("timed out")),                 self.assertLogs("accounts.views", level="ERROR"):
            response = self.client.post(
                "/api/accounts/forgot-username/",
                data=json.dumps({"email": user["email"]}),
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 502)

    def test_recovery_emails_are_capped_across_the_site(self):
        limit = users.RECOVERY_EMAIL_SITE_LIMIT_PER_HOUR

        for n in range(limit):
            self.assertTrue(users.allow_recovery_email(f"person{n}@example.com"))

        self.assertFalse(users.allow_recovery_email("one-more@example.com"))

    def test_an_address_over_its_limit_does_not_use_up_the_site_limit(self):
        for _ in range(users.RECOVERY_EMAIL_SITE_LIMIT_PER_HOUR + 5):
            users.allow_recovery_email("spammed@example.com")

        self.assertTrue(users.allow_recovery_email("someone-else@example.com"))
