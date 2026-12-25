import { NextResponse } from "next/server";
import nodemailer from "nodemailer";

/**
 * The mail relay.
 *
 * Render cannot open an outbound SMTP connection (the socket to Gmail never
 * completes and the worker is killed), but this deployment can: the same probe
 * gets Gmail's greeting in 63ms. So the API asks this route to send, over HTTPS,
 * and the SMTP credentials live here in Vercel's environment only.
 *
 * It is not an open relay: it needs the shared secret the API sends.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.MAIL_RELAY_SECRET ?? "";
  const provided = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || provided !== secret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const user = process.env.EMAIL_HOST_USER ?? "";
  const pass = process.env.EMAIL_HOST_PASSWORD ?? "";
  if (!user || !pass) {
    return NextResponse.json({ error: "channel_unavailable" }, { status: 503 });
  }

  let body: { to?: string; subject?: string; text?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (!body.to || !body.subject || !body.text) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    requireTLS: true,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  try {
    await transport.sendMail({
      from: process.env.DEFAULT_FROM_EMAIL ?? `3LMashy <${user}>`,
      to: body.to,
      subject: body.subject,
      text: body.text,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "UnknownError";
    return NextResponse.json({ error: "send_failed", reason }, { status: 502 });
  }

  return NextResponse.json({ sent: true });
}
