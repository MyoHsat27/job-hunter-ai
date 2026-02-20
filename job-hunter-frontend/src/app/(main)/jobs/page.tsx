"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Briefcase } from "lucide-react";
import { HybridSearchBar } from "@/components/features/hybrid-search-bar";
import { JobCard } from "@/components/shared/job-card";
import { JobCardSkeleton } from "@/components/shared/job-card-skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
} from "@/components/ui/pagination";
import { searchApi } from "@/lib/api";

const PAGE_SIZE = 21;

export default function JobsPage() {
  const [searchParams, setSearchParams] = useState<{
    q?: string;
    location?: string;
  }>({});
  const [currentPage, setCurrentPage] = useState(1);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["jobs", searchParams, currentPage],
    queryFn: () =>
      searchApi
        .search({ ...searchParams, pageSize: PAGE_SIZE, page: currentPage })
        .then((r) => r.data),
  });

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  const handleSearch = (query: string, location: string) => {
    setSearchParams({
      q: query || undefined,
      location: location || undefined,
    });
    setCurrentPage(1);
  };

  const goToPage = (page: number) => {
    if (page < 1 || page > totalPages) return;
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const getPageNumbers = (): (number | "ellipsis")[] => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const pages: (number | "ellipsis")[] = [1];

    if (currentPage > 3) {
      pages.push("ellipsis");
    }

    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }

    if (currentPage < totalPages - 2) {
      pages.push("ellipsis");
    }

    pages.push(totalPages);
    return pages;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      {/* Header + Search */}
      <div className="py-6">
        <h1 className="mb-1 text-2xl font-bold tracking-tight">Find Jobs</h1>
        <p className="mb-4 text-muted-foreground">
          Search thousands of jobs with AI-powered hybrid search.
        </p>
        <HybridSearchBar onSearch={handleSearch} isLoading={isFetching} />
      </div>

      {/* Results */}
      {isLoading ? (
        <div className="grid gap-4 pb-8 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <JobCardSkeleton key={i} />
          ))}
        </div>
      ) : data && data.hits.length > 0 ? (
        <div className="space-y-6 pb-8">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {data.total} {data.total === 1 ? "result" : "results"} found
              {totalPages > 1 && (
                <span className="ml-1">
                  &middot; Page {currentPage} of {totalPages}
                </span>
              )}
            </p>
          </div>

          {isFetching && !isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: PAGE_SIZE }).map((_, i) => (
                <JobCardSkeleton key={i} />
              ))}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.hits.map((job) => (
                <JobCard key={job.id} job={job} />
              ))}
            </div>
          )}

          {totalPages > 1 && (
            <Pagination className="pt-4">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    onClick={() => goToPage(currentPage - 1)}
                    className={
                      currentPage === 1
                        ? "pointer-events-none opacity-50"
                        : "cursor-pointer"
                    }
                  />
                </PaginationItem>

                {getPageNumbers().map((page, idx) =>
                  page === "ellipsis" ? (
                    <PaginationItem key={`ellipsis-${idx}`}>
                      <PaginationEllipsis />
                    </PaginationItem>
                  ) : (
                    <PaginationItem key={page}>
                      <PaginationLink
                        isActive={page === currentPage}
                        onClick={() => goToPage(page)}
                        className="cursor-pointer"
                      >
                        {page}
                      </PaginationLink>
                    </PaginationItem>
                  ),
                )}

                <PaginationItem>
                  <PaginationNext
                    onClick={() => goToPage(currentPage + 1)}
                    className={
                      currentPage === totalPages
                        ? "pointer-events-none opacity-50"
                        : "cursor-pointer"
                    }
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          )}
        </div>
      ) : data ? (
        <EmptyState
          icon={Briefcase}
          title="No jobs found"
          description="Try adjusting your search keywords or location to find more results."
        />
      ) : null}
    </div>
  );
}
