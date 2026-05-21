"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

interface ScriptRunnerProps {
  label: string;
  command: string;
}

export function ScriptRunner({ label, command }: ScriptRunnerProps) {
  const [output, setOutput] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const run = async () => {
    setRunning(true);
    setOutput(null);
    try {
      const res = await fetch("/api/run-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command }),
      });
      const data = await res.json();
      setOutput(
        [
          data.stdout && `${data.stdout}`,
          data.stderr && `STDERR:\n${data.stderr}`,
          `Exit code: ${data.exitCode}`,
        ]
          .filter(Boolean)
          .join("\n")
      );
    } catch (e) {
      setOutput(e instanceof Error ? e.message : "Error");
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium">{label}</CardTitle>
        <Button variant="outline" size="sm" onClick={run} disabled={running}>
          {running ? "Running..." : "Run"}
        </Button>
      </CardHeader>
      {output !== null && (
        <CardContent>
          <pre className="text-xs bg-black/50 p-3 rounded-md overflow-auto max-h-64 whitespace-pre-wrap font-mono">
            {output}
          </pre>
        </CardContent>
      )}
    </Card>
  );
}
