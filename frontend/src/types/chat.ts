export interface AssistantPayloadRecipient {
  name: string | null;
  email: string;
  role: string | null;
}

export interface AssistantPayloadCourse {
  canvasCourseId: number | null;
  courseName: string | null;
  piazzaCanvasUrl: string | null;
}

export interface AssistantPayload {
  type: 'email_draft' | 'piazza_draft';
  subject: string | null;
  title: string | null;
  body: string;
  recipient: AssistantPayloadRecipient | null;
  course: AssistantPayloadCourse | null;
}

export interface Message {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  assistantPayload?: AssistantPayload | null;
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
  threadId: number | null;
  answer: string;
  citations: string[];
  assistantPayload?: AssistantPayload | null;
  messages: Message[];
  uiEffects: ChatUiEffect[];
}

export interface ChatUiEffect {
  target: string;
  action: string;
}

export interface UserPreferences {
  chatExpanded: boolean;
  theme: string;
  sidebarCollapsed: boolean;
  remindersEnabled: boolean;
}

export interface PageMetadata {
  url: string;
  title: string;
  timestamp: string;
}

export interface CourseContactPerson {
  name: string | null;
  email: string | null;
}

export interface CourseContactInfo {
  courseId: number;
  canvasCourseId: number;
  courseName: string;
  instructorName: string | null;
  instructorEmail: string | null;
  taName: string | null;
  taEmail: string | null;
  primaryContactEmail: string | null;
  preferredContactMethod: string | null;
  preferredContactNotes: string | null;
  recommendedComposeTarget: 'gmail' | 'outlook' | null;
  instructors: CourseContactPerson[];
  tas: CourseContactPerson[];
}
