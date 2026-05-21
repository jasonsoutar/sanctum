import { notFound } from "next/navigation";
import { GrafanaPanel } from "@/components/grafana-panel";
import { WorkflowStatus } from "@/components/workflow-status";
import { ScriptRunner } from "@/components/script-runner";
import config from "@/config";

export function generateStaticParams() {
  return config.categories.flatMap((c) =>
    c.projects.map((p) => ({ category: c.slug, project: p.slug }))
  );
}

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ category: string; project: string }>;
}) {
  const { category: catSlug, project: projSlug } = await params;
  const category = config.categories.find((c) => c.slug === catSlug);
  if (!category) notFound();
  const project = category.projects.find((p) => p.slug === projSlug);
  if (!project) notFound();

  const hasPanels = project.grafanaPanels && project.grafanaPanels.length > 0;
  const hasWorkflows = project.workflows && project.workflows.length > 0;
  const hasScripts = project.scripts && project.scripts.length > 0;
  const hasContent = hasPanels || hasWorkflows || hasScripts;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">
          {project.icon} {project.label}
        </h1>
        <p className="text-muted-foreground mt-1">{project.description}</p>
      </div>

      {!hasContent && (
        <p className="text-muted-foreground">
          No panels, workflows, or scripts configured for this project yet.
          Add them in <code className="text-xs bg-muted px-1 py-0.5 rounded">src/config.ts</code>.
        </p>
      )}

      {(hasPanels || hasWorkflows) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {project.grafanaPanels?.map((panel, i) => (
            <GrafanaPanel key={i} title={panel.title} src={panel.src} height={panel.height} />
          ))}
          {project.workflows?.map((wf, i) => (
            <WorkflowStatus key={i} repo={wf.repo} />
          ))}
        </div>
      )}

      {hasScripts && (
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">Actions</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {project.scripts?.map((s, i) => (
              <ScriptRunner key={i} label={s.label} command={s.command} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
