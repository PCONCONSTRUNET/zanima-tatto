import "server-only";
import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import { dispatchNotification, dispatchPushEvent } from "@/lib/notifications";

const MP_API_BASE = "https://api.mercadopago.com";
const MP_AUTH_URL = "https://auth.mercadopago.com/authorization";

export interface StoredMercadoPagoSummary {
  mode?: "OAUTH";
  appClientId?: string;
  appClientSecretEnc?: string;
  appWebhookSecretEnc?: string;
  accessTokenEnc?: string;
  refreshTokenEnc?: string;
  tokenExpiresAt?: string;
  mpUserId?: string;
  publicKey?: string;
  accountName?: string;
  accountEmail?: string;
  connectedAt?: string;
  defaultAccountId?: string | null;
  acceptPix?: boolean;
  acceptCard?: boolean;
}

export interface MercadoPagoGatewayView {
  oauthAppReady: boolean;
  connected: boolean;
  isEnabled: boolean;
  mode: "OAUTH" | "ENV_TOKEN" | "DISCONNECTED";
  mpUserId: string | null;
  accountName: string | null;
  accountEmail: string | null;
  connectedAt: string | null;
  tokenExpiresAt: string | null;
  defaultAccountId: string | null;
  acceptPix: boolean;
  acceptCard: boolean;
  callbackUrl: string;
  webhookUrl: string;
}

function getCryptoSecret(): Buffer {
  const secret =
    process.env.AUTH_SESSION_SECRET ||
    "zanima-dev-fallback-secret-change-in-prod-2026";
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptSecret(plain: string): string {
  const key = getCryptoSecret();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(payload: string | undefined | null): string | null {
  if (!payload) return null;
  const parts = payload.split(".");
  if (parts.length !== 3) return null;
  try {
    const key = getCryptoSecret();
    const iv = Buffer.from(parts[0], "base64url");
    const tag = Buffer.from(parts[1], "base64url");
    const data = Buffer.from(parts[2], "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      "utf8"
    );
  } catch {
    return null;
  }
}

export function resolveAppBaseUrl(): string {
  const raw =
    process.env.APP_BASE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://zanimatatto.vercel.app";
  return raw.replace(/\/+$/, "");
}

export async function getMercadoPagoAppCredentials(): Promise<{
  clientId: string | null;
  clientSecret: string | null;
  webhookSecret: string | null;
}> {
  const envClientId = process.env.MERCADOPAGO_CLIENT_ID?.trim() || null;
  const envClientSecret = process.env.MERCADOPAGO_CLIENT_SECRET?.trim() || null;
  const envWebhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim() || null;

  if (envClientId && envClientSecret) {
    return {
      clientId: envClientId,
      clientSecret: envClientSecret,
      webhookSecret: envWebhookSecret,
    };
  }

  const row = await prisma.notificationChannelConfig
    .findUnique({ where: { provider: "MERCADO_PAGO" } })
    .catch(() => null);
  const summary = readSummary(row?.configSummaryJson);
  const dbClientId = summary.appClientId || null;
  const dbClientSecret = decryptSecret(summary.appClientSecretEnc);
  const dbWebhookSecret = decryptSecret(summary.appWebhookSecretEnc);

  return {
    clientId: envClientId || dbClientId,
    clientSecret: envClientSecret || dbClientSecret,
    webhookSecret: envWebhookSecret || dbWebhookSecret,
  };
}

export async function isMercadoPagoOAuthAppReady(): Promise<boolean> {
  const { clientId, clientSecret } = await getMercadoPagoAppCredentials();
  return Boolean(clientId && clientSecret);
}

export function getMercadoPagoUrls() {
  const base = resolveAppBaseUrl();
  return {
    callbackUrl: `${base}/api/admin/integrations/mercadopago/callback`,
    webhookUrl: `${base}/api/payments/webhook/mercado-pago`,
  };
}

export function signMercadoPagoOAuthState(userId: string): string {
  const issuedAt = String(Date.now());
  const nonce = crypto.randomBytes(8).toString("hex");
  const payload = `${userId}.${issuedAt}.${nonce}`;
  const mac = crypto
    .createHmac("sha256", getCryptoSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${mac}`;
}

export function verifyMercadoPagoOAuthState(
  state: string
): { userId: string } | null {
  const parts = state.split(".");
  if (parts.length !== 4) return null;
  const [userId, issuedAtStr, nonce, providedMac] = parts;
  const issuedAt = Number(issuedAtStr);
  if (!userId || !Number.isFinite(issuedAt)) return null;
  // Estado OAuth válido por 15 minutos
  if (Date.now() - issuedAt > 15 * 60 * 1000) return null;

  const expectedMac = crypto
    .createHmac("sha256", getCryptoSecret())
    .update(`${userId}.${issuedAtStr}.${nonce}`)
    .digest("base64url");

  const a = Buffer.from(providedMac);
  const b = Buffer.from(expectedMac);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { userId };
}

export async function buildMercadoPagoAuthorizeUrl(state: string): Promise<string> {
  const { clientId } = await getMercadoPagoAppCredentials();
  const { callbackUrl } = getMercadoPagoUrls();
  const params = new URLSearchParams({
    client_id: clientId || "",
    response_type: "code",
    platform_id: "mp",
    state,
    redirect_uri: callbackUrl,
  });
  return `${MP_AUTH_URL}?${params.toString()}`;
}

function readSummary(json: unknown): StoredMercadoPagoSummary {
  if (json && typeof json === "object" && !Array.isArray(json)) {
    return json as StoredMercadoPagoSummary;
  }
  return {};
}

export async function getMercadoPagoGatewayView(): Promise<MercadoPagoGatewayView> {
  const row = await prisma.notificationChannelConfig
    .findUnique({ where: { provider: "MERCADO_PAGO" } })
    .catch(() => null);
  const summary = readSummary(row?.configSummaryJson);
  const hasOAuthToken = Boolean(decryptSecret(summary.accessTokenEnc));
  const hasEnvToken = Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN?.trim());
  const { callbackUrl, webhookUrl } = getMercadoPagoUrls();
  const appCreds = await getMercadoPagoAppCredentials();

  const connected = hasOAuthToken || hasEnvToken;
  const mode: MercadoPagoGatewayView["mode"] = hasOAuthToken
    ? "OAUTH"
    : hasEnvToken
      ? "ENV_TOKEN"
      : "DISCONNECTED";

  return {
    oauthAppReady: Boolean(appCreds.clientId && appCreds.clientSecret),
    connected,
    isEnabled: row ? row.isEnabled && connected : hasEnvToken,
    mode,
    mpUserId: summary.mpUserId || null,
    accountName: summary.accountName || null,
    accountEmail: summary.accountEmail || null,
    connectedAt: summary.connectedAt || null,
    tokenExpiresAt: summary.tokenExpiresAt || null,
    defaultAccountId: summary.defaultAccountId ?? null,
    acceptPix: summary.acceptPix ?? true,
    acceptCard: summary.acceptCard ?? true,
    callbackUrl,
    webhookUrl,
  };
}

export async function exchangeMercadoPagoCode(code: string) {
  const { clientId, clientSecret } = await getMercadoPagoAppCredentials();
  if (!clientId || !clientSecret) {
    throw new Error("Aplicação OAuth do Mercado Pago não configurada.");
  }

  const { callbackUrl } = getMercadoPagoUrls();
  const res = await fetch(`${MP_API_BASE}/oauth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: callbackUrl,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(
      data?.message || data?.error_description || "Falha ao autorizar Mercado Pago."
    );
  }

  return data as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    public_key?: string;
    user_id?: number | string;
  };
}

export async function fetchMercadoPagoProfile(accessToken: string) {
  const res = await fetch(`${MP_API_BASE}/users/me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data) return null;
  const fullName = [data.first_name, data.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  return {
    id: data.id ? String(data.id) : null,
    name: fullName || data.nickname || "Conta Mercado Pago",
    email: typeof data.email === "string" ? data.email : null,
  };
}

async function refreshOAuthTokenIfNeeded(
  row: { id: string; configSummaryJson: Prisma.JsonValue; isEnabled: boolean } | null
): Promise<string | null> {
  if (!row) return null;
  const summary = readSummary(row.configSummaryJson);
  const currentAccess = decryptSecret(summary.accessTokenEnc);
  const refreshToken = decryptSecret(summary.refreshTokenEnc);
  const expiresAtMs = summary.tokenExpiresAt
    ? new Date(summary.tokenExpiresAt).getTime()
    : 0;

  const needsRefresh =
    expiresAtMs > 0 && expiresAtMs - Date.now() < 24 * 60 * 60 * 1000;

  if (!needsRefresh && currentAccess) {
    return currentAccess;
  }

  const { clientId, clientSecret } = await getMercadoPagoAppCredentials();
  if (!refreshToken || !clientId || !clientSecret) {
    return currentAccess;
  }

  const res = await fetch(`${MP_API_BASE}/oauth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    return currentAccess;
  }

  const nextExpiry = new Date(
    Date.now() + Number(data.expires_in || 15552000) * 1000
  ).toISOString();

  const nextSummary: StoredMercadoPagoSummary = {
    ...summary,
    accessTokenEnc: encryptSecret(data.access_token),
    refreshTokenEnc: data.refresh_token
      ? encryptSecret(data.refresh_token)
      : summary.refreshTokenEnc,
    tokenExpiresAt: nextExpiry,
  };

  await prisma.notificationChannelConfig
    .update({
      where: { provider: "MERCADO_PAGO" },
      data: {
        configSummaryJson: nextSummary as Prisma.InputJsonValue,
      },
    })
    .catch(() => {});

  return data.access_token as string;
}

export async function getActiveMercadoPagoRuntime(): Promise<{
  accessToken: string;
  defaultAccountId: string | null;
  acceptPix: boolean;
  acceptCard: boolean;
} | null> {
  const row = await prisma.notificationChannelConfig
    .findUnique({ where: { provider: "MERCADO_PAGO" } })
    .catch(() => null);

  const summary = readSummary(row?.configSummaryJson);
  if (row && !row.isEnabled) return null;

  const oauthToken = await refreshOAuthTokenIfNeeded(row);
  const envToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim() || null;
  const accessToken = oauthToken || envToken;
  if (!accessToken) return null;

  return {
    accessToken,
    defaultAccountId: summary.defaultAccountId ?? null,
    acceptPix: summary.acceptPix ?? true,
    acceptCard: summary.acceptCard ?? true,
  };
}

export async function createMercadoPagoPixPayment(params: {
  accessToken: string;
  amount: number;
  description: string;
  externalReference: string;
  payerEmail: string;
  payerName: string;
  payerCpf?: string;
  idempotencyKey: string;
}) {
  const { webhookUrl } = getMercadoPagoUrls();
  const nameParts = params.payerName.trim().split(/\s+/);
  const firstName = nameParts[0] || "Cliente";
  const lastName = nameParts.slice(1).join(" ") || "Zanima";
  const cleanCpf = params.payerCpf ? params.payerCpf.replace(/\D/g, "") : "";

  const res = await fetch(`${MP_API_BASE}/v1/payments`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": params.idempotencyKey,
    },
    body: JSON.stringify({
      transaction_amount: Number(params.amount.toFixed(2)),
      description: params.description.slice(0, 200),
      payment_method_id: "pix",
      external_reference: params.externalReference,
      notification_url: webhookUrl,
      payer: {
        email: params.payerEmail || "cliente@zanimatattoo.com.br",
        first_name: firstName,
        last_name: lastName,
        ...(cleanCpf.length === 11
          ? { identification: { type: "CPF", number: cleanCpf } }
          : {}),
      },
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id) {
    throw new Error(
      data?.message || "Erro ao gerar cobrança Pix no Mercado Pago."
    );
  }

  const txData = data.point_of_interaction?.transaction_data || {};
  return {
    mpPaymentId: String(data.id),
    status: String(data.status || "pending"),
    qrCode: typeof txData.qr_code === "string" ? txData.qr_code : null,
    qrCodeBase64:
      typeof txData.qr_code_base64 === "string" ? txData.qr_code_base64 : null,
    ticketUrl: typeof txData.ticket_url === "string" ? txData.ticket_url : null,
  };
}

export async function createMercadoPagoCheckoutPreference(params: {
  accessToken: string;
  amount: number;
  title: string;
  externalReference: string;
  payerEmail: string;
  payerName: string;
  payerCpf?: string;
  backUrls?: {
    success: string;
    pending: string;
    failure: string;
  };
  excludePix?: boolean;
}) {
  const baseUrl = resolveAppBaseUrl();
  const { webhookUrl } = getMercadoPagoUrls();
  const cleanCpf = params.payerCpf ? params.payerCpf.replace(/\D/g, "") : "";
  const excludedTypes: Array<{ id: string }> = [{ id: "ticket" }];
  if (params.excludePix) {
    excludedTypes.push({ id: "bank_transfer" });
  }

  const res = await fetch(`${MP_API_BASE}/checkout/preferences`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      items: [
        {
          title: params.title.slice(0, 120),
          quantity: 1,
          currency_id: "BRL",
          unit_price: Number(params.amount.toFixed(2)),
        },
      ],
      payer: {
        email: params.payerEmail || "cliente@zanimatattoo.com.br",
        name: params.payerName,
        ...(cleanCpf.length === 11
          ? { identification: { type: "CPF", number: cleanCpf } }
          : {}),
      },
      external_reference: params.externalReference,
      notification_url: webhookUrl,
      back_urls: params.backUrls || {
        success: `${baseUrl}/minha-conta/financeiro?mp=approved`,
        pending: `${baseUrl}/minha-conta/financeiro?mp=pending`,
        failure: `${baseUrl}/minha-conta/financeiro?mp=failure`,
      },
      auto_return: "approved",
      payment_methods: {
        excluded_payment_types: excludedTypes,
      },
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.init_point) {
    throw new Error(
      data?.message || "Erro ao criar link de pagamento no Mercado Pago."
    );
  }

  return {
    preferenceId: String(data.id),
    initPoint: String(data.init_point),
  };
}

export async function fetchMercadoPagoPayment(
  mpPaymentId: string,
  accessToken: string
) {
  const res = await fetch(
    `${MP_API_BASE}/v1/payments/${encodeURIComponent(mpPaymentId)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    }
  );
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data) return null;
  return {
    id: String(data.id),
    status: String(data.status || ""),
    externalReference: data.external_reference
      ? String(data.external_reference)
      : null,
    amount: typeof data.transaction_amount === "number" ? data.transaction_amount : null,
  };
}

export async function confirmMercadoPagoLocalPayment(externalReference: string) {
  const mpConfigRow = await prisma.notificationChannelConfig
    .findUnique({ where: { provider: "MERCADO_PAGO" } })
    .catch(() => null);
  const mpSummary = readSummary(mpConfigRow?.configSummaryJson);

  const confirmed = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: {
        OR: [
          { id: externalReference },
          { externalReference },
        ],
        status: "PENDING",
      },
      include: {
        client: { select: { id: true, fullName: true, userId: true } },
        appointment: { select: { title: true } },
        paymentLink: {
          include: {
            service: { select: { name: true } },
          },
        },
        financialTransaction: true,
      },
    });

    if (!payment) return null;

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
      },
    });

    const payerLabel =
      payment.paymentLink?.payerName ||
      payment.client?.fullName ||
      "Cliente";

    if (payment.paymentLink) {
      await tx.paymentLink.update({
        where: { id: payment.paymentLink.id },
        data: {
          status: "PAID",
          paidAt: new Date(),
          chosenMethod: payment.method,
        },
      });
    }

    if (payment.financialTransaction) {
      await tx.financialTransaction.update({
        where: { id: payment.financialTransaction.id },
        data: { status: "RECEIVED", paidAt: new Date() },
      });
      if (payment.financialTransaction.accountId) {
        await tx.financialAccount.update({
          where: { id: payment.financialTransaction.accountId },
          data: {
            currentBalance: { increment: toNumber(payment.amount) },
          },
        });
      }
    } else {
      const ownerUser = await tx.user.findFirst({
        where: { role: "OWNER", active: true },
        select: { id: true },
      });
      const fallbackUser =
        ownerUser ||
        (await tx.user.findFirst({
          where: { role: { in: ["OWNER", "STAFF"] }, active: true },
          select: { id: true },
        }));

      if (fallbackUser) {
        const category = await tx.financialCategory.findFirst({
          where: {
            ownerUserId: fallbackUser.id,
            context: "STUDIO",
            kind: "INCOME",
          },
        });

        const preferredAccountId =
          payment.paymentLink?.accountId || mpSummary.defaultAccountId || null;

        const targetAccount = preferredAccountId
          ? await tx.financialAccount.findFirst({
              where: { id: preferredAccountId, context: "STUDIO", isActive: true },
              select: { id: true },
            })
          : await tx.financialAccount.findFirst({
              where: { context: "STUDIO", isActive: true },
              orderBy: { createdAt: "asc" },
              select: { id: true },
            });

        if (category) {
          const description = payment.paymentLink
            ? `${payment.paymentLink.title} — ${payerLabel}`
            : payment.appointment
              ? `${payment.appointment.title} — ${payerLabel}`
              : `Recebimento Mercado Pago — ${payerLabel}`;

          const noteParts: string[] = [];
          if (payment.paymentLink?.service?.name) {
            noteParts.push(`Serviço: ${payment.paymentLink.service.name}`);
          }
          if (payment.paymentLink?.payerCpf) {
            noteParts.push(`CPF: ${payment.paymentLink.payerCpf}`);
          }
          if (payment.paymentLink) {
            noteParts.push("Recebido via Link de Pagamento (Mercado Pago)");
          }

          await tx.financialTransaction.create({
            data: {
              ownerUserId: fallbackUser.id,
              context: "STUDIO",
              type: "INCOME",
              description,
              amount: payment.amount,
              competenceDate: new Date(),
              paidAt: new Date(),
              status: "RECEIVED",
              categoryId: category.id,
              accountId: targetAccount?.id || null,
              paymentMethod: payment.method,
              appointmentId: payment.appointmentId,
              projectId: payment.projectId,
              paymentId: payment.id,
              notes: noteParts.length > 0 ? noteParts.join(" • ") : payment.notes,
            },
          });

          if (targetAccount?.id) {
            await tx.financialAccount.update({
              where: { id: targetAccount.id },
              data: {
                currentBalance: { increment: toNumber(payment.amount) },
              },
            });
          }
        }
      }
    }

    if (payment.appointmentId && payment.kind === "DEPOSIT") {
      await tx.appointment.updateMany({
        where: { id: payment.appointmentId, status: "AWAITING_DEPOSIT" },
        data: { status: "CONFIRMED", confirmedAt: new Date() },
      });
    }

    return { payment: updatedPayment, client: payment.client, payerLabel };
  });

  if (!confirmed) return false;

  const amountBR = toNumber(confirmed.payment.amount).toFixed(2).replace(".", ",");
  if (confirmed.client?.userId) {
    await dispatchNotification({
      recipientUserId: confirmed.client.userId,
      eventType: "PAYMENT_CONFIRMED",
      title: "Pagamento confirmado via Mercado Pago",
      body: `Recebemos seu pagamento de R$ ${amountBR} automaticamente.`,
      linkUrl: "/minha-conta/financeiro",
      channels: ["IN_APP"],
    });
    await dispatchPushEvent({
      rule: "ADMIN_PAYMENT_REGISTERED",
      target: "CLIENT",
      userIds: [confirmed.client.userId],
      title: "Pagamento confirmado!",
      body: `Seu pagamento de R$ ${amountBR} foi confirmado.`,
      linkUrl: "/minha-conta/financeiro",
    });
  }

  const adminIds = (
    await prisma.user.findMany({
      where: { role: { in: ["OWNER", "STAFF"] }, active: true },
      select: { id: true },
    })
  ).map((u) => u.id);

  if (adminIds.length > 0) {
    await dispatchPushEvent({
      rule: "ADMIN_PAYMENT_REGISTERED",
      target: "ADMIN",
      userIds: adminIds,
      title: "Pagamento recebido (Mercado Pago)",
      body: `${confirmed.payerLabel} — R$ ${amountBR} confirmado automaticamente.`,
      linkUrl: "/admin/financeiro",
    });
  }

  return true;
}

export async function saveMercadoPagoOAuthCredentials(params: {
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  publicKey?: string;
  mpUserId?: string | number;
  profileName?: string;
  profileEmail?: string | null;
}) {
  const expiresAt = params.expiresIn
    ? new Date(Date.now() + params.expiresIn * 1000).toISOString()
    : new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();

  const existing = await prisma.notificationChannelConfig
    .findUnique({ where: { provider: "MERCADO_PAGO" } })
    .catch(() => null);

  const existingSummary = readSummary(existing?.configSummaryJson);

  const summary: StoredMercadoPagoSummary = {
    ...existingSummary,
    mode: "OAUTH",
    accessTokenEnc: encryptSecret(params.accessToken),
    refreshTokenEnc: params.refreshToken
      ? encryptSecret(params.refreshToken)
      : existingSummary.refreshTokenEnc,
    tokenExpiresAt: expiresAt,
    publicKey: params.publicKey || existingSummary.publicKey,
    mpUserId: params.mpUserId ? String(params.mpUserId) : existingSummary.mpUserId,
    accountName:
      params.profileName || existingSummary.accountName || "Conta Mercado Pago",
    accountEmail:
      (params.profileEmail ?? existingSummary.accountEmail) || undefined,
    connectedAt: existingSummary.connectedAt || new Date().toISOString(),
    acceptPix: existingSummary.acceptPix ?? true,
    acceptCard: existingSummary.acceptCard ?? true,
  };

  await prisma.notificationChannelConfig.upsert({
    where: { provider: "MERCADO_PAGO" },
    create: {
      provider: "MERCADO_PAGO",
      isEnabled: true,
      isConfigured: true,
      configSummaryJson: summary as Prisma.InputJsonValue,
    },
    update: {
      isEnabled: true,
      isConfigured: true,
      configSummaryJson: summary as Prisma.InputJsonValue,
    },
  });
}

export async function disconnectMercadoPago() {
  const existing = await prisma.notificationChannelConfig
    .findUnique({ where: { provider: "MERCADO_PAGO" } })
    .catch(() => null);

  if (!existing) return;

  const existingSummary = readSummary(existing.configSummaryJson);
  const cleanedSummary: StoredMercadoPagoSummary = {
    appClientId: existingSummary.appClientId,
    appClientSecretEnc: existingSummary.appClientSecretEnc,
    appWebhookSecretEnc: existingSummary.appWebhookSecretEnc,
    defaultAccountId: existingSummary.defaultAccountId,
    acceptPix: existingSummary.acceptPix,
    acceptCard: existingSummary.acceptCard,
  };

  await prisma.notificationChannelConfig.update({
    where: { provider: "MERCADO_PAGO" },
    data: {
      isEnabled: false,
      isConfigured: false,
      configSummaryJson: cleanedSummary as Prisma.InputJsonValue,
    },
  });
}

export async function updateMercadoPagoPreferences(params: {
  isEnabled?: boolean;
  defaultAccountId?: string | null;
  acceptPix?: boolean;
  acceptCard?: boolean;
}) {
  const existing = await prisma.notificationChannelConfig
    .findUnique({ where: { provider: "MERCADO_PAGO" } })
    .catch(() => null);

  const summary = readSummary(existing?.configSummaryJson);
  const nextSummary: StoredMercadoPagoSummary = {
    ...summary,
    ...(params.defaultAccountId !== undefined
      ? { defaultAccountId: params.defaultAccountId }
      : {}),
    ...(params.acceptPix !== undefined ? { acceptPix: params.acceptPix } : {}),
    ...(params.acceptCard !== undefined
      ? { acceptCard: params.acceptCard }
      : {}),
  };

  await prisma.notificationChannelConfig.upsert({
    where: { provider: "MERCADO_PAGO" },
    create: {
      provider: "MERCADO_PAGO",
      isEnabled: params.isEnabled ?? true,
      isConfigured: Boolean(
        summary.accessTokenEnc || process.env.MERCADOPAGO_ACCESS_TOKEN
      ),
      configSummaryJson: nextSummary as Prisma.InputJsonValue,
    },
    update: {
      ...(params.isEnabled !== undefined
        ? { isEnabled: params.isEnabled }
        : {}),
      configSummaryJson: nextSummary as Prisma.InputJsonValue,
    },
  });
}

export async function saveMercadoPagoAppConfig(params: {
  clientId: string;
  clientSecret: string;
  webhookSecret?: string;
}) {
  const existing = await prisma.notificationChannelConfig
    .findUnique({ where: { provider: "MERCADO_PAGO" } })
    .catch(() => null);

  const existingSummary = readSummary(existing?.configSummaryJson);

  const summary: StoredMercadoPagoSummary = {
    ...existingSummary,
    appClientId: params.clientId.trim(),
    appClientSecretEnc: encryptSecret(params.clientSecret.trim()),
    appWebhookSecretEnc: params.webhookSecret
      ? encryptSecret(params.webhookSecret.trim())
      : existingSummary.appWebhookSecretEnc,
  };

  await prisma.notificationChannelConfig.upsert({
    where: { provider: "MERCADO_PAGO" },
    create: {
      provider: "MERCADO_PAGO",
      isEnabled: true,
      isConfigured: true,
      configSummaryJson: summary as Prisma.InputJsonValue,
    },
    update: {
      configSummaryJson: summary as Prisma.InputJsonValue,
    },
  });
}


