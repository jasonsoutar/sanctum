"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface FailedWorkflow {
  repo: string;
  workflowName: string;
  failedRun: { url: string; date: string; branch: string };
  lastSuccess: { url: string; date: string; branch: string } | null;
}

interface FailedBuildsProps {
  repos: string[];
}

function sortWorkflows(wfs: FailedWorkflow[]): FailedWorkflow[] {
  return [...wfs].sort((a, b) => {
    if (!a.lastSuccess && !b.lastSuccess) return 0;
    if (!a.lastSuccess) return 1;
    if (!b.lastSuccess) return -1;
    return new Date(b.lastSuccess.date).getTime() - new Date(a.lastSuccess.date).getTime();
  });
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function repoShortName(repo: string): string {
  return repo.split("/").pop() || repo;
}

export function FailedBuilds({ repos }: FailedBuildsProps) {
  const [workflows, setWorkflows] = useState<FailedWorkflow[]>([]);
  const [loading, setLoading] = useState(false);
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ total: number; checked: number; phase?: string; ttl?: number } | null>(null);
  const accumulatorRef = useRef<FailedWorkflow[]>([]);

  const startStream = useCallback((forceRefresh = false) => {
    setLoading(true);
    setStarted(true);
    setError(null);
    setWorkflows([]);
    setProgress(null);
    accumulatorRef.current = [];

    const params = new URLSearchParams({ repos: repos.join(",") });
    if (forceRefresh) params.set("force", "1");
    const url = `/api/failed-builds?${params.toString()}`;
    const eventSource = new EventSource(url);

    eventSource.addEventListener("result", (e) => {
      const wf = JSON.parse(e.data) as FailedWorkflow;
      accumulatorRef.current = [...accumulatorRef.current, wf];
      setWorkflows(sortWorkflows(accumulatorRef.current));
    });

    eventSource.addEventListener("progress", (e) => {
      const data = JSON.parse(e.data) as { total: number; checked: number; phase?: string; ttl?: number };
      setProgress(data);
    });

    eventSource.addEventListener("done", () => {
      setLoading(false);
      setProgress(null);
      eventSource.close();
    });

    eventSource.onerror = () => {
      setError("Connection lost");
      setLoading(false);
      eventSource.close();
    };

    return eventSource;
  }, [repos]);

  // Don't auto-load on mount — wait for manual Refresh

  return (
    <Card className="col-span-full">
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-sm font-medium">
            ❌ Failed Builds (by last success)
          </CardTitle>
          {progress && (
            <p className="text-xs text-muted-foreground mt-1">
              {progress.phase === "cached"
                ? `Cached · ${workflows.length} failed · refreshes in ${Math.floor((progress.ttl || 0) / 60)}m ${(progress.ttl || 0) % 60}s`
                : `Checked ${progress.checked}/${progress.total} workflows · ${workflows.length} failed`}
            </p>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={() => startStream(true)} disabled={loading}>
          {loading ? "Loading..." : "Refresh"}
        </Button>
      </CardHeader>
      <CardContent>
        {error && <p className="text-destructive text-sm">{error}</p>}
        {!started && !loading && (
          <p className="text-muted-foreground text-sm">Click Refresh to load failed builds</p>
        )}
        {started && !error && workflows.length === 0 && !loading && (
          <p className="text-muted-foreground text-sm">🎉 All workflows passing!</p>
        )}
        <div className="space-y-1">
          {workflows.map((wf, i) => (
            <div
              key={`${wf.repo}-${wf.workflowName}`}
              className="flex items-center justify-between p-2 rounded-md hover:bg-accent transition-colors"
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-xs shrink-0">
                    {repoShortName(wf.repo)}
                  </Badge>
                  <span className="text-sm font-medium truncate">{wf.workflowName}</span>
                </div>
                <span className="text-xs text-muted-foreground">
                  Failed on <code>{wf.failedRun.branch}</code> · {timeAgo(wf.failedRun.date)}
                  {wf.lastSuccess
                    ? ` · last success: ${timeAgo(wf.lastSuccess.date)}`
                    : " · no recent success found"}
                </span>
              </div>
              <div className="flex gap-2 shrink-0">
                <a href={wf.failedRun.url} target="_blank" rel="noopener noreferrer">
                  <Badge variant="destructive" className="cursor-pointer">Failed</Badge>
                </a>
                {wf.lastSuccess && (
                  <a href={wf.lastSuccess.url} target="_blank" rel="noopener noreferrer">
                    <Badge variant="secondary" className="cursor-pointer">Last ✅</Badge>
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
