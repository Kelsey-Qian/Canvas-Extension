import { ChatRequest, ChatResponse, CourseContactInfo, UserPreferences } from '../types/chat';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';

async function getCanvasToken(): Promise<string | null> {
  const chromeApi = (globalThis as { chrome?: any }).chrome;
  if (!chromeApi?.storage?.sync) {
    return null;
  }

  return new Promise((resolve) => {
    chromeApi.storage.sync.get(['canvasToken'], (result: Record<string, unknown>) => {
      const token = typeof result.canvasToken === 'string' ? result.canvasToken.trim() : '';
      resolve(token || null);
    });
  });
}

async function buildHeaders(): Promise<HeadersInit> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const token = await getCanvasToken();
  if (token) {
    headers['X-Canvas-Token'] = token;
  }

  return headers;
}

/**
 * Fetch user preferences to check if chat is expanded
 */
export async function getUserPreferences(): Promise<UserPreferences> {
  const headers = await buildHeaders();
  const response = await fetch(`${API_BASE_URL}/api/extension/preferences`, {
    method: 'GET',
    headers,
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
  console.log('[DEBUG API] Sending request:', request);

  const headers = await buildHeaders();
  const response = await fetch(`${API_BASE_URL}/api/chat/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify(request),
  });

  console.log('[DEBUG API] Response received:', response.status, response.statusText);

  if (!response.ok) {
    throw new Error(`Failed to send message: ${response.statusText}`);
  }

  console.log('[DEBUG API] Parsing JSON...');
  const data = await response.json();
  console.log('[DEBUG API] JSON parsed:', data);

  return data;
}

/**
 * Fetch all chat sessions for the current user
 */
export async function getChatSessions() {
  const headers = await buildHeaders();
  const response = await fetch(`${API_BASE_URL}/api/chat/sessions`, {
    method: 'GET',
    headers,
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch sessions: ${response.statusText}`);
  }

  return response.json();
}

/**
 * Fetch stored contact information for a Canvas course.
 */
export async function getCourseContactInfo(canvasCourseId: number): Promise<CourseContactInfo> {
  const headers = await buildHeaders();
  const response = await fetch(
    `${API_BASE_URL}/api/courses/canvas/${canvasCourseId}/contact-info`,
    {
      method: 'GET',
      headers,
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch course contact info: ${response.statusText}`);
  }

  return response.json();
}
