"use client";

import type { LucideIcon } from "lucide-react";
import { LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthModal } from "@/providers/auth-modal-provider";

interface AuthGateProps {
  icon: LucideIcon;
  title: string;
  description: string;
}

export function AuthGate({ icon: Icon, title, description }: AuthGateProps) {
  const { openLoginModal } = useAuthModal();

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
        <Icon className="h-8 w-8 text-primary" />
      </div>
      <h2 className="mt-6 text-2xl font-bold tracking-tight">{title}</h2>
      <p className="mt-2 max-w-md text-muted-foreground">{description}</p>
      <Button onClick={() => openLoginModal()} className="mt-6" size="lg">
        <LogIn className="mr-2 h-4 w-4" />
        Sign in to continue
      </Button>
    </div>
  );
}
