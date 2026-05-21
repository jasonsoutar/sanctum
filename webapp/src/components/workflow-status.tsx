"use client";

import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface WorkflowRun {
  name: string;
  status: string;
  conclusion: string | null;
  head_branch: string;
  updated_at: string;
  html_url: string;
}

interface WorkflowStatusProps {
  repo: string;
}

export function WorkflowStatus({ repo }: WorkflowStatusProps) {
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRuns = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/workflows?repo=${encodeURIComponent(repo)}`
      );
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setRuns(data.runs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to fetch");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRuns();
    const interval = setInterval(fetchRuns, 60_000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo]);

  const conclusionColor = (conclusion: string | null, status: string) => {
    if (status === "in_progress") return "default";
    switch (conclusion) {
      case "success":
        return "default" as const;
      case "failure":
        return "destructive" as const;
      case "cancelled":
        return "secondary" as const;
      default:
        return "outline" as const;
    }
  };

  const conclusionLabel = (conclusion: string | null, status: string) => {
    if (status === "in_progress") return "🔄 Running";
    switch (conclusion) {
      case "success":
        return "✅ Success";
      case "failure":
        return "❌ Failed";
      case "cancelled":
        return "⏹️ Cancelled";
      default:
        return conclusion || status;
    }
  };

  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium">
          GHA Workflows — {repo}
        </CardTitle>
        <Button variant="outline" size="sm" onClick={fetchRuns} disabled={loading}>
          {loading ? "Loading..." : "Refresh"}
        </Button>
      </CardHeader>
      <CardContent>
        {error && (
          <p className="text-destructive text-sm">{error}</p>
        )}
        {!error && runs.length === 0 && !loading && (
          <p className="text-muted-foreground text-sm">No workflow runs found</p>
        )}
        <div className="space-y-2">
          {runs.map((run, i) => (
            <a
              key={i}
              href={run.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between p-2 rounded-md hover:bg-accent transition-colors"
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{run.name}</span>
                <span className="text-xs text-muted-foreground">
                  {run.head_branch} · {new Date(run.updated_at).toLocaleString()}
                </span>
              </div>
              <Badge variant={conclusionColor(run.conclusion, run.status)}>
                {conclusionLabel(run.conclusion, run.status)}
              </Badge>
            </a>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
