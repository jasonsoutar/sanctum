import Link from "next/link";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import config from "@/config";

export default function AllPage() {
  const allProjects = config.categories.flatMap((cat) =>
    cat.projects.map((p) => ({ ...p, category: cat }))
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">All Projects</h1>
        <p className="text-muted-foreground mt-1">Every project in one view</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {allProjects.map((p) => (
          <Link key={`${p.category.slug}/${p.slug}`} href={`/${p.category.slug}/${p.slug}`}>
            <Card className="hover:bg-accent transition-colors cursor-pointer">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <span className="text-2xl">{p.icon}</span>
                  {p.label}
                </CardTitle>
                <CardDescription>
                  {p.category.label} · {p.description}
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
