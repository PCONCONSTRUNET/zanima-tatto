import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIpAndAgent } from "@/lib/security/session";
import type { GatewayProvider, Prisma } from "@prisma/client";
import {
  confirmMercadoPagoLocalPayment,
  fetchMercadoPagoPayment,
  getActiveMercadoPagoRuntime,
} from "@/lib/mercadopago";

function verifyMercadoPagoSignature(
  rawBody: string,
  xSignature: string | null,
  secret: string
): boolean {
  if (!xSignature || !secret) return false;
  const parts = Object.fromEntries(
    xSignature.split(",").map((kv) => {
      const [k, ...v] = kv.split("=");
      return [k.trim(), v.join("=").trim()];
    })
  );

  const v1 = parts.v1;
  const ts = parts.ts;
  if (!v1) {
    const expected = crypto
      .createHmac("sha256", secret)
      .update(rawBody)
      .digest("hex");
    const a = Buffer.from(xSignature.replace(/^sha256=/i, ""));
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  const manifest = ts ? `ts=${ts};${rawBody}` : rawBody;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(manifest)
    .digest("hex");
  const a = Buffer.from(v1);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handleMercadoPagoEvent(
  payload: Record<string, unknown>,
  queryId?: string | null
) {
  const dataObj =
    payload.data && typeof payload.data === "object"
      ? (payload.data as Record<string, unknown>)
      : null;

  const paymentId =
    queryId ||
    (dataObj?.id ? String(dataObj.id) : null) ||
    (payload.id ? String(payload.id) : null);

  const directExternalRef = payload.external_reference
    ? String(payload.external_reference)
    : null;
  const directStatus = String(payload.status || "").toLowerCase();

  // 1. Se já veio aprovado diretamente com external_reference
  if (directExternalRef && directStatus === "approved") {
    await confirmMercadoPagoLocalPayment(directExternalRef);
    return;
  }

  // 2. Se temos o paymentId, consulta diretamente na API do Mercado Pago
  if (paymentId) {
    const runtime = await getActiveMercadoPagoRuntime().catch(() => null);
    if (runtime?.accessToken) {
      const mpPayment = await fetchMercadoPagoPayment(
        paymentId,
        runtime.accessToken
      ).catch(() => null);
      if (
        mpPayment &&
        mpPayment.status === "approved" &&
        mpPayment.externalReference
      ) {
        await confirmMercadoPagoLocalPayment(mpPayment.externalReference);
      }
    }
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { ipAddress } = await getClientIpAndAgent();
  const limit = checkRateLimit(`webhook:${ipAddress}`, 120, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { provider } = await context.params;
  const providerMap: Record<string, GatewayProvider> = {
    "mercado-pago": "MERCADO_PAGO",
    "efi-bank": "EFI_BANK",
  };
  const gateway = providerMap[provider];
  if (!gateway) {
    return NextResponse.json({ error: "Gateway desconhecido" }, { status: 404 });
  }

  const rawBody = await request.text().catch(() => "");
  let payload: Record<string, unknown> = {};
  try {
    payload = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    payload = {};
  }

  const secret =
    gateway === "MERCADO_PAGO"
      ? process.env.MERCADOPAGO_WEBHOOK_SECRET
      : process.env.EFI_WEBHOOK_SECRET;

  const signature =
    request.headers.get("x-signature") ||
    request.headers.get("x-webhook-signature");

  if (secret) {
    const valid = verifyMercadoPagoSignature(rawBody, signature, secret);
    if (!valid) {
      return NextResponse.json({ error: "Assinatura inválida." }, { status: 401 });
    }
  }

  const eventId = String(
    payload.id ||
      payload.eventId ||
      crypto.createHash("sha256").update(rawBody || Date.now().toString()).digest("hex")
  );
  const eventType = String(payload.type || payload.action || "payment.update");

  const alreadyProcessed = await prisma.paymentWebhookEvent.findUnique({
    where: { eventId },
  });
  if (alreadyProcessed) {
    return NextResponse.json({ ok: true, deduplicated: true });
  }

  await prisma.paymentWebhookEvent
    .create({
      data: {
        provider: gateway,
        eventId,
        eventType,
        payloadJson: payload as Prisma.InputJsonValue,
        signatureValid: Boolean(secret ? true : false),
        processedAt: new Date(),
      },
    })
    .catch(() => {});

  if (gateway === "MERCADO_PAGO") {
    await handleMercadoPagoEvent(payload);
  }

  return NextResponse.json({ ok: true });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  if (provider !== "mercado-pago") {
    return NextResponse.json({ ok: true });
  }

  const url = new URL(request.url);
  const topic = url.searchParams.get("topic");
  const id = url.searchParams.get("id");

  if (topic === "payment" && id) {
    await handleMercadoPagoEvent({}, id);
  }

  return NextResponse.json({ ok: true });
}
