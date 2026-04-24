import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { getCourseContactInfo, sendChatMessage } from '../api/chatApi';
import {
  AssistantPayload,
  ChatUiEffect,
  CourseContactInfo,
  CourseContactPerson,
  Message,
  PageMetadata,
} from '../types/chat';
import '../styles/Chat.css';

interface ParsedEmailDraft {
  subject: string;
  body: string;
}

interface ParsedPiazzaDraft {
  title: string;
  body: string;
}

interface ParsedPiazzaCourseMetadata {
  canvasCourseId: number | null;
  courseName: string | null;
  piazzaCanvasUrl: string | null;
}

interface ParsedEmailRecipient {
  name: string;
  email: string;
  role: string;
}

interface ParsedEmailDraftPayload extends ParsedEmailDraft {
  recipient: ParsedEmailRecipient | null;
}

interface ParsedPiazzaDraftPayload extends ParsedPiazzaDraft {
  course: ParsedPiazzaCourseMetadata | null;
}

interface AssistantMessageLike {
  content: string;
  assistantPayload?: AssistantPayload | null;
}

interface EmailDraftComposer extends ParsedEmailDraft {
  to: string;
  sourceMessageId: number;
}

interface PiazzaDraftComposer extends ParsedPiazzaDraft {
  sourceMessageId: number;
  canvasCourseId: number | null;
  courseName: string | null;
  piazzaCanvasUrl: string | null;
}

type ComposeTarget = 'gmail' | 'outlook';

const EMAIL_DRAFT_PATTERN = /EMAIL_DRAFT\s*Subject:\s*(.+?)\s*Body:\s*([\s\S]*?)\s*END_EMAIL_DRAFT/s;
const PIAZZA_DRAFT_PATTERN = /PIAZZA_DRAFT\s*Title:\s*(.+?)\s*Body:\s*([\s\S]*?)\s*END_PIAZZA_DRAFT/s;
const PIAZZA_COURSE_PATTERN =
  /PIAZZA_COURSE\s*CanvasCourseId:\s*(\d+)\s*CourseName:\s*(.*?)\s*PiazzaCanvasUrl:\s*(.*?)\s*END_PIAZZA_COURSE/s;
const EMAIL_RECIPIENT_PATTERN =
  /EMAIL_RECIPIENT\s*Name:\s*(.*?)\s*Email:\s*(.*?)\s*Role:\s*(.*?)\s*END_EMAIL_RECIPIENT/s;
const PAGE_CONTEXT_MAX_AGE_MS = 15_000;
const PAGE_CONTEXT_REQUEST_TIMEOUT_MS = 1_500;
const CONTACT_NAME_STOP_WORDS = new Set([
  'professor',
  'prof',
  'instructor',
  'lecturer',
  'faculty',
  'teaching',
  'assistant',
  'course',
  'staff',
  'ta',
  'dr',
]);

interface PageContextSnapshot {
  content: string | null;
  metadata: PageMetadata | null;
  receivedAt: number;
}

type ExtensionRefreshTarget = 'todo' | 'reminder';
const EXTENSION_REFRESH_TARGETS = new Set<ExtensionRefreshTarget>(['todo', 'reminder']);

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

function parseEmailRecipient(content: string): ParsedEmailRecipient | null {
  const match = content.match(EMAIL_RECIPIENT_PATTERN);

  if (!match) {
    return null;
  }

  const name = match[1].trim();
  const email = match[2].trim();
  const role = match[3].trim();

  if (!email) {
    return null;
  }

  return { name, email, role };
}

function parsePiazzaDraft(content: string): ParsedPiazzaDraft | null {
  const match = content.match(PIAZZA_DRAFT_PATTERN);

  if (!match) {
    return null;
  }

  const title = match[1].trim();
  const body = match[2].trim();

  if (!title || !body) {
    return null;
  }

  return { title, body };
}

function parsePiazzaCourseMetadata(content: string): ParsedPiazzaCourseMetadata | null {
  const match = content.match(PIAZZA_COURSE_PATTERN);

  if (!match) {
    return null;
  }

  const canvasCourseId = Number(match[1]);
  if (Number.isNaN(canvasCourseId)) {
    return null;
  }

  const courseName = match[2].trim();
  const piazzaCanvasUrl = match[3].trim();

  return {
    canvasCourseId,
    courseName,
    piazzaCanvasUrl: piazzaCanvasUrl || null,
  };
}

function getEmailDraftPayload(message: AssistantMessageLike): ParsedEmailDraftPayload | null {
  if (
    message.assistantPayload?.type === 'email_draft' &&
    message.assistantPayload.subject &&
    message.assistantPayload.body
  ) {
    return {
      subject: message.assistantPayload.subject,
      body: message.assistantPayload.body,
      recipient: message.assistantPayload.recipient
        ? {
            name: message.assistantPayload.recipient.name ?? '',
            email: message.assistantPayload.recipient.email,
            role: message.assistantPayload.recipient.role ?? '',
          }
        : null,
    };
  }

  const parsedDraft = parseEmailDraft(message.content);
  if (!parsedDraft) {
    return null;
  }

  return {
    ...parsedDraft,
    recipient: parseEmailRecipient(message.content),
  };
}

function getPiazzaDraftPayload(message: AssistantMessageLike): ParsedPiazzaDraftPayload | null {
  if (
    message.assistantPayload?.type === 'piazza_draft' &&
    message.assistantPayload.title &&
    message.assistantPayload.body
  ) {
    return {
      title: message.assistantPayload.title,
      body: message.assistantPayload.body,
      course: message.assistantPayload.course
        ? {
            canvasCourseId: message.assistantPayload.course.canvasCourseId,
            courseName: message.assistantPayload.course.courseName,
            piazzaCanvasUrl: message.assistantPayload.course.piazzaCanvasUrl,
          }
        : null,
    };
  }

  const parsedDraft = parsePiazzaDraft(message.content);
  if (!parsedDraft) {
    return null;
  }

  return {
    ...parsedDraft,
    course: parsePiazzaCourseMetadata(message.content),
  };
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

function requestExtensionUiRefresh(
  targets: ExtensionRefreshTarget[] = ['todo', 'reminder']
): void {
  if (window.self === window.top || !window.parent) {
    return;
  }

  window.parent.postMessage(
    {
      type: 'REFRESH_EXTENSION_UI',
      targets,
    },
    '*'
  );
}

function getExtensionRefreshTargets(uiEffects: ChatUiEffect[] | undefined): ExtensionRefreshTarget[] {
  const refreshTargets = new Set<ExtensionRefreshTarget>();

  for (const effect of uiEffects ?? []) {
    if (effect?.action !== 'refresh') {
      continue;
    }

    if (EXTENSION_REFRESH_TARGETS.has(effect.target as ExtensionRefreshTarget)) {
      refreshTargets.add(effect.target as ExtensionRefreshTarget);
    }
  }

  return [...refreshTargets];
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
    to: draft.to.trim(),
    subject: draft.subject,
    body: draft.body,
  });

  // Outlook compose links are more reliable when spaces stay percent-encoded
  // instead of using the `+` form emitted by URLSearchParams.
  const query = params.toString().replace(/\+/g, '%20');

  return `https://outlook.office.com/mail/deeplink/compose?${query}`;
}

function getChromeRuntimeApi() {
  const chromeApi = (globalThis as { chrome?: any }).chrome;
  return chromeApi?.runtime?.sendMessage ? chromeApi : null;
}

function sendRuntimeMessage<T>(message: unknown): Promise<T> {
  const chromeApi = getChromeRuntimeApi();
  if (!chromeApi) {
    return Promise.reject(new Error('Chrome extension messaging is unavailable.'));
  }

  return new Promise<T>((resolve, reject) => {
    chromeApi.runtime.sendMessage(message, (response: T) => {
      const runtimeError = chromeApi.runtime.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message));
        return;
      }

      resolve(response);
    });
  });
}

function getSuggestedRecipient(contactInfo: CourseContactInfo | null): string {
  if (!contactInfo) {
    return '';
  }

  const firstInstructorEmail = contactInfo.instructors?.find((contact) => contact.email)?.email;
  const firstTaEmail = contactInfo.tas?.find((contact) => contact.email)?.email;

  return (
    contactInfo.primaryContactEmail ||
    firstInstructorEmail ||
    firstTaEmail ||
    contactInfo.instructorEmail ||
    contactInfo.taEmail ||
    ''
  );
}

function getSelectableRecipients(contactInfo: CourseContactInfo | null): CourseContactPerson[] {
  if (!contactInfo) {
    return [];
  }

  const contacts = [...(contactInfo.instructors || []), ...(contactInfo.tas || [])];
  const seen = new Set<string>();

  return contacts.filter((contact) => {
    const email = contact.email?.trim();
    if (!email) {
      return false;
    }

    const key = email.toLowerCase();
    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function hasKnownRecipient(contactInfo: CourseContactInfo | null): boolean {
  return Boolean(
    getSuggestedRecipient(contactInfo) || getSelectableRecipients(contactInfo).length > 0
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeMatchText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function getContactNameTokens(contact: CourseContactPerson): string[] {
  const normalizedName = normalizeMatchText(contact.name ?? '');

  return normalizedName
    .split(/[^a-z0-9]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !CONTACT_NAME_STOP_WORDS.has(token));
}

function containsWholeWord(text: string, token: string): boolean {
  if (!token) {
    return false;
  }

  const pattern = new RegExp(`\\b${escapeRegExp(token)}\\b`, 'i');
  return pattern.test(text);
}

function scoreRecipientAgainstText(text: string, contact: CourseContactPerson): number {
  const normalizedText = normalizeMatchText(text);
  if (!normalizedText.trim() || !contact.email) {
    return 0;
  }

  let score = 0;
  const normalizedEmail = normalizeMatchText(contact.email);
  if (normalizedEmail && normalizedText.includes(normalizedEmail)) {
    score += 200;
  }

  const normalizedName = normalizeMatchText(contact.name ?? '');
  if (normalizedName && normalizedText.includes(normalizedName)) {
    score += 140;
  }

  const tokens = getContactNameTokens(contact);
  if (tokens.length > 0) {
    const lastToken = tokens[tokens.length - 1];
    if (containsWholeWord(normalizedText, lastToken)) {
      score += 80;
    }

    for (const token of tokens.slice(0, -1)) {
      if (containsWholeWord(normalizedText, token)) {
        score += 25;
      }
    }
  }

  return score;
}

function findRecipientFromText(
  text: string,
  recipients: CourseContactPerson[]
): string | null {
  if (!text.trim()) {
    return null;
  }

  let bestMatch: { email: string; score: number } | null = null;
  let secondBestScore = 0;

  for (const recipient of recipients) {
    const email = recipient.email?.trim();
    if (!email) {
      continue;
    }

    const score = scoreRecipientAgainstText(text, recipient);
    if (score <= 0) {
      continue;
    }

    if (!bestMatch || score > bestMatch.score) {
      secondBestScore = bestMatch?.score ?? 0;
      bestMatch = { email, score };
    } else if (score > secondBestScore) {
      secondBestScore = score;
    }
  }

  if (!bestMatch || bestMatch.score === secondBestScore) {
    return null;
  }

  return bestMatch.email;
}

function findPreviousUserMessage(messages: Message[], assistantMessageId: number): Message | null {
  const messageIndex = messages.findIndex((message) => message.id === assistantMessageId);
  if (messageIndex <= 0) {
    return null;
  }

  for (let index = messageIndex - 1; index >= 0; index -= 1) {
    if (messages[index].role === 'user') {
      return messages[index];
    }
  }

  return null;
}

function inferDraftRecipient(
  contactInfo: CourseContactInfo | null,
  messages: Message[],
  assistantMessage: Message,
  parsedDraft: ParsedEmailDraft,
  fallbackRecipient: string
): string {
  const selectableRecipients = getSelectableRecipients(contactInfo);
  if (selectableRecipients.length === 0) {
    return fallbackRecipient;
  }

  const previousUserMessage = findPreviousUserMessage(messages, assistantMessage.id);
  const candidateTexts = [
    previousUserMessage?.content ?? '',
    parsedDraft.subject,
    parsedDraft.body,
    assistantMessage.content,
  ];

  for (const candidateText of candidateTexts) {
    const matchedRecipient = findRecipientFromText(candidateText, selectableRecipients);
    if (matchedRecipient) {
      return matchedRecipient;
    }
  }

  return getSuggestedRecipient(contactInfo) || fallbackRecipient;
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
  const [piazzaDraftComposer, setPiazzaDraftComposer] = useState<PiazzaDraftComposer | null>(null);
  const [piazzaDraftCopied, setPiazzaDraftCopied] = useState(false);
  const [isOpeningPiazzaDraft, setIsOpeningPiazzaDraft] = useState(false);
  const [lastRecipientEmail, setLastRecipientEmail] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isSendingRef = useRef(false);
  const pageContextSnapshotRef = useRef<PageContextSnapshot>({
    content: null,
    metadata: null,
    receivedAt: 0,
  });
  const pendingPageContextResolverRef = useRef<((snapshot: PageContextSnapshot) => void) | null>(null);
  const pendingPageContextTimeoutRef = useRef<number | null>(null);
  const pendingPageContextPromiseRef = useRef<Promise<PageContextSnapshot> | null>(null);
  const isExtensionMode = window.self !== window.top;

  const currentCanvasCourseId = parseCanvasCourseId(
    currentPageMetadata?.url || document.referrer || null
  );

  const refreshCourseContactInfo = async (
    canvasCourseId: number
  ): Promise<CourseContactInfo | null> => {
    try {
      const refreshedContactInfo = await getCourseContactInfo(canvasCourseId);
      setCourseContactInfo(refreshedContactInfo);
      return refreshedContactInfo;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, draftComposer, piazzaDraftComposer]);

  useEffect(() => {
    if (!isExtensionMode) {
      return;
    }

    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'PAGE_CONTENT_RESPONSE') {
        const snapshot = {
          content: event.data.content ?? null,
          metadata: event.data.metadata ?? null,
          receivedAt: Date.now(),
        };

        pageContextSnapshotRef.current = snapshot;
        setCurrentPageContext(snapshot.content);
        setCurrentPageMetadata(snapshot.metadata);

        if (pendingPageContextTimeoutRef.current !== null) {
          window.clearTimeout(pendingPageContextTimeoutRef.current);
          pendingPageContextTimeoutRef.current = null;
        }

        pendingPageContextResolverRef.current?.(snapshot);
        pendingPageContextResolverRef.current = null;
        pendingPageContextPromiseRef.current = null;
      }
    };

    window.addEventListener('message', handleMessage);
    window.parent.postMessage({ type: 'REQUEST_PAGE_CONTENT' }, '*');

    return () => {
      window.removeEventListener('message', handleMessage);

      if (pendingPageContextTimeoutRef.current !== null) {
        window.clearTimeout(pendingPageContextTimeoutRef.current);
      }

      pendingPageContextResolverRef.current = null;
      pendingPageContextPromiseRef.current = null;
    };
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
      .catch(() => {
        if (!cancelled) {
          setCourseContactInfo(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentCanvasCourseId]);

  const requestFreshPageContext = () => {
    if (!isExtensionMode) {
      return Promise.resolve(pageContextSnapshotRef.current);
    }

    if (pendingPageContextPromiseRef.current) {
      return pendingPageContextPromiseRef.current;
    }

    pendingPageContextPromiseRef.current = new Promise<PageContextSnapshot>((resolve) => {
      pendingPageContextResolverRef.current = resolve;
      pendingPageContextTimeoutRef.current = window.setTimeout(() => {
        pendingPageContextTimeoutRef.current = null;
        pendingPageContextResolverRef.current = null;
        pendingPageContextPromiseRef.current = null;
        resolve(pageContextSnapshotRef.current);
      }, PAGE_CONTEXT_REQUEST_TIMEOUT_MS);

      window.parent.postMessage({ type: 'REQUEST_PAGE_CONTENT' }, '*');
    });

    return pendingPageContextPromiseRef.current;
  };

  const getPageContextForSend = async () => {
    const snapshot = pageContextSnapshotRef.current;
    const hasCachedContext = Boolean(snapshot.content || snapshot.metadata);
    const isFresh = Date.now() - snapshot.receivedAt < PAGE_CONTEXT_MAX_AGE_MS;

    if (hasCachedContext) {
      if (!isFresh) {
        void requestFreshPageContext();
      }

      return snapshot;
    }

    return requestFreshPageContext();
  };

  const handleSendMessage = async () => {
    const messageToSend = inputMessage.trim();
    if (!messageToSend || isSendingRef.current) {
      return;
    }

    isSendingRef.current = true;

    const userMessage: Message = {
      id: Date.now(),
      role: 'user',
      content: messageToSend,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputMessage('');
    setIsLoading(true);
    setError(null);

    try {
      if (isExtensionMode) {
        await new Promise<void>((resolve) => {
          window.requestAnimationFrame(() => resolve());
        });
      }

      const pageContextSnapshot = await getPageContextForSend();
      const canvasCourseId = parseCanvasCourseId(
        pageContextSnapshot.metadata?.url || currentPageMetadata?.url || document.referrer || null
      );

      const response = await sendChatMessage({
        threadId,
        message: messageToSend,
        courseId: canvasCourseId ?? undefined,
        contextType: canvasCourseId ? 'course' : 'general',
        pageUrl: getPageUrl(pageContextSnapshot.metadata || currentPageMetadata),
        title: threadId ? undefined : pageContextSnapshot.metadata?.title || currentPageMetadata?.title || 'Canvas AI Chat',
        pageContext: pageContextSnapshot.content || currentPageContext || undefined,
      });

      if (!threadId && response.threadId !== null) {
        setThreadId(String(response.threadId));
      }

      if (response.messages.length > 0) {
        setMessages(response.messages);
      } else if (response.answer) {
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now() + 1,
            role: 'assistant',
            content: response.answer,
            createdAt: new Date().toISOString(),
            assistantPayload: response.assistantPayload ?? null,
          },
        ]);
      }

      const latestAssistantMessage = [...response.messages]
        .reverse()
        .find((message) => message.role === 'assistant');
      const latestAssistant = {
        content: latestAssistantMessage?.content || response.answer || '',
        assistantPayload: latestAssistantMessage?.assistantPayload || response.assistantPayload || null,
      };
      const parsedLatestEmailDraft = getEmailDraftPayload(latestAssistant);
      const refreshTargets = getExtensionRefreshTargets(response.uiEffects);
      const parsedLatestRecipient = parsedLatestEmailDraft?.recipient || null;

      if (refreshTargets.length > 0) {
        requestExtensionUiRefresh(refreshTargets);
      }

      if (parsedLatestRecipient?.email) {
        setLastRecipientEmail(parsedLatestRecipient.email);
      }

      if (
        canvasCourseId &&
        parsedLatestEmailDraft &&
        (!parsedLatestRecipient?.email || !hasKnownRecipient(courseContactInfo))
      ) {
        void refreshCourseContactInfo(canvasCourseId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
      setMessages((prev) => prev.filter((msg) => msg.id !== userMessage.id));
    } finally {
      isSendingRef.current = false;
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
    setPiazzaDraftComposer(null);
    setPiazzaDraftCopied(false);
    setIsOpeningPiazzaDraft(false);
  };

  const handleOpenDraftComposer = async (message: Message) => {
    const parsedDraft = getEmailDraftPayload(message);
    if (!parsedDraft) {
      return;
    }
    const parsedRecipient = parsedDraft.recipient;
    let effectiveContactInfo = courseContactInfo;

    if (
      !parsedRecipient?.email &&
      currentCanvasCourseId &&
      !lastRecipientEmail &&
      !hasKnownRecipient(courseContactInfo)
    ) {
      effectiveContactInfo =
        (await refreshCourseContactInfo(currentCanvasCourseId)) || courseContactInfo;
    }

    const fallbackRecipient = lastRecipientEmail || getSuggestedRecipient(effectiveContactInfo);

    setDraftComposer({
      sourceMessageId: message.id,
      to:
        parsedRecipient?.email ||
        inferDraftRecipient(
          effectiveContactInfo,
          messages,
          message,
          parsedDraft,
          fallbackRecipient
        ),
      subject: parsedDraft.subject,
      body: parsedDraft.body,
    });
    setPiazzaDraftComposer(null);
    setPiazzaDraftCopied(false);
    setError(null);
  };

  const handleOpenPiazzaDraftComposer = (message: Message) => {
    const parsedDraft = getPiazzaDraftPayload(message);
    if (!parsedDraft) {
      return;
    }
    const parsedCourseMetadata = parsedDraft.course;

    setPiazzaDraftComposer({
      sourceMessageId: message.id,
      title: parsedDraft.title,
      body: parsedDraft.body,
      canvasCourseId: parsedCourseMetadata?.canvasCourseId ?? currentCanvasCourseId,
      courseName: parsedCourseMetadata?.courseName ?? null,
      piazzaCanvasUrl: parsedCourseMetadata?.piazzaCanvasUrl ?? null,
    });
    setDraftComposer(null);
    setPiazzaDraftCopied(false);
    setIsOpeningPiazzaDraft(false);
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

  const handlePiazzaDraftFieldChange = (
    field: keyof Omit<PiazzaDraftComposer, 'sourceMessageId'>,
    value: string
  ) => {
    setPiazzaDraftComposer((currentDraft) => {
      if (!currentDraft) {
        return currentDraft;
      }

      return {
        ...currentDraft,
        [field]: value,
      };
    });
    setPiazzaDraftCopied(false);
  };

  const handleCopyPiazzaDraft = async () => {
    if (!piazzaDraftComposer) {
      return;
    }

    try {
      await navigator.clipboard.writeText(
        `Title: ${piazzaDraftComposer.title}\n\n${piazzaDraftComposer.body}`
      );
      setPiazzaDraftCopied(true);
      setError(null);
    } catch {
      setError('Failed to copy the Piazza draft to your clipboard.');
    }
  };

  const handleOpenPiazzaDraft = async () => {
    if (!piazzaDraftComposer) {
      return;
    }

    if (!isExtensionMode) {
      setError('Open in Piazza is only available from the Canvas extension.');
      return;
    }

    if (!piazzaDraftComposer.canvasCourseId && !piazzaDraftComposer.piazzaCanvasUrl) {
      setError('This draft is missing the target course information. Ask the chat which course to post to first.');
      return;
    }

    setIsOpeningPiazzaDraft(true);

    try {
      const response = await sendRuntimeMessage<{ success?: boolean; error?: string }>({
        type: 'openPiazzaDraft',
        draft: {
          title: piazzaDraftComposer.title,
          body: piazzaDraftComposer.body,
          courseName: piazzaDraftComposer.courseName,
          canvasCourseId: piazzaDraftComposer.canvasCourseId,
          piazzaCanvasUrl: piazzaDraftComposer.piazzaCanvasUrl,
          sourcePageUrl: getPageUrl(currentPageMetadata),
        },
      });

      if (!response?.success) {
        throw new Error(response?.error || 'Could not open the Piazza page for this course.');
      }

      setError(null);
      setPiazzaDraftCopied(false);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'Failed to open Piazza.');
    } finally {
      setIsOpeningPiazzaDraft(false);
    }
  };

  const recommendedComposeTarget = draftComposer
    ? getRecommendedComposeTarget(draftComposer.to, courseContactInfo)
    : 'gmail';
  const alternateComposeTarget = recommendedComposeTarget === 'gmail' ? 'outlook' : 'gmail';
  const selectableRecipients = getSelectableRecipients(courseContactInfo);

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
        {messages.map((message) => {
          const parsedEmailDraft =
            message.role === 'assistant' ? getEmailDraftPayload(message) : null;
          const parsedPiazzaDraft =
            message.role === 'assistant' ? getPiazzaDraftPayload(message) : null;

          return (
            <div
              key={message.id}
              className={`message message-${message.role}`}
            >
              <div className="message-content">
                <div className="message-text">
                  {parsedEmailDraft ? (
                    <div className="assistant-draft-card">
                      <div className="assistant-draft-badge">Email draft ready</div>
                      <div className="assistant-draft-field">
                        <span>Subject</span>
                        <strong>{parsedEmailDraft.subject}</strong>
                      </div>
                      <div className="assistant-draft-field assistant-draft-body">
                        <span>Body</span>
                        <div>{parsedEmailDraft.body}</div>
                      </div>
                      <div className="assistant-draft-actions">
                        <button
                          type="button"
                          className="assistant-draft-button"
                          onClick={() => handleOpenDraftComposer(message)}
                        >
                          Review Draft
                        </button>
                      </div>
                    </div>
                  ) : parsedPiazzaDraft ? (
                    <div className="assistant-draft-card">
                      <div className="assistant-draft-badge assistant-draft-badge-piazza">
                        Piazza draft ready
                      </div>
                      <div className="assistant-draft-field">
                        <span>Title</span>
                        <strong>{parsedPiazzaDraft.title}</strong>
                      </div>
                      <div className="assistant-draft-field assistant-draft-body">
                        <span>Body</span>
                        <div>{parsedPiazzaDraft.body}</div>
                      </div>
                      <div className="assistant-draft-actions">
                        <button
                          type="button"
                          className="assistant-draft-button"
                          onClick={() => handleOpenPiazzaDraftComposer(message)}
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

          {courseContactInfo && (
            <div className="email-contact-summary">
              <div className="email-contact-summary-item">
                <span>Course</span>
                <strong>{courseContactInfo.courseName}</strong>
              </div>
              {courseContactInfo.preferredContactMethod && (
                <div className="email-contact-summary-item">
                  <span>Preferred contact</span>
                  <strong>{courseContactInfo.preferredContactMethod}</strong>
                </div>
              )}
              {courseContactInfo.preferredContactNotes && (
                <div className="email-contact-note">{courseContactInfo.preferredContactNotes}</div>
              )}
              {selectableRecipients.length > 0 && (
                <div className="email-recipient-pills">
                  {selectableRecipients.map((contact) => (
                    <button
                      key={contact.email}
                      type="button"
                      className="email-recipient-pill"
                      onClick={() => handleDraftFieldChange('to', contact.email ?? '')}
                    >
                      {contact.name ? `${contact.name}: ` : ''}{contact.email}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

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

      {piazzaDraftComposer && (
        <div className="email-composer">
          <div className="email-composer-header">
            <div>
              <h3>Review Piazza Draft</h3>
              <p>Edit the draft, then open the course Piazza page to review before posting.</p>
            </div>
            <button
              type="button"
              className="email-composer-close"
              onClick={() => {
                setPiazzaDraftComposer(null);
                setPiazzaDraftCopied(false);
                setIsOpeningPiazzaDraft(false);
              }}
            >
              Close
            </button>
          </div>

          <label className="email-composer-label">
            Title
            <input
              className="email-composer-input"
              type="text"
              value={piazzaDraftComposer.title}
              onChange={(e) => handlePiazzaDraftFieldChange('title', e.target.value)}
            />
          </label>

          <label className="email-composer-label">
            Body
            <textarea
              className="email-composer-textarea"
              value={piazzaDraftComposer.body}
              onChange={(e) => handlePiazzaDraftFieldChange('body', e.target.value)}
              rows={8}
            />
          </label>

          <div className="email-composer-actions">
            <button
              type="button"
              className="piazza-open-button"
              onClick={() => void handleOpenPiazzaDraft()}
              disabled={isOpeningPiazzaDraft}
            >
              {isOpeningPiazzaDraft ? 'Opening Piazza...' : 'Open in Piazza'}
            </button>
            <button
              type="button"
              className="discussion-copy-button"
              onClick={() => void handleCopyPiazzaDraft()}
            >
              {piazzaDraftCopied ? 'Copied' : 'Copy Draft'}
            </button>
            <button
              type="button"
              className="email-composer-secondary"
              onClick={() => {
                setPiazzaDraftComposer(null);
                setPiazzaDraftCopied(false);
                setIsOpeningPiazzaDraft(false);
              }}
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
          placeholder="Message Canvas AI..."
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
