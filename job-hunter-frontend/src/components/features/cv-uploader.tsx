"use client";

import { useState, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { Upload, FileText, CheckCircle2, AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cvApi } from "@/lib/api";
import { cn } from "@/lib/utils";

export function CVUploader() {
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const upload = useMutation({
    mutationFn: (file: File) => cvApi.upload(file),
  });

  const handleFile = useCallback((file: File) => {
    if (file.type !== "application/pdf") return;
    setSelectedFile(file);
  }, []);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(e.type === "dragenter" || e.type === "dragover");
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      const file = e.dataTransfer.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const handleUpload = () => {
    if (!selectedFile) return;
    upload.mutate(selectedFile);
  };

  const handleClear = () => {
    setSelectedFile(null);
    upload.reset();
  };

  return (
    <Card>
      <CardContent className="pt-6">
        {upload.isSuccess ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <p className="font-medium">CV uploaded successfully</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Your CV has been processed and is ready for AI matching.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={handleClear}>
              Upload another
            </Button>
          </div>
        ) : (
          <>
            <div
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              className={cn(
                "relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed py-12 transition-colors",
                dragActive
                  ? "border-primary bg-primary/5"
                  : "border-muted-foreground/25 hover:border-primary/50"
              )}
            >
              <input
                type="file"
                accept="application/pdf"
                onChange={handleInputChange}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                <Upload className="h-6 w-6 text-primary" />
              </div>
              <p className="mt-4 text-sm font-medium">
                Drag & drop your CV here
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                PDF files only, up to 10 MB
              </p>
            </div>

            {selectedFile && (
              <div className="mt-4 flex items-center justify-between rounded-lg border bg-muted/50 p-3">
                <div className="flex items-center gap-3">
                  <FileText className="h-5 w-5 text-primary" />
                  <div>
                    <p className="text-sm font-medium">{selectedFile.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    onClick={handleUpload}
                    disabled={upload.isPending}
                  >
                    {upload.isPending ? "Uploading..." : "Upload"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={handleClear}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}

            {upload.isError && (
              <div className="mt-3 flex items-center gap-2 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                Upload failed. Please try again.
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
