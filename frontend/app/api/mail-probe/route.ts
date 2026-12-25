import { NextResponse } from "next/server";
import net from "node:net";

/**
 * One question: can this deployment open an outbound SMTP connection?
 *
 * Render cannot - the TCP connect to smtp.gmail.com:587 never completes and the
 * worker is killed. This route answers the same question for Vercel by opening
 * the socket and reporting the greeting. It sends nothing and holds no secret.
 */
export const dynamic = "force-dynamic";

function probe(host: string, port: number, timeoutMs: number): Promise<{ ok: boolean; greeting?: string; error?: string; ms: number }> {
  const started = Date.now();
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (result: { ok: boolean; greeting?: string; error?: string }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ...result, ms: Date.now() - started });
    };
    socket.setTimeout(timeoutMs);
    socket.on("data", (buffer) => finish({ ok: true, greeting: buffer.toString("utf8").slice(0, 80).trim() }));
    socket.on("timeout", () => finish({ ok: false, error: `timed out after ${timeoutMs}ms` }));
    socket.on("error", (error) => finish({ ok: false, error: `${error.name}: ${error.message}` }));
    socket.connect(port, host, () => {
      /* wait for the greeting, or the timeout */
    });
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const host = url.searchParams.get("host") ?? "smtp.gmail.com";
  const port = Number(url.searchParams.get("port") ?? "587");
  const result = await probe(host, port, 8000);
  return NextResponse.json({ host, port, ...result }, { status: result.ok ? 200 : 502 });
}
