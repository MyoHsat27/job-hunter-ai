"use client";

import { MessageSquare } from "lucide-react";
import { useAuthModal } from "@/providers/auth-modal-provider";
import { ChatAssistant } from "@/components/features/chat-assistant";
import { AuthGate } from "@/components/shared/auth-gate";

export default function ChatPage() {
  const { isAuthenticated, hydrated } = useAuthModal();

  if (!hydrated) return null;

  if (!isAuthenticated) {
    return (
      <AuthGate
        icon={MessageSquare}
        title="AI Career Advisor"
        description="Sign in to chat with your AI career advisor, get personalized job recommendations, and receive tailored career guidance."
      />
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">AI Chat</h1>
        <p className="text-muted-foreground">
          Get personalized career advice from your AI assistant.
        </p>
      </div>
      <ChatAssistant />
    </div>
  );
}
