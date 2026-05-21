"use client";

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

interface GrafanaPanelProps {
  title: string;
  src: string;
  height?: number;
}

export function GrafanaPanel({ title, src, height = 350 }: GrafanaPanelProps) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <iframe
          src={src}
          width="100%"
          height={height}
          frameBorder="0"
          className="rounded-md"
          allowFullScreen
        />
      </CardContent>
    </Card>
  );
}
