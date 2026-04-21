import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { getCourseContactInfo, sendChatMessage } from '../api/chatApi';
import { CourseContactInfo, Message, PageMetadata } from '../types/chat';
import '../styles/Chat.css';

interface ParsedEmailDraft {
  subject: string;
  body: string;
}

interface EmailDraftComposer extends ParsedEmailDraft {
  to: string;
  sourceMessageId: number;
}

type ComposeTarget = 'gmail' | 'outlook';

const EMAIL_DRAFT_PATTERN = /EMAIL_DRAFT\s*Subject:\s*(.+?)\s*Body:\s*([\s\S]*?)\s*END_EMAIL_DRAFT/s;

function parseEmailDraft(content: string): ParsedEmailDraft | null {
  const match = content.match(EMAIL_DRAFT_PATTERN);

  if (!match) {
    return null;
  }

  const subject = match[1].trim();
  const body = match[2].trim();

  if (!subject || !body) {
    return null;
  }

  return { subject, body };
}

function parseCanvasCourseId(url: string | null | undefined): number | null {
  if (!url) {
    return null;
  }

  const match = url.match(/\/courses\/(\d+)/);
  if (!match) {
    return null;
  }

  const parsedId = Number(match[1]);
  return Number.isNaN(parsedId) ? null : parsedId;
}

function buildGmailComposeUrl(draft: EmailDraftComposer): string {
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    tf: '1',
    to: draft.to.trim(),
    su: draft.subject,
    body: draft.body,
  });

  return `https://mail.google.com/mail/?${params.toString()}`;
}

function buildOutlookComposeUrl(draft: EmailDraftComposer): string {
  const params = new URLSearchParams({
    path: '/mail/action/compose',
    to: draft.to.trim(),
    subject: draft.subject,
    body: draft.body,
    online: '1',
  });

  return `https://outlook.office.com/?${params.toString()}`;
}

function getSuggestedRecipient(contactInfo: CourseContactInfo | null): string {
  if (!contactInfo) {
    return '';
  }

  return (
    contactInfo.primaryContactEmail ||
    contactInfo.instructorEmail ||
    contactInfo.taEmail ||
    ''
  );
}

function getRecommendedComposeTarget(
  recipientEmail: string,
  contactInfo: CourseContactInfo | null
): ComposeTarget {
  const normalizedEmail = recipientEmail.trim().toLowerCase();

  if (normalizedEmail.endsWith('.edu')) {
    return 'outlook';
  }

  if (contactInfo?.recommendedComposeTarget === 'outlook') {
    return 'outlook';
  }

  return 'gmail';
}

function getPageUrl(metadata: PageMetadata | null): string {
  return metadata?.url || document.referrer || window.location.href;
}

export default function Chat() {
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentPageContext, setCurrentPageContext] = useState<string | null>(null);
  const [currentPageMetadata, setCurrentPageMetadata] = useState<PageMetadata | null>(null);
  const [courseContactInfo, setCourseContactInfo] = useState<CourseContactInfo | null>(null);
  const [draftComposer, setDraftComposer] = useState<EmailDraftComposer | null>(null);
  const [lastRecipientEmail, setLastRecipientEmail] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isExtensionMode = window.self !== window.top;

  const currentCanvasCourseId = parseCanvasCourseId(
    currentPageMetadata?.url || document.referrer || null
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, draftComposer]);

  useEffect(() => {
    if (!isExtensionMode) {
      return;
    }

    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'PAGE_CONTENT_RESPONSE') {
        console.log('[DEBUG] Received page content from parent:', event.data);
        setCurrentPageContext(event.data.content ?? null);
        setCurrentPageMetadata(event.data.metadata ?? null);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isExtensionMode]);

  useEffect(() => {
    if (!currentCanvasCourseId) {
      setCourseContactInfo(null);
      return;
    }

    let cancelled = false;

    void getCourseContactInfo(currentCanvasCourseId)
      .then((contactInfo) => {
        if (!cancelled) {
          setCourseContactInfo(contactInfo);
        }
      })
      .catch((fetchError) => {
        console.warn('[DEBUG] Failed to load course contact info:', fetchError);
        if (!cancelled) {
          setCourseContactInfo(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentCanvasCourseId]);

  const handleSendMessage = async () => {
    if (!inputMessage.trim()) {
      return;
    }

    if (isExtensionMode) {
      window.parent.postMessage({ type: 'REQUEST_PAGE_CONTENT' }, '*');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    const userMessage: Message = {
      id: Date.now(),
      role: 'user',
      content: inputMessage,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    const messageToSend = inputMessage;
    setInputMessage('');
    setIsLoading(true);
    setError(null);

    try {
      const response = await sendChatMessage({
        threadId,
        message: messageToSend,
        courseId: currentCanvasCourseId ?? undefined,
        contextType: currentCanvasCourseId ? 'course' : 'general',
        pageUrl: getPageUrl(currentPageMetadata),
        title: threadId ? undefined : currentPageMetadata?.title || 'Canvas AI Chat',
        pageContext: currentPageContext || undefined,
      });

      if (!threadId) {
        setThreadId(String(response.threadId));
      }

      setMessages(response.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
      setMessages((prev) => prev.filter((msg) => msg.id !== userMessage.id));
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage();
    }
  };

  const handleNewChat = () => {
    setThreadId(null);
    setMessages([]);
    setError(null);
    setDraftComposer(null);
  };

  const handleOpenDraftComposer = (message: Message) => {
    const parsedDraft = parseEmailDraft(message.content);
    if (!parsedDraft) {
      return;
    }

    setDraftComposer({
      sourceMessageId: message.id,
      to: getSuggestedRecipient(courseContactInfo) || lastRecipientEmail,
      subject: parsedDraft.subject,
      body: parsedDraft.body,
    });
    setError(null);
  };

  const handleDraftFieldChange = (
    field: keyof Omit<EmailDraftComposer, 'sourceMessageId'>,
    value: string
  ) => {
    setDraftComposer((currentDraft) => {
      if (!currentDraft) {
        return currentDraft;
      }

      const updatedDraft = {
        ...currentDraft,
        [field]: value,
      };

      if (field === 'to') {
        setLastRecipientEmail(value);
      }

      return updatedDraft;
    });
  };

  const handleOpenComposeWindow = (target: ComposeTarget) => {
    if (!draftComposer) {
      return;
    }

    if (!draftComposer.to.trim()) {
      setError('No course email was detected yet. Enter the professor or TA email before opening mail.');
      return;
    }

    const composeUrl =
      target === 'outlook'
        ? buildOutlookComposeUrl(draftComposer)
        : buildGmailComposeUrl(draftComposer);

    window.open(composeUrl, '_blank', 'noopener,noreferrer');
    setLastRecipientEmail(draftComposer.to.trim());
  };

  const recommendedComposeTarget = draftComposer
    ? getRecommendedComposeTarget(draftComposer.to, courseContactInfo)
    : 'gmail';
  const alternateComposeTarget = recommendedComposeTarget === 'gmail' ? 'outlook' : 'gmail';

  return (
    <div className="chat-container">
      {!isExtensionMode && (
        <div className="chat-header">
          <h2>Canvas AI Assistant</h2>
          {threadId && (
            <button onClick={handleNewChat} className="new-chat-button">
              New Chat
            </button>
          )}
        </div>
      )}

      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>Hi! How can I help you with Canvas today?</p>
          </div>
        )}

        {messages.map((message) => {
          const parsedEmailDraft =
            message.role === 'assistant' ? parseEmailDraft(message.content) : null;

          return (
            <div
              key={message.id}
              className={`message message-${message.role}`}
            >
              <div className="message-content">
                <div className="message-text">
                  {parsedEmailDraft ? (
                    <div className="email-draft-preview">
                      <p className="email-draft-preview-title">Email draft ready.</p>
                      <p className="email-draft-preview-subject">
                        <strong>Subject:</strong> {parsedEmailDraft.subject}
                      </p>
                      <div className="email-draft-preview-body">{parsedEmailDraft.body}</div>
                      <div className="email-draft-actions">
                        <button
                          type="button"
                          className="email-draft-button"
                          onClick={() => handleOpenDraftComposer(message)}
                        >
                          Review Draft
                        </button>
                      </div>
                    </div>
                  ) : (
                    <ReactMarkdown>{message.content}</ReactMarkdown>
                  )}
                </div>
                <div className="message-time">
                  {new Date(message.createdAt).toLocaleTimeString()}
                </div>
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="message message-assistant">
            <div className="message-content">
              <div className="typing-indicator">
                <span></span>
                <span></span>
                <span></span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {error && <div className="chat-error">{error}</div>}

      {draftComposer && (
        <div className="email-composer">
          <div className="email-composer-header">
            <div>
              <h3>Review Email Draft</h3>
              <p>Edit the draft, then open your mail composer.</p>
            </div>
            <button
              type="button"
              className="email-composer-close"
              onClick={() => setDraftComposer(null)}
            >
              Close
            </button>
          </div>

          <label className="email-composer-label">
            To
            <input
              className="email-composer-input"
              type="email"
              value={draftComposer.to}
              onChange={(e) => handleDraftFieldChange('to', e.target.value)}
              placeholder="professor@university.edu"
            />
          </label>

          <label className="email-composer-label">
            Subject
            <input
              className="email-composer-input"
              type="text"
              value={draftComposer.subject}
              onChange={(e) => handleDraftFieldChange('subject', e.target.value)}
            />
          </label>

          <label className="email-composer-label">
            Body
            <textarea
              className="email-composer-textarea"
              value={draftComposer.body}
              onChange={(e) => handleDraftFieldChange('body', e.target.value)}
              rows={8}
            />
          </label>

          <div className="email-composer-actions">
            <button
              type="button"
              className="gmail-open-button"
              onClick={() => handleOpenComposeWindow(recommendedComposeTarget)}
            >
              Open in {recommendedComposeTarget === 'outlook' ? 'Outlook' : 'Gmail'}
            </button>
            <button
              type="button"
              className="email-composer-secondary"
              onClick={() => handleOpenComposeWindow(alternateComposeTarget)}
            >
              Open in {alternateComposeTarget === 'outlook' ? 'Outlook' : 'Gmail'}
            </button>
            <button
              type="button"
              className="email-composer-secondary"
              onClick={() => setDraftComposer(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="chat-input-container">
        <textarea
          ref={inputRef}
          className="chat-input"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          onKeyPress={handleKeyPress}
          placeholder="Ask about assignments, deadlines, courses..."
          rows={2}
          disabled={isLoading}
        />
        <button
          className="chat-send-button"
          onClick={() => void handleSendMessage()}
          disabled={isLoading || !inputMessage.trim()}
        >
          {isLoading ? '...' : 'Send'}
        </button>
      </div>

      {import.meta.env.DEV && (
        <div className="chat-debug">
          Thread ID: {threadId || 'null (new conversation)'} | Canvas Course ID:{' '}
          {currentCanvasCourseId || 'unknown'}
        </div>
      )}
    </div>
  );
}
