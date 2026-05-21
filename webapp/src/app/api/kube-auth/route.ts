import { NextRequest } from "next/server";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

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

async function checkLogGrabber(): Promise<ToolCheckResult> {
  try {
    const home = process.env.HOME || process.env.USERPROFILE || "";
    const { stdout, stderr } = await execAsync(`${home}/bin/log-grabber.ts --check`, { timeout: 10_000 });
    const output = (stdout + stderr).trim();
    const hasError = output.toLowerCase().includes("expired") || output.toLowerCase().includes("unauthorized") || output.toLowerCase().includes("error");
    return {
      status: hasError ? "expired" : "ok",
      message: output || "OK",
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unknown error";
    return { status: "error", message: msg.split("\n").pop() || msg };
  }
}

async function checkContext(context: string, label: string): Promise<AuthResult> {
  try {
    const { stdout } = await execAsync(
      `kubectl auth whoami --context ${context} -o json`,
      { timeout: 10_000 }
    );
    const parsed = JSON.parse(stdout);
    const username = parsed?.status?.userInfo?.username || "authenticated";
    return { context, label, status: "ok", identity: username };
  } catch {
    // Fallback: try get namespaces
    try {
      await execAsync(
        `kubectl --context ${context} get namespaces --no-headers -o name`,
        { timeout: 10_000 }
      );
      return { context, label, status: "ok", identity: "authenticated (whoami unsupported)" };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unknown error";
      const isExpired = msg.includes("expired") || msg.includes("unauthorized") || msg.includes("Unauthorized") || msg.includes("token");
      return {
        context,
        label,
        status: isExpired ? "expired" : "error",
        error: isExpired ? "Token expired" : "Auth failed",
      };
    }
  }
}

export async function GET(req: NextRequest) {
  const contexts = req.nextUrl.searchParams.get("contexts");
  if (!contexts) {
    return new Response(JSON.stringify({ error: "contexts parameter required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const contextList: { context: string; label: string }[] = JSON.parse(contexts);

  // Check kube contexts and log-grabber in parallel
  const [kubeResults, logGrabberResult] = await Promise.all([
    Promise.all(contextList.map((c) => checkContext(c.context, c.label))),
    checkLogGrabber(),
  ]);

  return new Response(JSON.stringify({ results: kubeResults, logGrabber: logGrabberResult }), {
    headers: { "Content-Type": "application/json" },
  });
}
