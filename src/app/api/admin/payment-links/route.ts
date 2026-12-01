import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  ForbiddenError,
  requireAdminApi,
  UnauthorizedError,
} from "@/lib/security/rbac";
import { toNumber } from "@/lib/format";
import { resolveAppBaseUrl } from "@/lib/mercadopago";
import { recordAuditLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";

const createPaymentLinkSchema = z
  .object({
    title: z.string().trim().min(2, "Informe um título para a cobrança.").max(120),
    description: z.string().trim().max(500).optional().nullable(),
    amount: z.number().positive("O valor deve ser maior que zero."),
    allowPix: z.boolean().default(true),
    allowCard: z.boolean().default(true),
    serviceId: z.string().trim().optional().nullable(),
    clientId: z.string().trim().optional().nullable(),
    accountId: z.string().trim().optional().nullable(),
  })
  .refine((d) => d.allowPix || d.allowCard, {
    message: "Ative pelo menos uma forma de pagamento (Pix ou Cartão).",
  });

function serializeLink(
  l: {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    amount: unknown;
    allowPix: boolean;
    allowCard: boolean;
    serviceId: string | null;
    clientId: string | null;
    accountId: string | null;
    status: string;
    payerName: string | null;
    payerCpf: string | null;
    chosenMethod: string | null;
    paidAt: Date | null;
    createdAt: Date;
    service?: { id: string; name: string } | null;
    client?: { id: string; fullName: string; whatsapp: string } | null;
    account?: { id: string; name: string } | null;
  },
  baseUrl: string
) {
  return {
    id: l.id,
    slug: l.slug,
    url: `${baseUrl}/pagar/${l.slug}`,
    title: l.title,
    description: l.description,
    amount: toNumber(l.amount as number),
    allowPix: l.allowPix,
    allowCard: l.allowCard,
    serviceId: l.serviceId,
    serviceName: l.service?.name || null,
    clientId: l.clientId,
    clientName: l.client?.fullName || null,
    clientWhatsapp: l.client?.whatsapp || null,
    accountId: l.accountId,
    accountName: l.account?.name || null,
    status: l.status,
    payerName: l.payerName,
    payerCpf: l.payerCpf,
    chosenMethod: l.chosenMethod,
    paidAt: l.paidAt ? l.paidAt.toISOString() : null,
    createdAt: l.createdAt.toISOString(),
  };
}

export async function GET() {
  try {
    await requireAdminApi("studioFinance");
    const baseUrl = resolveAppBaseUrl();
    const links = await prisma.paymentLink.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        service: { select: { id: true, name: true } },
        client: { select: { id: true, fullName: true, whatsapp: true } },
        account: { select: { id: true, name: true } },
      },
    });
    return NextResponse.json({
      paymentLinks: links.map((l) => serializeLink(l, baseUrl)),
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Erro ao listar links de pagamento." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAdminApi("studioFinance");
    const body = await request.json().catch(() => null);
    const parsed = createPaymentLinkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados inválidos." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const slug = crypto.randomBytes(5).toString("hex");
    const baseUrl = resolveAppBaseUrl();

    const created = await prisma.paymentLink.create({
      data: {
        slug,
        title: d.title,
        description: d.description || null,
        amount: d.amount,
        allowPix: d.allowPix,
        allowCard: d.allowCard,
        serviceId: d.serviceId || null,
        clientId: d.clientId || null,
        accountId: d.accountId || null,
        createdByUserId: user.id,
        status: "ACTIVE",
      },
      include: {
        service: { select: { id: true, name: true } },
        client: { select: { id: true, fullName: true, whatsapp: true } },
        account: { select: { id: true, name: true } },
      },
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: "CREATE_PAYMENT_LINK",
      entityType: "PaymentLink",
      entityId: created.id,
      after: {
        slug: created.slug,
        title: created.title,
        amount: d.amount,
        allowPix: d.allowPix,
        allowCard: d.allowCard,
        serviceId: d.serviceId || null,
        clientId: d.clientId || null,
      },
    });

    return NextResponse.json(
      { paymentLink: serializeLink(created, baseUrl) },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Erro ao gerar link de pagamento." },
      { status: 500 }
    );
  }
}
