export interface Message {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface ChatRequest {
  threadId: string | null;
  message: string;
  courseId?: number;
  contextType?: string;
  pageUrl?: string;
  title?: string;
  pageContext?: string;
}

export interface ChatResponse {
  threadId: number;
  answer: string;
  citations: string[];
  messages: Message[];
}

export interface UserPreferences {
  chatExpanded: boolean;
  theme: string;
  sidebarCollapsed: boolean;
  remindersEnabled: boolean;
}
