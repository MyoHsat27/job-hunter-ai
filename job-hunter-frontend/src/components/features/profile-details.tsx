"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Pencil,
  X,
  Save,
  Loader2,
  Plus,
  Trash2,
  Briefcase,
  Mail,
  Calendar,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { usersApi, type UserMe, type UserExperience } from "@/lib/api";

interface ProfileFormData {
  name: string;
  positionTitle: string;
  description: string;
  experiences: {
    position: string;
    company: string;
    startDate: string;
    endDate: string;
    description: string;
  }[];
}

function formDataFromUser(user?: UserMe): ProfileFormData {
  return {
    name: user?.profile?.name ?? "",
    positionTitle: user?.profile?.positionTitle ?? "",
    description: user?.profile?.description ?? "",
    experiences:
      user?.profile?.experiences?.map((exp) => ({
        position: exp.position,
        company: exp.company,
        startDate: exp.startDate ?? "",
        endDate: exp.endDate ?? "",
        description: exp.description ?? "",
      })) ?? [],
  };
}

export function ProfileDetails() {
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState<ProfileFormData>(formDataFromUser());

  const { data: user, isLoading } = useQuery({
    queryKey: ["me"],
    queryFn: () => usersApi.getMe().then((r) => r.data),
  });

  const update = useMutation({
    mutationFn: (data: ProfileFormData) =>
      usersApi.updateProfile({
        name: data.name || undefined,
        positionTitle: data.positionTitle || undefined,
        description: data.description || undefined,
        experiences: data.experiences
          .filter((e) => e.position && e.company)
          .map((e) => ({
            position: e.position,
            company: e.company,
            startDate: e.startDate || null,
            endDate: e.endDate || null,
            description: e.description || null,
          })),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["me"] });
      setIsEditing(false);
    },
  });

  const startEditing = () => {
    setForm(formDataFromUser(user));
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
    update.reset();
  };

  const handleSave = () => {
    update.mutate(form);
  };

  const updateExperience = (
    index: number,
    field: keyof ProfileFormData["experiences"][number],
    value: string,
  ) => {
    setForm((prev) => ({
      ...prev,
      experiences: prev.experiences.map((exp, i) =>
        i === index ? { ...exp, [field]: value } : exp,
      ),
    }));
  };

  const addExperience = () => {
    setForm((prev) => ({
      ...prev,
      experiences: [
        ...prev.experiences,
        { position: "", company: "", startDate: "", endDate: "", description: "" },
      ],
    }));
  };

  const removeExperience = (index: number) => {
    setForm((prev) => ({
      ...prev,
      experiences: prev.experiences.filter((_, i) => i !== index),
    }));
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-40" />
          </CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </CardContent>
        </Card>
      </div>
    );
  }

  const profile = user?.profile;
  const hasProfile = profile?.name || profile?.positionTitle || profile?.description;

  // --- Edit mode ---
  if (isEditing) {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-lg">Edit Profile</CardTitle>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={cancelEditing}
                disabled={update.isPending}
              >
                <X className="mr-1 h-4 w-4" />
                Cancel
              </Button>
              <Button size="sm" onClick={handleSave} disabled={update.isPending}>
                {update.isPending ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-1 h-4 w-4" />
                )}
                Save
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {update.isError && (
              <p className="text-sm text-destructive">
                Failed to update profile. Please try again.
              </p>
            )}
            <div className="space-y-2">
              <Label htmlFor="name">Full Name</Label>
              <Input
                id="name"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="John Doe"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="positionTitle">Job Title</Label>
              <Input
                id="positionTitle"
                value={form.positionTitle}
                onChange={(e) =>
                  setForm((p) => ({ ...p, positionTitle: e.target.value }))
                }
                placeholder="Senior Software Engineer"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Professional Summary</Label>
              <Textarea
                id="description"
                value={form.description}
                onChange={(e) =>
                  setForm((p) => ({ ...p, description: e.target.value }))
                }
                placeholder="Brief summary of your professional background..."
                rows={4}
              />
            </div>
          </CardContent>
        </Card>

        {/* Experiences edit */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-lg">Work Experience</CardTitle>
            <Button variant="outline" size="sm" onClick={addExperience}>
              <Plus className="mr-1 h-4 w-4" />
              Add
            </Button>
          </CardHeader>
          <CardContent className="space-y-6">
            {form.experiences.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No work experience added yet.
              </p>
            )}
            {form.experiences.map((exp, index) => (
              <div key={index} className="space-y-3">
                {index > 0 && <Separator />}
                <div className="flex items-start justify-between">
                  <span className="text-sm font-medium text-muted-foreground">
                    Experience {index + 1}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={() => removeExperience(index)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Position</Label>
                    <Input
                      value={exp.position}
                      onChange={(e) =>
                        updateExperience(index, "position", e.target.value)
                      }
                      placeholder="Software Engineer"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Company</Label>
                    <Input
                      value={exp.company}
                      onChange={(e) =>
                        updateExperience(index, "company", e.target.value)
                      }
                      placeholder="Acme Inc."
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Start Date</Label>
                    <Input
                      value={exp.startDate}
                      onChange={(e) =>
                        updateExperience(index, "startDate", e.target.value)
                      }
                      placeholder="Jan 2022"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>End Date</Label>
                    <Input
                      value={exp.endDate}
                      onChange={(e) =>
                        updateExperience(index, "endDate", e.target.value)
                      }
                      placeholder="Present"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Description</Label>
                  <Textarea
                    value={exp.description}
                    onChange={(e) =>
                      updateExperience(index, "description", e.target.value)
                    }
                    placeholder="What you did in this role..."
                    rows={3}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  // --- View mode ---
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-lg">Personal Information</CardTitle>
          <Button variant="outline" size="sm" onClick={startEditing}>
            <Pencil className="mr-1 h-4 w-4" />
            Edit
          </Button>
        </CardHeader>
        <CardContent>
          {!hasProfile ? (
            <div className="py-4 text-center">
              <p className="text-sm text-muted-foreground">
                No profile information yet. Upload your CV or click Edit to add
                your details.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary">
                  {profile?.name
                    ? profile.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")
                        .slice(0, 2)
                        .toUpperCase()
                    : "?"}
                </div>
                <div>
                  <p className="font-semibold">
                    {profile?.name || "No name set"}
                  </p>
                  {profile?.positionTitle && (
                    <p className="text-sm text-muted-foreground">
                      {profile.positionTitle}
                    </p>
                  )}
                </div>
              </div>

              <Separator />

              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      Email
                    </p>
                    <p className="text-sm">{user?.email}</p>
                  </div>
                </div>
                {profile?.positionTitle && (
                  <div className="flex items-start gap-3">
                    <Briefcase className="mt-0.5 h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">
                        Job Title
                      </p>
                      <p className="text-sm">{profile.positionTitle}</p>
                    </div>
                  </div>
                )}
                {user?.createdAt && (
                  <div className="flex items-start gap-3">
                    <Calendar className="mt-0.5 h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">
                        Member since
                      </p>
                      <p className="text-sm">
                        {new Date(user.createdAt).toLocaleDateString("en-US", {
                          month: "long",
                          year: "numeric",
                        })}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {profile?.description && (
                <>
                  <Separator />
                  <div>
                    <p className="mb-1 text-xs font-medium text-muted-foreground">
                      Professional Summary
                    </p>
                    <p className="whitespace-pre-line text-sm">
                      {profile.description}
                    </p>
                  </div>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Work Experience (view mode) */}
      {profile?.experiences && profile.experiences.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Work Experience</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {profile.experiences.map((exp, index) => (
              <div key={exp.id ?? index}>
                {index > 0 && <Separator className="mb-5" />}
                <div>
                  <p className="font-medium">{exp.position}</p>
                  <p className="text-sm text-muted-foreground">{exp.company}</p>
                  {(exp.startDate || exp.endDate) && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {exp.startDate ?? "?"} — {exp.endDate ?? "Present"}
                    </p>
                  )}
                  {exp.description && (
                    <p className="mt-2 whitespace-pre-line text-sm">
                      {exp.description}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
