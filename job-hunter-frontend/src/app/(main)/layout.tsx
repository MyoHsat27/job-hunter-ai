"use client";

import { Navbar } from "@/components/shared/navbar";
import { AuthModalProvider } from "@/providers/auth-modal-provider";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthModalProvider>
      <div className="flex min-h-screen flex-col">
        <Navbar />
        <main className="flex-1">{children}</main>
      </div>
    </AuthModalProvider>
  );
}
