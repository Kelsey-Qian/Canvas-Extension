import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import { sendChatMessage } from '../api/chatApi';
import { Message } from '../types/chat';
import '../styles/Chat.css';

export default function Chat() {
  // ========================================
  // State Management (Clearly Defined)
  // ========================================

  // Conversation thread ID (null = new conversation, string = existing conversation)
  const [threadId, setThreadId] = useState<string | null>(null);

  // Message history
  const [messages, setMessages] = useState<Message[]>([]);

  // Current input message
  const [inputMessage, setInputMessage] = useState('');

  // Loading state (API call in progress)
  const [isLoading, setIsLoading] = useState(false);

  // Error state
  const [error, setError] = useState<string | null>(null);

  // Ref for auto-scroll functionality
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Check if running inside Chrome Extension iframe
  const isExtensionMode = window.self !== window.top;

  // Current page context (populated when user requests it)
  const [currentPageContext, setCurrentPageContext] = useState<string | null>(null);

  // ========================================
  // Effects
  // ========================================

  // Scroll to bottom when messages are added
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Listen for page content responses from parent (Content Script)
  useEffect(() => {
    if (!isExtensionMode) return;

    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'PAGE_CONTENT_RESPONSE') {
        console.log('[DEBUG] Received page content from parent:', event.data);
        setCurrentPageContext(event.data.content);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isExtensionMode]);

  // ========================================
  // Core Logic: Send Message
  // ========================================

  const handleSendMessage = async () => {
    console.log('[DEBUG] handleSendMessage called');

    // Prevent empty messages
    if (!inputMessage.trim()) {
      console.log('[DEBUG] Empty message, returning');
      return;
    }

    console.log('[DEBUG] Input message:', inputMessage);

    // Request current page content if in extension mode
    if (isExtensionMode) {
      console.log('[DEBUG] Requesting page content from parent');
      window.parent.postMessage({ type: 'REQUEST_PAGE_CONTENT' }, '*');

      // Wait a bit for response (simple approach)
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    // Optimistic UI update: immediately display user message
    const userMessage: Message = {
      id: Date.now(), // Temporary ID
      role: 'user',
      content: inputMessage,
      createdAt: new Date().toISOString(),
    };

    console.log('[DEBUG] Setting optimistic message');
    setMessages((prev) => [...prev, userMessage]);
    const messageToSend = inputMessage; // Save before clearing
    setInputMessage('');
    setIsLoading(true);
    setError(null);

    try {
      // ========================================
      // 1. First message: threadId = null
      // 2. Subsequent messages: use saved threadId
      // ========================================
      console.log('[DEBUG] Sending message to API, threadId:', threadId);
      console.log('[DEBUG] Page context:', currentPageContext ? 'Available (' + currentPageContext.length + ' chars)' : 'None');

      const response = await sendChatMessage({
        threadId: threadId, // null = new conversation, string = existing conversation
        message: messageToSend,
        courseId: undefined, // Pass via props if needed
        contextType: 'general',
        pageUrl: window.location.href,
        title: threadId ? undefined : 'Canvas AI Chat', // Set title only for new conversations
        pageContext: currentPageContext || undefined, // Include page context if available
      });

      console.log('[DEBUG] API response received:', response);

      // ========================================
      // 3. Save threadId from response to state
      // ========================================
      if (!threadId) {
        console.log('[DEBUG] Setting threadId:', response.threadId);
        setThreadId(String(response.threadId));
      }

      // ========================================
      // 4. Replace with full message list from server
      //    (Trust server response instead of optimistic update)
      // ========================================
      console.log('[DEBUG] Setting messages from response:', response.messages);
      setMessages(response.messages);
    } catch (err) {
      console.error('[DEBUG] Error caught:', err);
      setError(err instanceof Error ? err.message : 'Failed to send message');
      console.error('Chat error:', err);

      // Rollback optimistic update on error
      setMessages((prev) => prev.filter((msg) => msg.id !== userMessage.id));
    } finally {
      console.log('[DEBUG] Finally block, setting isLoading to false');
      setIsLoading(false);
    }
  };

  // ========================================
  // UI Helper: Send with Enter key
  // ========================================

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // ========================================
  // UI Helper: Start new chat
  // ========================================

  const handleNewChat = () => {
    setThreadId(null);
    setMessages([]);
    setError(null);
  };

  // ========================================
  // UI Rendering
  // ========================================

  return (
    <div className="chat-container">
      {/* Header (hidden in extension mode to avoid duplication) */}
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

      {/* Message Area */}
      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>Hi! How can I help you with Canvas today?</p>
          </div>
        )}

        {messages.map((message) => (
          <div
            key={message.id}
            className={`message message-${message.role}`}
          >
            <div className="message-content">
              <div className="message-text">
                <ReactMarkdown>{message.content}</ReactMarkdown>
              </div>
              <div className="message-time">
                {new Date(message.createdAt).toLocaleTimeString()}
              </div>
            </div>
          </div>
        ))}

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

      {/* Error Message */}
      {error && (
        <div className="chat-error">
          {error}
        </div>
      )}

      {/* Input Area */}
      <div className="chat-input-container">
        <textarea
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
          onClick={handleSendMessage}
          disabled={isLoading || !inputMessage.trim()}
        >
          {isLoading ? '...' : 'Send'}
        </button>
      </div>

      {/* Debug Info (development only) */}
      {import.meta.env.DEV && (
        <div className="chat-debug">
          Thread ID: {threadId || 'null (new conversation)'}
        </div>
      )}
    </div>
  );
}
