"use client";

import { ExternalLink, MapPin, Clock, Building2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { SearchHit } from "@/lib/api";

const sourceBadgeVariant: Record<string, string> = {
  LINKEDIN: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  INDEED: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
  JOBSDB: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
};

function timeAgo(dateStr: string) {
  const seconds = Math.floor(
    (Date.now() - new Date(dateStr).getTime()) / 1000
  );
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  const days = Math.floor(seconds / 86400);
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

interface JobCardProps {
  job: SearchHit;
}

export function JobCard({ job }: JobCardProps) {
  return (
    <Card className="group flex flex-col transition-shadow hover:shadow-md">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <CardTitle className="line-clamp-2 text-base leading-snug">
              {job.title}
            </CardTitle>
            <div className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
              <Building2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{job.company}</span>
            </div>
          </div>
          <Badge
            variant="secondary"
            className={`shrink-0 text-[11px] font-medium ${sourceBadgeVariant[job.source] ?? ""}`}
          >
            {job.source}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="flex-1 pb-3">
        <p className="line-clamp-3 text-sm text-muted-foreground">
          {job.description}
        </p>
      </CardContent>

      <CardFooter className="flex items-center justify-between border-t pt-3">
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {job.location && (
            <span className="flex items-center gap-1">
              <MapPin className="h-3 w-3" />
              {job.location}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {timeAgo(job.postedAt)}
          </span>
        </div>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" asChild>
          <a href={job.url} target="_blank" rel="noopener noreferrer">
            View
            <ExternalLink className="ml-1 h-3 w-3" />
          </a>
        </Button>
      </CardFooter>
    </Card>
  );
}
