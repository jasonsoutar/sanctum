"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface AuthResult {
  context: string;
  label: string;
  status: "ok" | "expired" | "error";
  identity?: string;
  error?: string;
}

interface ToolCheckResult {
  status: "ok" | "expired" | "error";
  message: string;
}

interface KubeAuthStatusProps {
  contexts: { context: string; label: string }[];
}

const statusIcon = (s: "ok" | "expired" | "error") => {
  switch (s) {
    case "ok": return "✅";
    case "expired": return "🔑";
    case "error": return "❌";
  }
};

export function KubeAuthStatus({ contexts }: KubeAuthStatusProps) {
  const [results, setResults] = useState<AuthResult[]>([]);
  const [logGrabber, setLogGrabber] = useState<ToolCheckResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const check = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/kube-auth?contexts=${encodeURIComponent(JSON.stringify(contexts))}`
      );
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setResults(data.results);
      setLogGrabber(data.logGrabber);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to check");
    } finally {
      setLoading(false);
    }
  }, [contexts]);

  useEffect(() => {
    check();
  }, [check]);

  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium">🔐 Auth Status</CardTitle>
        <Button variant="outline" size="sm" onClick={check} disabled={loading}>
          {loading ? "Checking..." : "Check"}
        </Button>
      </CardHeader>
      <CardContent>
        {error && <p className="text-destructive text-sm mb-2">{error}</p>}

        {/* Tools row */}
        {logGrabber && (
          <div className="mb-3">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-2">Tools</p>
            <div
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border cursor-pointer hover:bg-accent transition-colors"
              onClick={() => setExpanded(expanded === "log-grabber" ? null : "log-grabber")}
            >
              <span>{statusIcon(logGrabber.status)}</span>
              <span className="text-sm">Datadog</span>
            </div>
            {expanded === "log-grabber" && (
              <div className="mt-2 p-2 rounded-md bg-muted text-xs font-mono">
                {logGrabber.message}
              </div>
            )}
          </div>
        )}

        {/* Kube contexts grid */}
        <p className="text-xs text-muted-foreground uppercase tracking-wider mb-2">Kubernetes</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {results.map((r) => (
            <div
              key={r.context}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border cursor-pointer hover:bg-accent transition-colors"
              onClick={() => setExpanded(expanded === r.context ? null : r.context)}
            >
              <span>{statusIcon(r.status)}</span>
              <span className="text-sm truncate">{r.label}</span>
            </div>
          ))}
        </div>
        {expanded && expanded !== "log-grabber" && (() => {
          const r = results.find((x) => x.context === expanded);
          if (!r) return null;
          return (
            <div className="mt-2 p-2 rounded-md bg-muted text-xs font-mono space-y-1">
              <div><span className="text-muted-foreground">Context:</span> {r.context}</div>
              <div><span className="text-muted-foreground">Status:</span> <Badge variant={r.status === "ok" ? "default" : "destructive"} className="text-xs">{r.status}</Badge></div>
              {r.status === "ok" && r.identity && (
                <div><span className="text-muted-foreground">Identity:</span> {r.identity}</div>
              )}
              {r.status !== "ok" && r.error && (
                <div><span className="text-muted-foreground">Error:</span> {r.error}</div>
              )}
            </div>
          );
        })()}
      </CardContent>
    </Card>
  );
}
