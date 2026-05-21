import { NextRequest } from "next/server";

interface GrafanaPanel {
  id: number;
  title: string;
  type: string;
  width: number;
  height: number;
}

export async function GET(req: NextRequest) {
  const dashboardUid = req.nextUrl.searchParams.get("uid");
  const grafanaBase = req.nextUrl.searchParams.get("base");

  if (!dashboardUid || !grafanaBase) {
    return new Response(
      JSON.stringify({ error: "uid and base parameters required" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const res = await fetch(`${grafanaBase}/api/dashboards/uid/${dashboardUid}`);
    if (!res.ok) throw new Error(`Grafana API returned ${res.status}`);
    const data = await res.json();

    const panels: GrafanaPanel[] = (data.dashboard.panels || []).map(
      (p: { id: number; title: string; type: string; gridPos: { w: number; h: number } }) => ({
        id: p.id,
        title: p.title,
        type: p.type,
        width: p.gridPos.w,
        height: p.gridPos.h,
      })
    );

    return new Response(JSON.stringify({ panels, title: data.dashboard.title }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unknown error";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
