MESSAGE_MAX_LENGTH = 1000

message_schema = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": [
            "sender_id",
            "recipient_id",
            "message_type",
            "created_at"
        ],
        "properties": {
            "sender_id": {
                "bsonType": "objectId"
            },
            "recipient_id": {
                "bsonType": "objectId"
            },
            "message_type": {
                "enum": [
                    "text",
                    "creation"
                ]
            },
            "content": {
                "bsonType": "string",
                "minLength": 1,
                "maxLength": MESSAGE_MAX_LENGTH
            },
            "creation_id": {
                "bsonType": "objectId"
            },
            "created_at": {
                "bsonType": "date"
            }
        },
        "oneOf": [
            {
                "required": ["content"],
                "properties": {
                    "message_type": {"enum": ["text"]}
                }
            },
            {
                "required": ["creation_id"],
                "properties": {
                    "message_type": {"enum": ["creation"]}
                }
            }
        ]
    }
}