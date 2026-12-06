from django.test import override_settings
from django.urls import include, path

from accounts.tests import MongoTestCase
from friends.mongo import (
    send_friend_request,
    accept_friend_request,
)
from creations.mongo import creations_collection



urlpatterns = [
    path("api/accounts/", include("accounts.urls")),
    path("api/friends/", include("friends.urls")),
]


@override_settings(ROOT_URLCONF=__name__)
class MessageAPITests(MongoTestCase):

    def setUp(self):
        super().setUp()

        self.user1 = self.create_user(
            "user1", "user1@example.com"
        )
        self.user2 = self.create_user(
            "user2", "user2@example.com"
        )

        self.id1 = str(self.user1["_id"])
        self.id2 = str(self.user2["_id"])

        request = send_friend_request(self.id1, self.id2)
        accept_friend_request(request["_id"], self.id2)

    def test_list_friends(self):
        self.log_in("user1")

        response = self.client.get("/api/friends/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["friends"][0]["username"],
            "user2"
        )

    def test_send_message(self):
        self.log_in("user1")

        response = self.client.post(
            "/api/friends/messages/send/",
            {
                "recipient_id": self.id2,
                "content": "Hello!"
            },
            content_type="application/json"
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["content"], "Hello!")
        self.assertEqual(response.json()["sender_id"], self.id1)

    def test_get_conversation(self):
        self.log_in("user1")

        response = self.client.get(
            f"/api/friends/messages/{self.id2}/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["messages"], [])

    def test_share_creation(self):
        self.log_in("user1")

        creation_id = creations_collection().insert_one({
            "user_id": self.user1["_id"],
            "title": "Test Build",
            "moderation_status": "approved"
        }).inserted_id

        response = self.client.post(
            "/api/friends/messages/share/",
            {
                "recipient_id": self.id2,
                "creation_id": str(creation_id)
            },
            content_type="application/json"
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            response.json()["message_type"], "creation"
        )

    def test_unauthenticated_request(self):
        response = self.client.get("/api/friends/")

        self.assertEqual(response.status_code, 401)
