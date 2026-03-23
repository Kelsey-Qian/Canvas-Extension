import { ChatRequest, ChatResponse, UserPreferences } from '../types/chat';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';

/**
 * Fetch user preferences to check if chat is expanded
 */
export async function getUserPreferences(): Promise<UserPreferences> {
  const response = await fetch(`${API_BASE_URL}/api/extension/preferences`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch preferences: ${response.statusText}`);
  }

  return response.json();
}

/**
 * Send a chat message to the backend
 *
 * @param request - Chat request with threadId, message, and context
 * @returns Chat response with threadId and messages
 */
export async function sendChatMessage(request: ChatRequest): Promise<ChatResponse> {
  const response = await fetch(`${API_BASE_URL}/api/chat/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    throw new Error(`Failed to send message: ${response.statusText}`);
  }

  return response.json();
}

/**
 * Fetch all chat sessions for the current user
 */
export async function getChatSessions() {
  const response = await fetch(`${API_BASE_URL}/api/chat/sessions`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch sessions: ${response.statusText}`);
  }

  return response.json();
}
