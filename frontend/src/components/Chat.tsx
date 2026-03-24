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

  // ========================================
  // Effects
  // ========================================

  // Scroll to bottom when messages are added
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ========================================
  // Core Logic: Send Message
  // ========================================

  const handleSendMessage = async () => {
    // Prevent empty messages
    if (!inputMessage.trim()) return;

    // Optimistic UI update: immediately display user message
    const userMessage: Message = {
      id: Date.now(), // Temporary ID
      role: 'user',
      content: inputMessage,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputMessage('');
    setIsLoading(true);
    setError(null);

    try {
      // ========================================
      // 1. First message: threadId = null
      // 2. Subsequent messages: use saved threadId
      // ========================================
      const response = await sendChatMessage({
        threadId: threadId, // null = new conversation, string = existing conversation
        message: inputMessage,
        courseId: undefined, // Pass via props if needed
        contextType: 'general',
        pageUrl: window.location.href,
        title: threadId ? undefined : 'Canvas AI Chat', // Set title only for new conversations
      });

      // ========================================
      // 3. Save threadId from response to state
      // ========================================
      if (!threadId) {
        setThreadId(String(response.threadId));
      }

      // ========================================
      // 4. Replace with full message list from server
      //    (Trust server response instead of optimistic update)
      // ========================================
      setMessages(response.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
      console.error('Chat error:', err);

      // Rollback optimistic update on error
      setMessages((prev) => prev.filter((msg) => msg.id !== userMessage.id));
    } finally {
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
