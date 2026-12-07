from accounts.tests import MongoTestCase
from friends.mongo import (
    send_friend_request,
    accept_friend_request,
    reject_friend_request
)


class FriendAPITests(MongoTestCase):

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

    def test_send_request(self):
        self.log_in("user1")

        response = self.client.post(
            "/api/friends/requests/send/",
            {"recipient_id": self.id2},
            content_type="application/json"
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["status"], "pending")
        self.assertEqual(response.json()["requester_id"], self.id1)
        self.assertEqual(response.json()["recipient_id"], self.id2)

    def test_accept_request(self):
        request = send_friend_request(self.id1, self.id2)

        self.log_in("user2")

        response = self.client.post(
            "/api/friends/requests/accept/",
            {"request_id": str(request["_id"])},
            content_type="application/json"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "accepted")

    def test_reject_request(self):
        request = send_friend_request(self.id1, self.id2)

        self.log_in("user2")

        response = self.client.post(
            "/api/friends/requests/reject/",
            {"request_id": str(request["_id"])},
            content_type="application/json"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "rejected")

    def test_incoming_requests(self):
        send_friend_request(self.id1, self.id2)

        self.log_in("user2")

        response = self.client.get(
            "/api/friends/requests/incoming/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["requests"]), 1)
        self.assertEqual(
            response.json()["requests"][0]["requester_id"],
            self.id1
        )

    def test_outgoing_requests(self):
        send_friend_request(self.id1, self.id2)

        self.log_in("user1")

        response = self.client.get(
            "/api/friends/requests/outgoing/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["requests"]), 1)
        self.assertEqual(
            response.json()["requests"][0]["recipient_id"],
            self.id2
        )

    def test_remove_friend(self):
        request = send_friend_request(self.id1, self.id2)
        accept_friend_request(request["_id"], self.id2)

        self.log_in("user1")

        response = self.client.post(
            "/api/friends/remove/",
            {"friend_id": self.id2},
            content_type="application/json"
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["success"])

        response = self.client.get("/api/friends/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["friends"], [])

    def test_duplicate_request(self):
        send_friend_request(self.id1, self.id2)

        self.log_in("user1")

        response = self.client.post(
            "/api/friends/requests/send/",
            {"recipient_id": self.id2},
            content_type="application/json"
        )

        self.assertEqual(response.status_code, 400)

    def test_cannot_accept_own_request(self):
        request = send_friend_request(self.id1, self.id2)

        self.log_in("user1")

        response = self.client.post(
            "/api/friends/requests/accept/",
            {"request_id": str(request["_id"])},
            content_type="application/json"
        )

        self.assertEqual(response.status_code, 400)

    def test_send_request_to_self(self):
        self.log_in("user1")

        response = self.client.post(
            "/api/friends/requests/send/",
            {"recipient_id": self.id1},
            content_type="application/json"
        )

        self.assertEqual(response.status_code, 400)

    def test_unauthenticated_request(self):
        response = self.client.get(
            "/api/friends/requests/incoming/"
        )

        self.assertEqual(response.status_code, 401)

    def test_resend_rejected_request(self):
        request = send_friend_request(self.id1, self.id2)
        reject_friend_request(request["_id"], self.id2)

        self.log_in("user1")

        response = self.client.post(
            "/api/friends/requests/send/",
            {"recipient_id": self.id2},
            content_type="application/json"
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["status"], "pending")
        self.assertEqual(response.json()["id"], str(request["_id"]))

    def test_reverse_rejected_request(self):
        request = send_friend_request(self.id1, self.id2)
        reject_friend_request(request["_id"], self.id2)

        self.log_in("user2")

        response = self.client.post(
            "/api/friends/requests/send/",
            {"recipient_id": self.id1},
            content_type="application/json"
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["status"], "pending")
        self.assertEqual(response.json()["requester_id"], self.id2)
        self.assertEqual(response.json()["recipient_id"], self.id1)
        self.assertEqual(response.json()["id"], str(request["_id"]))    