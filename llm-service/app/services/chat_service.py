import uuid
from app.llm.model import get_chat_agent

class ChatService:
    def __init__(self):
        self.agent = get_chat_agent()

    def send_message(self, user_id: str, message: str, conversation_id: str | None):
        if conversation_id is None:
            conversation_id = str(uuid.uuid4())

        config = {
            "configurable": {
                "thread_id": conversation_id
            }
        }

        result = self.agent.invoke(
            {
                "messages": [
                    {"role": "user", "content": message}
                ]
            },
            config=config,
        )

        messages = result["messages"]
        answer = messages[-1].content if messages else ""

        return {
            "conversation_id": conversation_id,
            "answer": answer,
        }