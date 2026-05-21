"use client";

import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface Panel {
  id: number;
  title: string;
  type: string;
  width: number;
  height: number;
}

interface GrafanaDashboardProps {
  grafanaBase: string;
  dashboardUid: string;
  orgId?: number;
  from?: string;
  to?: string;
  excludePanelIds?: number[];
}

export function GrafanaDashboard({
  grafanaBase,
  dashboardUid,
  orgId = 1,
  from = "now-2d",
  to = "now",
  excludePanelIds = [],
}: GrafanaDashboardProps) {
  const [panels, setPanels] = useState<Panel[]>([]);
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchPanels = async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/grafana-panels?uid=${encodeURIComponent(dashboardUid)}&base=${encodeURIComponent(grafanaBase)}`
        );
        if (!res.ok) throw new Error(await res.text());
        const data = await res.json();
        const filtered = excludePanelIds.length > 0
          ? data.panels.filter((p: Panel) => !excludePanelIds.includes(p.id))
          : data.panels;
        setPanels(filtered);
        setTitle(data.title);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load");
      } finally {
        setLoading(false);
      }
    };
    fetchPanels();
  }, [grafanaBase, dashboardUid]);

  const iframeSrc = (panelId: number) =>
    `${grafanaBase}/d-solo/${dashboardUid}?orgId=${orgId}&from=${from}&to=${to}&panelId=${panelId}&theme=dark`;

  // Full-width panels (tables, etc.) span all 3 columns
  const colSpan = (panel: Panel) => (panel.width >= 20 ? "lg:col-span-3" : "");
  const panelHeight = (panel: Panel) => {
    if (panel.type === "table") return 400;
    if (panel.type === "gauge") return 250;
    return 300;
  };

  return (
    <Card className="col-span-full">
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium">
          📊 {title || "Grafana Dashboard"}
        </CardTitle>
        <a
          href={`${grafanaBase}/d/${dashboardUid}?orgId=${orgId}&from=${from}&to=${to}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Button variant="outline" size="sm">Open in Grafana</Button>
        </a>
      </CardHeader>
      <CardContent>
        {loading && <p className="text-muted-foreground text-sm">Loading panels...</p>}
        {error && <p className="text-destructive text-sm">{error}</p>}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {panels.map((panel) => (
            <div key={panel.id} className={colSpan(panel)}>
              <p className="text-xs text-muted-foreground mb-1">{panel.title}</p>
              <iframe
                src={iframeSrc(panel.id)}
                width="100%"
                height={panelHeight(panel)}
                frameBorder="0"
                className="rounded-md"
                allowFullScreen
              />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
