"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Send,
  Plus,
  MessageSquare,
  Loader2,
  Trash2,
  Bot,
  User,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { chatApi, type ChatSession, type ChatMessage } from "@/lib/api";

export function ChatAssistant() {
  const queryClient = useQueryClient();
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [streamingContent, setStreamingContent] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const sessionsContainerRef = useRef<HTMLDivElement>(null);

  // Fetch sessions
  const { data: sessions = [] } = useQuery({
    queryKey: ["chat-sessions"],
    queryFn: () => chatApi.getSessions().then((r) => r.data),
  });

  // Fetch messages for active session
  const { data: messages = [] } = useQuery({
    queryKey: ["chat-messages", activeSessionId],
    queryFn: () =>
      activeSessionId
        ? chatApi.getMessages(activeSessionId).then((r) => r.data)
        : Promise.resolve([]),
    enabled: !!activeSessionId,
  });

  // Create session
  const createSession = useMutation({
    mutationFn: () => chatApi.createSession({ title: "New conversation" }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["chat-sessions"] });
      setActiveSessionId(res.data.id);
    },
  });

  // Delete session
  const deleteSession = useMutation({
    mutationFn: (id: string) => chatApi.deleteSession(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chat-sessions"] });
      setActiveSessionId(null);
    },
  });

  // Auto-scroll to bottom
  const scrollToBottom = useCallback(() => {
    const container = messagesContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamingContent, isStreaming, scrollToBottom]);

  // Send message via SSE
  const handleSend = useCallback(async () => {
    if (!input.trim() || !activeSessionId || isStreaming) return;

    const content = input.trim();
    setInput("");
    setStreamingContent("");
    setIsStreaming(true);

    // Optimistic update: add user message
    queryClient.setQueryData<ChatMessage[]>(
      ["chat-messages", activeSessionId],
      (old = []) => [
        ...old,
        {
          id: `temp-${Date.now()}`,
          sessionId: activeSessionId,
          role: "user",
          content,
          createdAt: new Date().toISOString(),
        },
      ]
    );

    try {
      const response = await chatApi.sendMessage(activeSessionId, content);
      if (!response.ok) throw new Error("Stream failed");

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";

      if (reader) {
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            try {
              const data = JSON.parse(line.slice(6));
              if (data.type === "token") {
                accumulated += data.content;
                setStreamingContent(accumulated);
              }
            } catch {
              // skip malformed chunks
            }
          }
        }
      }

      setStreamingContent("");
      setIsStreaming(false);
      queryClient.invalidateQueries({
        queryKey: ["chat-messages", activeSessionId],
      });
      queryClient.invalidateQueries({ queryKey: ["chat-sessions"] });
    } catch {
      setStreamingContent("");
      setIsStreaming(false);
    }
  }, [input, activeSessionId, isStreaming, queryClient]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="flex h-[calc(100vh-10rem)] overflow-hidden rounded-xl border bg-card">
      {/* Sessions sidebar */}
      <div className="flex w-64 shrink-0 flex-col border-r">
        <div className="flex items-center justify-between p-3">
          <span className="text-sm font-semibold">Chats</span>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => createSession.mutate()}
            disabled={createSession.isPending}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        <Separator />
        <div ref={sessionsContainerRef} className="flex-1 overflow-y-auto">
          <div className="space-y-1 p-2">
            {sessions.length === 0 && (
              <p className="px-2 py-8 text-center text-xs text-muted-foreground">
                No conversations yet
              </p>
            )}
            {sessions.map((session: ChatSession) => (
              <button
                key={session.id}
                onClick={() => setActiveSessionId(session.id)}
                className={cn(
                  "group flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors",
                  activeSessionId === session.id
                    ? "bg-accent text-accent-foreground"
                    : "hover:bg-muted"
                )}
              >
                <span className="flex items-center gap-2 truncate">
                  <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {session.title || "New chat"}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 shrink-0 opacity-0 group-hover:opacity-100"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteSession.mutate(session.id);
                  }}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Chat area */}
      <div className="flex flex-1 flex-col">
        {activeSessionId ? (
          <>
            {/* Messages */}
            <div
              ref={messagesContainerRef}
              className="flex-1 overflow-y-auto p-4"
            >
              <div className="space-y-4">
                {messages.map((msg: ChatMessage) => (
                  <MessageBubble key={msg.id} message={msg} />
                ))}
                {isStreaming && streamingContent && (
                  <MessageBubble
                    message={{
                      id: "streaming",
                      sessionId: activeSessionId,
                      role: "assistant",
                      content: streamingContent,
                      createdAt: new Date().toISOString(),
                    }}
                  />
                )}
                {isStreaming && !streamingContent && <TypingIndicator />}
                <div ref={messagesEndRef} />
              </div>
            </div>

            {/* Input */}
            <div className="border-t p-4">
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Ask about your career, jobs, or CV..."
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={isStreaming}
                />
                <Button
                  size="icon"
                  onClick={handleSend}
                  disabled={!input.trim() || isStreaming}
                >
                  {isStreaming ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
              <Bot className="h-6 w-6 text-primary" />
            </div>
            <h3 className="text-lg font-semibold">AI Career Advisor</h3>
            <p className="max-w-xs text-sm text-muted-foreground">
              Start a new conversation or select an existing one to get
              personalized career advice.
            </p>
            <Button onClick={() => createSession.mutate()} className="mt-2">
              <Plus className="mr-2 h-4 w-4" />
              New Chat
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="flex gap-3 justify-start">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
        <Bot className="h-4 w-4 text-primary" />
      </div>
      <div className="flex items-center gap-1.5 rounded-2xl bg-muted px-4 py-3">
        <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/50 [animation-delay:0ms]" />
        <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/50 [animation-delay:150ms]" />
        <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/50 [animation-delay:300ms]" />
      </div>
    </div>
  );
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";

  return (
    <div className={cn("flex gap-3", isUser ? "justify-end" : "justify-start")}>
      {!isUser && (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
          <Bot className="h-4 w-4 text-primary" />
        </div>
      )}
      <div
        className={cn(
          "max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
          isUser
            ? "bg-primary text-primary-foreground"
            : "bg-muted text-foreground"
        )}
      >
        <p className="whitespace-pre-wrap">{message.content}</p>
        {message.metadata?.citedJobs && message.metadata.citedJobs.length > 0 && (
          <div className="mt-3 space-y-1.5 border-t border-current/10 pt-2">
            <p className="text-[11px] font-medium opacity-70">Referenced jobs:</p>
            {message.metadata.citedJobs.map((job) => (
              <a
                key={job.jobId}
                href={job.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-xs underline-offset-2 hover:underline"
              >
                <ExternalLink className="h-3 w-3 shrink-0" />
                {job.title} at {job.company}
              </a>
            ))}
          </div>
        )}
      </div>
      {isUser && (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary">
          <User className="h-4 w-4" />
        </div>
      )}
    </div>
  );
}
