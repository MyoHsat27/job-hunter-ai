"use client";

import { User } from "lucide-react";
import { useAuthModal } from "@/providers/auth-modal-provider";
import { ProfileDetails } from "@/components/features/profile-details";
import { CVUploader } from "@/components/features/cv-uploader";
import { AuthGate } from "@/components/shared/auth-gate";

export default function ProfilePage() {
  const { isAuthenticated, hydrated } = useAuthModal();

  if (!hydrated) return null;

  if (!isAuthenticated) {
    return (
      <AuthGate
        icon={User}
        title="Your Profile"
        description="Sign in to upload your CV and enable AI-powered job matching and personalized career advice."
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profile</h1>
        <p className="text-muted-foreground">
          Manage your profile and upload your CV.
        </p>
      </div>

      <ProfileDetails />

      <div className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Upload CV</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload your CV as a PDF to enable AI-powered job matching and career
            advice.
          </p>
        </div>
        <CVUploader />
      </div>
    </div>
  );
}
