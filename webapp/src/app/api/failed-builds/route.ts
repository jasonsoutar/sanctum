import { NextRequest } from "next/server";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

interface GhRun {
  conclusion: string;
  headBranch: string;
  updatedAt: string;
  url: string;
}

async function gh(args: string): Promise<string | null> {
  try {
    const { stdout } = await execAsync(`gh ${args}`, { timeout: 30_000 });
    return stdout;
  } catch {
    return null;
  }
}

async function getWorkflowNames(repo: string): Promise<string[]> {
  const output = await gh(`workflow list --repo ${repo} --json name --limit 200`);
  if (!output) return [];
  return (JSON.parse(output) as { name: string }[]).map((w) => w.name);
}

async function getLatestRun(repo: string, workflow: string): Promise<GhRun | null> {
  const output = await gh(
    `run list --repo ${repo} --workflow "${workflow}" --limit 1 --json conclusion,headBranch,updatedAt,url`
  );
  if (!output) return null;
  const runs = JSON.parse(output) as GhRun[];
  return runs[0] || null;
}

async function getLastSuccess(repo: string, workflow: string): Promise<GhRun | null> {
  const output = await gh(
    `run list --repo ${repo} --workflow "${workflow}" --status success --limit 1 --json conclusion,headBranch,updatedAt,url`
  );
  if (!output) return null;
  const runs = JSON.parse(output) as GhRun[];
  return runs[0] || null;
}

// In-memory cache
interface FailedWorkflowResult {
  repo: string;
  workflowName: string;
  failedRun: { url: string; date: string; branch: string };
  lastSuccess: { url: string; date: string; branch: string } | null;
}

interface CacheEntry {
  results: FailedWorkflowResult[];
  timestamp: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const cache = new Map<string, CacheEntry>();

function getCacheKey(repos: string[]): string {
  return [...repos].sort().join(",");
}

async function fetchFailedBuilds(
  repoList: string[],
  onResult: (wf: FailedWorkflowResult) => void,
  onProgress: (total: number, checked: number) => void,
): Promise<FailedWorkflowResult[]> {
  const results: FailedWorkflowResult[] = [];

  // Step 1: Fetch all workflow names in parallel
  const repoWorkflows = await Promise.all(
    repoList.map(async (repo) => ({
      repo,
      workflows: await getWorkflowNames(repo),
    }))
  );

  const totalWorkflows = repoWorkflows.reduce((sum, r) => sum + r.workflows.length, 0);
  onProgress(totalWorkflows, 0);

  // Step 2: Check all workflows in parallel
  let checked = 0;
  const checkWorkflow = async (repo: string, workflowName: string) => {
    const latest = await getLatestRun(repo, workflowName);
    checked++;

    if (latest && latest.conclusion === "failure") {
      const lastSuccess = await getLastSuccess(repo, workflowName);

      const wf: FailedWorkflowResult = {
        repo,
        workflowName,
        failedRun: {
          url: latest.url,
          date: latest.updatedAt,
          branch: latest.headBranch,
        },
        lastSuccess: lastSuccess
          ? {
              url: lastSuccess.url,
              date: lastSuccess.updatedAt,
              branch: lastSuccess.headBranch,
            }
          : null,
      };
      results.push(wf);
      onResult(wf);
    }

    onProgress(totalWorkflows, checked);
  };

  const CONCURRENCY = 15;
  const tasks = repoWorkflows.flatMap(({ repo, workflows }) =>
    workflows.map((wf) => () => checkWorkflow(repo, wf))
  );

  for (let i = 0; i < tasks.length; i += CONCURRENCY) {
    await Promise.all(tasks.slice(i, i + CONCURRENCY).map((fn) => fn()));
  }

  return results;
}

export async function GET(req: NextRequest) {
  const repos = req.nextUrl.searchParams.get("repos");
  if (!repos) {
    return new Response(JSON.stringify({ error: "repos parameter required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const repoList = repos.split(",").map((r) => r.trim());
  const force = req.nextUrl.searchParams.get("force") === "1";
  const cacheKey = getCacheKey(repoList);
  const cached = cache.get(cacheKey);
  const encoder = new TextEncoder();

  // If cache is fresh and not force-refreshing, stream cached results immediately
  if (!force && cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    const stream = new ReadableStream({
      start(controller) {
        const send = (event: string, data: unknown) => {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        };
        const ttlRemaining = Math.round((CACHE_TTL_MS - (Date.now() - cached.timestamp)) / 1000);
        send("progress", { phase: "cached", total: cached.results.length, checked: cached.results.length, ttl: ttlRemaining });
        for (const wf of cached.results) {
          send("result", wf);
        }
        send("done", { cached: true, ttl: ttlRemaining });
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  }

  // Otherwise, fetch fresh data and stream as before
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      const results = await fetchFailedBuilds(
        repoList,
        (wf) => send("result", wf),
        (total, checked) => send("progress", { phase: "checking", total, checked }),
      );

      cache.set(cacheKey, { results, timestamp: Date.now() });

      send("done", { cached: false });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
