import Link from "next/link";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { GrafanaPanel } from "@/components/grafana-panel";
import { GrafanaDashboard } from "@/components/grafana-dashboard";
import { FailedBuilds } from "@/components/failed-builds";
import { KubeAuthStatus } from "@/components/kube-auth-status";
import config from "@/config";

export default function Home() {
  return (
    <div className="space-y-8">
      {/* Top row: categories + auth status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {config.categories.map((cat) => (
            <Link key={cat.slug} href={`/${cat.slug}`}>
              <Card className="hover:bg-accent transition-colors cursor-pointer h-full">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <span className="text-2xl">{cat.icon}</span>
                    {cat.label}
                  </CardTitle>
                  <CardDescription>{cat.description}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
          <Link href="/all">
            <Card className="hover:bg-accent transition-colors cursor-pointer h-full">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <span className="text-2xl">📦</span>
                  All Projects
                </CardTitle>
                <CardDescription>View all projects</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </div>
        {config.kubeContexts.length > 0 && (
          <div>
            <KubeAuthStatus contexts={config.kubeContexts} />
          </div>
        )}
      </div>

      {/* Failed builds */}
      {config.failedBuildsRepos.length > 0 && (
        <FailedBuilds repos={config.failedBuildsRepos} />
      )}

      {/* Standalone panels */}
      {config.dashboardPanels.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {config.dashboardPanels.map((panel, i) => (
            <GrafanaPanel key={i} title={panel.title} src={panel.src} height={panel.height} />
          ))}
        </div>
      )}

      {/* Grafana dashboards */}
      {config.grafanaDashboards.map((db, i) => (
        <GrafanaDashboard
          key={i}
          grafanaBase={db.grafanaBase}
          dashboardUid={db.dashboardUid}
          orgId={db.orgId}
          from={db.from}
          to={db.to}
          excludePanelIds={db.excludePanelIds}
        />
      ))}
    </div>
  );
}
