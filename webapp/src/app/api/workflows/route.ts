import { NextRequest, NextResponse } from "next/server";
import { execSync } from "child_process";

export async function GET(req: NextRequest) {
  const repo = req.nextUrl.searchParams.get("repo");
  if (!repo) {
    return NextResponse.json({ error: "repo parameter required" }, { status: 400 });
  }

  try {
    const output = execSync(
      `gh run list --repo ${repo} --limit 15 --json name,status,conclusion,headBranch,updatedAt,url`,
      { encoding: "utf-8", timeout: 15_000 }
    );

    const rawRuns = JSON.parse(output) as Array<{
      name: string;
      status: string;
      conclusion: string;
      headBranch: string;
      updatedAt: string;
      url: string;
    }>;

    const runs = rawRuns.map((r) => ({
      name: r.name,
      status: r.status,
      conclusion: r.conclusion,
      head_branch: r.headBranch,
      updated_at: r.updatedAt,
      html_url: r.url,
    }));

    return NextResponse.json({ runs });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unknown error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
