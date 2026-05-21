import { NextRequest, NextResponse } from "next/server";
import { exec } from "child_process";

export async function POST(req: NextRequest) {
  const { command } = await req.json();

  if (!command || typeof command !== "string") {
    return NextResponse.json({ error: "command required" }, { status: 400 });
  }

  return new Promise<NextResponse>((resolve) => {
    const child = exec(command, { timeout: 60_000 });
    let stdout = "";
    let stderr = "";

    child.stdout?.on("data", (data) => {
      stdout += data;
    });

    child.stderr?.on("data", (data) => {
      stderr += data;
    });

    child.on("close", (code) => {
      resolve(
        NextResponse.json({
          exitCode: code,
          stdout,
          stderr,
        })
      );
    });

    child.on("error", (err) => {
      resolve(
        NextResponse.json(
          { error: err.message, stdout, stderr },
          { status: 500 }
        )
      );
    });
  });
}
