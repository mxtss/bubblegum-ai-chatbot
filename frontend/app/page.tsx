
"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";
import AuthPanel from "@/components/AuthPanel";
import { apiRequest } from "@/lib/api";

type Message = {
  id?: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  feedback?: "up" | "down" | null;
  attachments?: Array<{ name: string; type: string; size?: number }>;
};
type ApiMessage = Omit<Message, "timestamp"> & {
  created_at?: string;
  timestamp?: string;
};
type Conversation = { id: string; title: string; category?: string };
type ChatCategory = "general" | "study" | "coding" | "creative";
type ChatAttachment = { name: string; type: string; data_url: string };
type AdminAnalytics = {
  users: number;
  conversations: number;
  messages: number;
  positive_feedback: number;
  negative_feedback: number;
  recent_conversations: Array<{ title: string; category: string; updated_at: string | null }>;
};
type Theme = "bubblegum" | "light" | "dark";

const chatCategories: Array<[ChatCategory, string]> = [
  ["general", "General"],
  ["study", "Study"],
  ["coding", "Coding"],
  ["creative", "Creative"]
];

const SOCKET_URL = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:5000/api").replace(/\/api\/?$/, "");
const DISPLAY_TIME_ZONE = "Asia/Kolkata";
const AI_VISION_ENABLED = process.env.NEXT_PUBLIC_AI_VISION_ENABLED === "true";

function timestampFromMessageId(id?: string) {
  if (!id || !/^[\da-f]{24}$/i.test(id)) return undefined;

  const seconds = Number.parseInt(id.slice(0, 8), 16);
  return Number.isFinite(seconds) ? new Date(seconds * 1000).toISOString() : undefined;
}

function normalizeTimestamp(timestamp?: string) {
  if (!timestamp) return undefined;
  return /(?:Z|[+-]\d{2}:?\d{2})$/.test(timestamp) ? timestamp : `${timestamp}Z`;
}

function normalizeMessage(message: ApiMessage): Message {
  return {
    id: message.id,
    role: message.role,
    content: message.content,
    feedback: message.feedback ?? null,
    attachments: message.attachments ?? [],
    timestamp:
      normalizeTimestamp(message.created_at ?? message.timestamp) ??
      timestampFromMessageId(message.id) ??
      new Date().toISOString()
  };
}

function formatMessageTime(timestamp: string) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: DISPLAY_TIME_ZONE
  }).format(date);
}

function formatMessageDateTime(timestamp: string) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: DISPLAY_TIME_ZONE
  }).format(date);
}

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const tokenPattern = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|`[^`\n]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_)/g;
  const parts = text.split(tokenPattern);

  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);

    if (linkMatch) {
      return (
        <a
          key={key}
          href={linkMatch[2]}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-[#F48FCB] underline-offset-2"
        >
          {linkMatch[1]}
        </a>
      );
    }

    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={key} className="rounded bg-[rgb(var(--surface-secondary))] px-1.5 py-0.5 font-mono text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      );
    }

    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }

    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }

    return part;
  });
}

function MessageContent({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];

  function flushParagraph() {
    if (paragraph.length === 0) return;

    blocks.push(
      <p key={`paragraph-${blocks.length}`}>
        {renderInlineMarkdown(paragraph.join(" "), `paragraph-${blocks.length}`)}
      </p>
    );
    paragraph = [];
  }

  function flushList() {
    if (listItems.length === 0) return;

    const ordered = listItems[0].ordered;
    const ListTag = ordered ? "ol" : "ul";
    blocks.push(
      <ListTag
        key={`list-${blocks.length}`}
        className={ordered ? "list-decimal space-y-1 pl-5" : "list-disc space-y-1 pl-5"}
      >
        {listItems.map((item, index) => (
          <li key={`list-item-${index}`}>
            {renderInlineMarkdown(item.text, `list-${blocks.length}-${index}`)}
          </li>
        ))}
      </ListTag>
    );
    listItems = [];
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fenceMatch = line.match(/^```(.*)$/);

    if (fenceMatch) {
      flushParagraph();
      flushList();
      const codeLines: string[] = [];
      index += 1;

      while (index < lines.length && !lines[index].startsWith("```")) {
        codeLines.push(lines[index]);
        index += 1;
      }

      blocks.push(
        <pre key={`code-${blocks.length}`} className="overflow-x-auto rounded-lg bg-[#32102F] p-4 text-xs leading-6 text-[#FFF1F8]">
          <code className="font-mono">{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const HeadingTag = headingMatch[1].length === 1 ? "h3" : "h4";
      blocks.push(
        <HeadingTag key={`heading-${blocks.length}`} className="font-semibold">
          {renderInlineMarkdown(headingMatch[2], `heading-${blocks.length}`)}
        </HeadingTag>
      );
      continue;
    }

    const listMatch = line.match(/^\s*(?:[-*+]\s+|(\d+)\.\s+)(.+)$/);
    if (listMatch) {
      flushParagraph();
      const ordered = Boolean(listMatch[1]);
      if (listItems.length > 0 && listItems[0].ordered !== ordered) flushList();
      listItems.push({ ordered, text: listMatch[2] });
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }

    flushList();
    paragraph.push(line.trim());
  }

  flushParagraph();
  flushList();

  return <div className="space-y-3">{blocks}</div>;
}

export default function Home() {
  const [token, setToken] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationSearch, setConversationSearch] = useState("");
  const [copiedMessageId, setCopiedMessageId] = useState("");
  const [activeId, setActiveId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [theme, setTheme] = useState<Theme>("bubblegum");
  const [category, setCategory] = useState<ChatCategory>("general");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [feedbackBusyId, setFeedbackBusyId] = useState("");
  const [adminAnalytics, setAdminAnalytics] = useState<AdminAnalytics | null>(null);
  const [showAdmin, setShowAdmin] = useState(false);
  const [generatedImage, setGeneratedImage] = useState("");
  const [imagePromptBusy, setImagePromptBusy] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const activeRequestIdRef = useRef("");

  useEffect(() => {
    const saved = localStorage.getItem("bubblegumAI-theme") as Theme | null;

    if (saved && ["bubblegum", "light", "dark"].includes(saved)) {
      setTheme(saved);
      document.documentElement.dataset.theme = saved;
    } else {
      document.documentElement.dataset.theme = "bubblegum";
    }
  }, []);

  function changeTheme(nextTheme: Theme) {
    setTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    localStorage.setItem("bubblegumAI-theme", nextTheme);
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function refreshConversations(authToken: string) {
    const result = await apiRequest("/conversations", {}, authToken);
    setConversations(result.conversations);
  }

  async function authenticated(authToken: string, displayName: string) {
    localStorage.setItem("bubblegumAI-session", JSON.stringify({ token: authToken, name: displayName }));
    setToken(authToken);
    setName(displayName);

    const socket = io(SOCKET_URL, { auth: { token: authToken } });
    socketRef.current = socket;
    socket.on("chat:chunk", result => {
      if (result.request_id !== activeRequestIdRef.current) return;
      setMessages(previous => {
        const existing = previous.some(item => item.id === result.request_id);
        if (existing) {
          return previous.map(item =>
            item.id === result.request_id
              ? { ...item, content: item.content + result.content }
              : item
          );
        }

        return [
          ...previous,
          {
            id: result.request_id,
            role: "assistant",
            content: result.content,
            feedback: null,
            timestamp: new Date().toISOString()
          }
        ];
      });
    });
    socket.on("chat:reply", result => {
      if (result.request_id !== activeRequestIdRef.current) return;
      setActiveId(result.conversation_id);
      setMessages(previous => {
        const existing = previous.some(item => item.id === result.request_id);
        if (existing) {
          return previous.map(item =>
            item.id === result.request_id
              ? {
                  ...item,
                  id: result.message?.id,
                  content: result.reply,
                  timestamp: result.message?.created_at ?? item.timestamp
                }
              : item
          );
        }

        return [
          ...previous,
          {
            id: result.message?.id,
            role: "assistant",
            content: result.reply,
            feedback: null,
            timestamp: result.message?.created_at ?? new Date().toISOString()
          }
        ];
      });
      activeRequestIdRef.current = "";
      setBusy(false);
      refreshConversations(authToken).catch(err => {
        setError(err instanceof Error ? err.message : "Could not load chats");
      });
    });
    socket.on("chat:error", result => {
      if (result.request_id && result.request_id !== activeRequestIdRef.current) return;
      if (/session expired|sign in again/i.test(result.error || "")) {
        logout();
        return;
      }
      setError(result.error || "Message could not be sent");
      activeRequestIdRef.current = "";
      setBusy(false);
    });
    socket.on("chat:cancelled", result => {
      if (result.request_id !== activeRequestIdRef.current) return;
      setError("Response stopped.");
      activeRequestIdRef.current = "";
      setBusy(false);
      setMessages(previous => previous.filter(item => item.id !== result.request_id || item.content));
    });

    try {
      await refreshConversations(authToken);
      apiRequest("/admin/analytics", {}, authToken)
        .then(result => setAdminAnalytics(result))
        .catch(() => setAdminAnalytics(null));
    } catch (err) {
      if (err instanceof Error && /invalid or expired token/i.test(err.message)) {
        logout();
        return;
      }
      setError(err instanceof Error ? err.message : "Could not load chats");
    }
  }

  useEffect(() => {
    const savedSession = localStorage.getItem("bubblegumAI-session");
    if (!savedSession) return;

    try {
      const session = JSON.parse(savedSession) as { token?: unknown; name?: unknown };
      if (typeof session.token === "string" && typeof session.name === "string") {
        void authenticated(session.token, session.name);
      } else {
        localStorage.removeItem("bubblegumAI-session");
      }
    } catch {
      localStorage.removeItem("bubblegumAI-session");
    }

    return () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, []);

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();

    const text = message.trim();
    if ((!text && attachments.length === 0) || busy) return;
    const selectedAttachments = attachments;
    if (selectedAttachments.some(attachment => attachment.type.startsWith("image/")) && !AI_VISION_ENABLED) {
      setError("Image analysis is not enabled for the current text-only AI model. Use a PDF or configure a vision-capable model.");
      setAttachments([]);
      return;
    }

    setMessages(previous => [
      ...previous,
      {
        role: "user",
        content: text,
        timestamp: new Date().toISOString(),
        attachments: selectedAttachments.map(({ name, type }) => ({ name, type }))
      }
    ]);
    setMessage("");
    setAttachments([]);
    setBusy(true);
    setError("");
    const requestId = crypto.randomUUID();
    activeRequestIdRef.current = requestId;

    if (socketRef.current?.connected) {
      socketRef.current.emit("chat:send", {
        message: text,
        conversation_id: activeId || undefined,
        category: activeId ? undefined : category,
        request_id: requestId,
        attachments: selectedAttachments
      });
      return;
    }

    activeRequestIdRef.current = "";

    try {
      const result = await apiRequest(
        "/chat",
        {
          method: "POST",
          body: JSON.stringify({
            message: text,
            conversation_id: activeId || undefined,
            category: activeId ? undefined : category,
            attachments: selectedAttachments
          })
        },
        token
      );

      setActiveId(result.conversation_id);
      setMessages(previous => [
        ...previous,
        {
          id: result.message?.id,
          role: "assistant",
          content: result.reply,
          feedback: null,
          timestamp: new Date().toISOString()
        }
      ]);

      await refreshConversations(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message could not be sent");
    } finally {
      setBusy(false);
    }
  }

  async function handleAttachmentChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    const allowedFiles = files.filter(file => file.type === "application/pdf" || file.type.startsWith("image/"));
    if (allowedFiles.length !== files.length) {
      setError("Only image and PDF attachments are supported.");
    }
    if (allowedFiles.some(file => file.size > 8 * 1024 * 1024)) {
      setError("Each attachment must be smaller than 8 MB.");
      return;
    }
    if (attachments.length + allowedFiles.length > 3) {
      setError("You can attach up to 3 files per message.");
      return;
    }

    try {
      const encoded = await Promise.all(
        allowedFiles.map(file => new Promise<ChatAttachment>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve({ name: file.name, type: file.type, data_url: String(reader.result) });
          reader.onerror = () => reject(new Error("Could not read attachment"));
          reader.readAsDataURL(file);
        }))
      );
      setAttachments(previous => [...previous, ...encoded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read attachment");
    }
  }

  function stopResponse() {
    const requestId = activeRequestIdRef.current;
    if (requestId && socketRef.current?.connected) {
      socketRef.current.emit("chat:stop", { request_id: requestId });
    }
    activeRequestIdRef.current = "";
    setBusy(false);
    setError("Response stopped.");
  }

  async function openConversation(id: string) {
    setError("");
    const selectedConversation = conversations.find(chat => chat.id === id);
    if (selectedConversation?.category && chatCategories.some(([value]) => value === selectedConversation.category)) {
      setCategory(selectedConversation.category as ChatCategory);
    }

    try {
      const result = await apiRequest(
        `/conversations/${id}/messages`,
        {},
        token
      );

      setActiveId(id);
      setMessages(result.messages.map((item: ApiMessage) => normalizeMessage(item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open conversation");
    }
  }

  async function rateMessage(messageId: string, rating: "up" | "down") {
    setFeedbackBusyId(messageId);
    setError("");

    try {
      await apiRequest(
        `/messages/${messageId}/feedback`,
        {
          method: "POST",
          body: JSON.stringify({ rating })
        },
        token
      );
      setMessages(previous =>
        previous.map(item =>
          item.id === messageId ? { ...item, feedback: rating } : item
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save feedback");
    } finally {
      setFeedbackBusyId("");
    }
  }

  async function copyMessage(messageId: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessageId(messageId);
      window.setTimeout(() => setCopiedMessageId(current => current === messageId ? "" : current), 1800);
    } catch {
      setError("Could not copy this response. Check clipboard permissions and try again.");
    }
  }

  async function generateImage() {
    const prompt = message.trim();
    if (!prompt || imagePromptBusy) return;
    setImagePromptBusy(true);
    setError("");

    try {
      const result = await apiRequest(
        "/images/generate",
        { method: "POST", body: JSON.stringify({ prompt }) },
        token
      );
      setGeneratedImage(result.image);
      setMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate image");
    } finally {
      setImagePromptBusy(false);
    }
  }

  function newChat() {
    setActiveId("");
    setMessages([]);
    setError("");
    setCategory("general");
    setAttachments([]);
  }

  function logout() {
    localStorage.removeItem("bubblegumAI-session");
    socketRef.current?.disconnect();
    socketRef.current = null;
    activeRequestIdRef.current = "";
    setToken("");
    setName("");
    setMessages([]);
    setConversations([]);
    setActiveId("");
    setError("");
  }

  if (!token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[rgb(var(--canvas))] p-5">
        <AuthPanel onAuthenticated={authenticated} />
      </main>
    );
  }

  return (
    <main className="relative flex h-screen overflow-hidden bg-[rgb(var(--canvas))]">

      {/* Sidebar */}
      <aside className="flex w-64 shrink-0 flex-col bg-[#32102F] px-4 py-5 text-white">

        <div className="mb-9 flex items-center gap-3 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F48FCB] text-xl font-bold text-[#32102F]">
            b.
          </div>

          <div>
            <p className="text-base font-semibold tracking-tight">
              bubblegumAI
            </p>
            <p className="text-xs text-[#D0B4C6]">
              Your AI workspace
            </p>
          </div>
        </div>

        <button
          onClick={newChat}
          className="flex items-center gap-2 rounded-lg border border-white/25 px-3 py-3 text-left text-sm font-medium transition hover:border-[#F48FCB] hover:bg-white/5"
        >
          <span className="text-lg">＋</span>
          New conversation
        </button>

        {adminAnalytics && (
          <button
            onClick={() => setShowAdmin(true)}
            className="mt-2 rounded-lg px-3 py-2 text-left text-xs text-[#F9D5EA] transition hover:bg-white/10"
          >
            Admin dashboard
          </button>
        )}

        <p className="mb-3 mt-9 px-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-[#C6A9BC]">
          Recent conversations
        </p>

        <input
          type="search"
          value={conversationSearch}
          onChange={event => setConversationSearch(event.target.value)}
          placeholder="Search conversations"
          aria-label="Search conversations"
          className="mb-2 w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-xs text-white outline-none placeholder:text-[#C6A9BC] focus:border-[#F48FCB]"
        />

        <div className="flex-1 space-y-1 overflow-y-auto">
          {conversations
            .filter(chat => chat.title.toLowerCase().includes(conversationSearch.trim().toLowerCase()))
            .map(chat => (
            <button
              key={chat.id}
              onClick={() => openConversation(chat.id)}
              className={`w-full truncate rounded-lg px-3 py-2.5 text-left text-sm transition ${
                activeId === chat.id
                  ? "bg-[#74334F] text-white"
                  : "text-[#E7DCE4] hover:bg-white/10"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                <span className="shrink-0 text-[10px] uppercase tracking-wide opacity-60">
                  {chat.category ?? "general"}
                </span>
              </div>
            </button>
          ))}

          {conversations.length === 0 && (
            <p className="px-3 py-2 text-xs text-[#BFA7B8]">
              Your conversations will appear here.
            </p>
          )}
          {conversations.length > 0 && !conversations.some(chat => chat.title.toLowerCase().includes(conversationSearch.trim().toLowerCase())) && (
            <p className="px-3 py-2 text-xs text-[#BFA7B8]">No matching conversations.</p>
          )}
        </div>

        {/* Account */}
        <div className="mt-4 border-t border-white/15 pt-4">
          <p className="truncate px-2 text-sm font-medium">{name}</p>
          <button
            onClick={logout}
            className="mt-2 px-2 text-xs text-[#D0B4C6] transition hover:text-white"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Main workspace */}
      <section className="flex min-w-0 flex-1 flex-col">

        {/* Header */}
        <header className="flex min-h-[68px] items-center justify-between border-b border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-5 md:px-8">

          <div>
            <h2 className="text-sm font-semibold text-[rgb(var(--text-primary))]">
              AI Assistant
            </h2>
            <p className="mt-0.5 text-xs text-[rgb(var(--text-secondary))]">
              A space to think, learn and create.
            </p>
          </div>

          <div className="flex items-center gap-3">

            <label className="flex items-center gap-2 text-xs text-[rgb(var(--text-secondary))]">
              <span className="hidden sm:inline">Chat type</span>
              <select
                value={category}
                disabled={Boolean(activeId)}
                onChange={event => setCategory(event.target.value as ChatCategory)}
                className="rounded-md border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-2 py-1.5 text-xs text-[rgb(var(--text-primary))] outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                {chatCategories.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>

            {/* Theme selector */}
            <div className="flex items-center rounded-lg border border-[rgb(var(--border))] p-1">
              {([
                ["bubblegum", "Bubblegum"],
                ["light", "Light"],
                ["dark", "Dark"]
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => changeTheme(value)}
                  aria-pressed={theme === value}
                  className={`rounded-md px-2.5 py-1.5 text-xs transition ${
                    theme === value
                      ? "bg-[#32102F] text-white"
                      : "text-[rgb(var(--text-secondary))] hover:bg-[rgb(var(--surface-secondary))]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              onClick={logout}
              className="text-xs text-[rgb(var(--text-secondary))] hover:text-[rgb(var(--text-primary))] md:hidden"
            >
              Sign out
            </button>
          </div>
        </header>

        {/* Chat area */}
        <div className="flex-1 overflow-y-auto px-4 py-8 md:px-10">

          {messages.length === 0 ? (
            <div className="mx-auto mt-24 max-w-2xl">

              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#74334F]">
                YOUR PERSONAL AI SPACE
              </p>

              <h1 className="max-w-xl text-3xl font-semibold leading-tight tracking-tight text-[rgb(var(--text-primary))] md:text-4xl">
                What would you like to explore today?
              </h1>

              <p className="mt-4 max-w-lg text-sm leading-6 text-[rgb(var(--text-secondary))]">
                Ask questions, understand new concepts, work through ideas or simply start a conversation.
              </p>

              <div className="mt-9 grid gap-3 sm:grid-cols-2">

                <button
                  onClick={() => setMessage("Help me understand a complex topic step by step.")}
                  className="rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-4 text-left transition hover:border-[#F48FCB]"
                >
                  <span className="text-sm font-semibold text-[rgb(var(--text-primary))]">
                    Learn something new
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-[rgb(var(--text-secondary))]">
                    Break down concepts into simple explanations.
                  </span>
                </button>

                <button
                  onClick={() => setMessage("Help me brainstorm ideas for a project.")}
                  className="rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-4 text-left transition hover:border-[#7299C5]"
                >
                  <span className="text-sm font-semibold text-[rgb(var(--text-primary))]">
                    Brainstorm ideas
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-[rgb(var(--text-secondary))]">
                    Explore possibilities and develop new ideas.
                  </span>
                </button>

              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-7">
              {messages.map((item, index) => (
                <div
                  key={item.id ?? `${item.timestamp}-${index}`}
                  className={`flex ${
                    item.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-5 py-4 text-sm leading-7 ${
                      item.role === "user"
                        ? "bg-[#32102F] text-white"
                        : "border border-[rgb(var(--border))] bg-[rgb(var(--surface))] text-[rgb(var(--text-primary))]"
                    }`}
                  >
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest opacity-60">
                      {item.role === "user" ? "You" : "bubblegumAI"}
                    </p>
                    {item.role === "user" ? (
                      <p className="whitespace-pre-wrap">{item.content}</p>
                    ) : (
                      <MessageContent content={item.content} />
                    )}
                    {item.attachments && item.attachments.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {item.attachments.map(attachment => (
                          <span key={attachment.name} className="rounded-md bg-[rgb(var(--surface-secondary))] px-2 py-1 text-xs opacity-80">
                            📎 {attachment.name}
                          </span>
                        ))}
                      </div>
                    )}
                    <time
                      dateTime={item.timestamp}
                      title={formatMessageDateTime(item.timestamp)}
                      className="mt-2 block text-[10px] opacity-60"
                    >
                      {formatMessageTime(item.timestamp)}
                    </time>
                    {item.role === "assistant" && item.id && (
                      <div className="mt-3 flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Copy response"
                          onClick={() => copyMessage(item.id!, item.content)}
                          className="rounded px-1.5 py-0.5 text-xs opacity-50 transition hover:bg-[rgb(var(--surface-secondary))] hover:opacity-100"
                        >
                          {copiedMessageId === item.id ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          aria-label="Helpful response"
                          aria-pressed={item.feedback === "up"}
                          disabled={feedbackBusyId === item.id}
                          onClick={() => rateMessage(item.id!, "up")}
                          className={`rounded px-1.5 py-0.5 text-xs transition ${
                            item.feedback === "up"
                              ? "bg-[#F48FCB]/30 opacity-100"
                              : "opacity-50 hover:bg-[rgb(var(--surface-secondary))] hover:opacity-100"
                          }`}
                        >
                          👍
                        </button>
                        <button
                          type="button"
                          aria-label="Unhelpful response"
                          aria-pressed={item.feedback === "down"}
                          disabled={feedbackBusyId === item.id}
                          onClick={() => rateMessage(item.id!, "down")}
                          className={`rounded px-1.5 py-0.5 text-xs transition ${
                            item.feedback === "down"
                              ? "bg-[#F48FCB]/30 opacity-100"
                              : "opacity-50 hover:bg-[rgb(var(--surface-secondary))] hover:opacity-100"
                          }`}
                        >
                          👎
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          
{busy && (
  <div className="mx-auto mt-6 max-w-3xl">
    <div className="flex items-center gap-3">
      <span className="text-xs font-semibold text-[rgb(var(--text-secondary))]">
        bubblegumAI
      </span>

      <div
        className="typing-indicator"
        aria-label="bubblegumAI is typing"
        role="status"
      >
        <span />
        <span />
        <span />
      </div>
    </div>
  </div>
)}


          {error && (
            <p
              role="alert"
              className="mx-auto mt-5 max-w-3xl rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          {generatedImage && (
            <div className="mx-auto mt-6 max-w-3xl">
              <div className="overflow-hidden rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-2">
                <img src={generatedImage} alt="Generated by bubblegumAI" className="w-full rounded-lg" />
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Message composer */}
        <footer className="border-t border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-4 py-4 md:px-10 md:py-5">

          <form onSubmit={sendMessage} className="mx-auto max-w-3xl">
            {attachments.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {attachments.map(attachment => (
                  <span key={attachment.name} className="rounded-md border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-2 py-1 text-xs text-[rgb(var(--text-secondary))]">
                    {attachment.name}
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-end gap-3 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--canvas))] p-2 transition focus-within:border-[#F48FCB]">

              <label className="cursor-pointer rounded-lg px-2 py-3 text-lg text-[rgb(var(--text-secondary))] transition hover:bg-[rgb(var(--surface-secondary))]" aria-label="Attach an image or PDF">
                📎
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  multiple
                  onChange={handleAttachmentChange}
                  className="hidden"
                />
              </label>

              <textarea
                value={message}
                onChange={e => setMessage(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                rows={1}
                placeholder="Message bubblegumAI..."
                className="max-h-36 min-h-11 flex-1 resize-y bg-transparent px-3 py-3 text-sm text-[rgb(var(--text-primary))] outline-none placeholder:text-[rgb(var(--text-secondary))]"
              />

              {busy ? (
                <button
                  type="button"
                  onClick={stopResponse}
                  className="rounded-lg bg-[#32102F] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#541A43]"
                >
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!message.trim() && attachments.length === 0}
                  className="rounded-lg bg-[#F48FCB] px-5 py-3 text-sm font-semibold text-[#32102F] transition hover:bg-[#E879B9] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Send
                </button>
              )}

              <button
                type="button"
                onClick={generateImage}
                disabled={!message.trim() || imagePromptBusy || busy}
                className="rounded-lg border border-[rgb(var(--border))] px-3 py-3 text-sm font-semibold text-[rgb(var(--text-primary))] transition hover:bg-[rgb(var(--surface-secondary))] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {imagePromptBusy ? "Creating..." : "Image"}
              </button>

            </div>
          </form>

          <p className="mt-3 text-center text-[11px] text-[rgb(var(--text-secondary))]">
            AI can make mistakes. Check important information.
          </p>
        </footer>
      </section>

      {showAdmin && adminAnalytics && (
        <div className="absolute inset-0 z-10 overflow-y-auto bg-[rgb(var(--canvas))]/95 p-6 md:p-10">
          <div className="mx-auto max-w-4xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#74334F]">Admin</p>
                <h2 className="mt-2 text-3xl font-semibold text-[rgb(var(--text-primary))]">Usage overview</h2>
              </div>
              <button onClick={() => setShowAdmin(false)} className="rounded-lg border border-[rgb(var(--border))] px-3 py-2 text-sm text-[rgb(var(--text-secondary))]">Close</button>
            </div>

            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                ["Users", adminAnalytics.users],
                ["Conversations", adminAnalytics.conversations],
                ["Messages", adminAnalytics.messages],
                ["Helpful", adminAnalytics.positive_feedback],
                ["Needs work", adminAnalytics.negative_feedback]
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-4">
                  <p className="text-xs text-[rgb(var(--text-secondary))]">{label}</p>
                  <p className="mt-2 text-2xl font-semibold text-[rgb(var(--text-primary))]">{value}</p>
                </div>
              ))}
            </div>

            <div className="mt-8 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-5">
              <h3 className="font-semibold text-[rgb(var(--text-primary))]">Recent conversations</h3>
              <div className="mt-4 space-y-3">
                {adminAnalytics.recent_conversations.map((conversation, index) => (
                  <div key={`${conversation.title}-${index}`} className="flex items-center justify-between gap-3 border-b border-[rgb(var(--border))] pb-3 text-sm last:border-0 last:pb-0">
                    <span className="truncate text-[rgb(var(--text-primary))]">{conversation.title}</span>
                    <span className="shrink-0 text-xs text-[rgb(var(--text-secondary))]">{conversation.category}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
