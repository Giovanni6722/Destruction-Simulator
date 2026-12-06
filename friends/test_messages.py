import unittest
import mongomock

from accounts.mongo import use_test_database
from accounts.users import create_user
from friends.mongo import (
    send_friend_request,
    accept_friend_request,
)
from friends.messages import (
    send_message,
    get_conversation,
    share_creation,
)
from creations.mongo import creations_collection
from database.message_schema import MESSAGE_MAX_LENGTH


class MessagesTests(unittest.TestCase):

    def setUp(self):
        self.db = mongomock.MongoClient().db
        use_test_database(self.db)

        self.user1 = create_user(
            "user1", "user1@example.com", "Password123!"
        )
        self.user2 = create_user(
            "user2", "user2@example.com", "Password123!"
        )
        self.user3 = create_user(
            "user3", "user3@example.com", "Password123!"
        )

        self.id1 = self.user1["_id"]
        self.id2 = self.user2["_id"]
        self.id3 = self.user3["_id"]

        request = send_friend_request(self.id1, self.id2)
        accept_friend_request(request["_id"], self.id2)

    def test_send_message(self):
        message = send_message(
            self.id1, self.id2, "Hello!"
        )

        self.assertEqual(message["content"], "Hello!")
        self.assertEqual(message["sender_id"], self.id1)
        self.assertEqual(message["recipient_id"], self.id2)
        self.assertEqual(message["message_type"], "text")

    def test_conversation(self):
        send_message(self.id1, self.id2, "Hello!")
        send_message(self.id2, self.id1, "Hi!")

        conversation = get_conversation(self.id1, self.id2)

        self.assertEqual(len(conversation), 2)
        self.assertEqual(conversation[0]["content"], "Hello!")
        self.assertEqual(conversation[1]["content"], "Hi!")

    def test_cannot_message_non_friend(self):
        with self.assertRaises(ValueError):
            send_message(self.id1, self.id3, "Hello!")

    def test_cannot_message_yourself(self):
        with self.assertRaises(ValueError):
            send_message(self.id1, self.id1, "Hello!")

    def test_empty_message(self):
        with self.assertRaises(ValueError):
            send_message(self.id1, self.id2, "   ")

    def test_message_too_long(self):
        with self.assertRaises(ValueError):
            send_message(self.id1, self.id2, "a" * (MESSAGE_MAX_LENGTH + 1))

    def test_unauthorized_conversation(self):
        with self.assertRaises(ValueError):
            get_conversation(self.id3, self.id1)

    def test_share_creation(self):
        creation_id = creations_collection().insert_one({
            "user_id": self.id1,
            "title": "Test Build",
            "moderation_status": "approved"
        }).inserted_id

        message = share_creation(
            self.id1, self.id2, creation_id
        )

        self.assertEqual(message["message_type"], "creation")
        self.assertEqual(message["creation_id"], creation_id)

    def test_cannot_share_someone_elses_creation(self):
        creation_id = creations_collection().insert_one({
            "user_id": self.id2,
            "title": "Test Build",
            "moderation_status": "approved"
        }).inserted_id

        with self.assertRaises(ValueError):
            share_creation(self.id1, self.id2, creation_id)

    def test_cannot_share_unapproved_creation(self):
        creation_id = creations_collection().insert_one({
            "user_id": self.id1,
            "title": "Test Build",
            "moderation_status": "pending"
        }).inserted_id

        with self.assertRaises(ValueError):
            share_creation(self.id1, self.id2, creation_id)
