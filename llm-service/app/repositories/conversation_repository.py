import uuid
class ConversationRepository:
    def create_conversation(self, user_id: str) -> str:
        return str(uuid.uuid4())