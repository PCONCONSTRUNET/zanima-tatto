import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { formatCpfBR, isValidCpfBR, toNumber } from "@/lib/format";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIpAndAgent } from "@/lib/security/session";
import {
  createMercadoPagoCheckoutPreference,
  createMercadoPagoPixPayment,
  getActiveMercadoPagoRuntime,
  resolveAppBaseUrl,
} from "@/lib/mercadopago";

export const dynamic = "force-dynamic";

const payLinkSchema = z.object({
  payerName: z
    .string()
    .trim()
    .min(3, "Informe seu nome completo.")
    .max(120),
  payerCpf: z.string().trim().min(11, "Informe um CPF válido."),
  method: z.enum(["PIX", "CARD"]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { ipAddress } = await getClientIpAndAgent();
    const limit = checkRateLimit(`paylink:${ipAddress}`, 30, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Muitas tentativas. Aguarde um instante." },
        { status: 429 }
      );
    }

    const { slug } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = payLinkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados inválidos." },
        { status: 400 }
      );
    }

    const { payerName, payerCpf, method } = parsed.data;
    if (!isValidCpfBR(payerCpf)) {
      return NextResponse.json(
        { error: "CPF inválido. Confira os números digitados." },
        { status: 400 }
      );
    }

    const formattedCpf = formatCpfBR(payerCpf);
    const cleanCpf = payerCpf.replace(/\D/g, "");

    const link = await prisma.paymentLink.findUnique({
      where: { slug },
      include: {
        client: { select: { id: true, fullName: true, email: true } },
        service: { select: { name: true } },
        payment: true,
      },
    });

    if (!link) {
      return NextResponse.json(
        { error: "Link de pagamento não encontrado." },
        { status: 404 }
      );
    }

    if (link.status === "PAID") {
      return NextResponse.json(
        { error: "Este link já foi pago." },
        { status: 400 }
      );
    }

    if (link.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "Este link de pagamento não está mais ativo." },
        { status: 400 }
      );
    }

    if (method === "PIX" && !link.allowPix) {
      return NextResponse.json(
        { error: "Pagamento via Pix não está habilitado neste link." },
        { status: 400 }
      );
    }

    if (method === "CARD" && !link.allowCard) {
      return NextResponse.json(
        { error: "Pagamento via Cartão não está habilitado neste link." },
        { status: 400 }
      );
    }

    const runtime = await getActiveMercadoPagoRuntime();
    if (!runtime) {
      return NextResponse.json(
        { error: "O gateway Mercado Pago não está ativo no momento." },
        { status: 503 }
      );
    }

    if (method === "PIX" && !runtime.acceptPix) {
      return NextResponse.json(
        { error: "Pagamento via Pix está desativado nas configurações do estúdio." },
        { status: 400 }
      );
    }

    if (method === "CARD" && !runtime.acceptCard) {
      return NextResponse.json(
        { error: "Pagamento via Cartão está desativado nas configurações do estúdio." },
        { status: 400 }
      );
    }

    const targetMethod = method === "PIX" ? "PIX" : "CREDIT_CARD";
    const amount = toNumber(link.amount);

    // Cria ou reutiliza Payment PENDING vinculado ao PaymentLink
    let paymentId = link.paymentId;
    if (paymentId && link.payment?.status === "PENDING") {
      await prisma.payment.update({
        where: { id: paymentId },
        data: {
          method: targetMethod,
          notes: `${link.title} — ${payerName} (CPF ${formattedCpf})`,
        },
      });
    } else {
      const createdPayment = await prisma.payment.create({
        data: {
          clientId: link.clientId || null,
          kind: "FULL",
          method: targetMethod,
          gatewayProvider: "MERCADO_PAGO",
          idempotencyKey: `link_${link.id}_${crypto.randomUUID()}`,
          amount: link.amount,
          status: "PENDING",
          notes: `${link.title} — ${payerName} (CPF ${formattedCpf})`,
        },
      });
      paymentId = createdPayment.id;
    }

    await prisma.paymentLink.update({
      where: { id: link.id },
      data: {
        payerName,
        payerCpf: formattedCpf,
        chosenMethod: targetMethod,
        paymentId,
      },
    });

    const payerEmail = link.client?.email || "cliente@zanimatattoo.com.br";
    const itemTitle = link.service?.name
      ? `${link.title} (${link.service.name}) - Zanima Tattoo`
      : `${link.title} - Zanima Tattoo`;

    if (method === "PIX") {
      const pixResult = await createMercadoPagoPixPayment({
        accessToken: runtime.accessToken,
        amount,
        description: itemTitle,
        externalReference: paymentId,
        payerEmail,
        payerName,
        payerCpf: cleanCpf,
        idempotencyKey: `mp_pix_${paymentId}_${Date.now()}`,
      });

      await prisma.payment.update({
        where: { id: paymentId },
        data: { externalReference: pixResult.mpPaymentId },
      });

      return NextResponse.json({
        success: true,
        method: "PIX",
        paymentId,
        amount,
        qrCode: pixResult.qrCode,
        qrCodeBase64: pixResult.qrCodeBase64,
        ticketUrl: pixResult.ticketUrl,
      });
    }

    const baseUrl = resolveAppBaseUrl();
    const pref = await createMercadoPagoCheckoutPreference({
      accessToken: runtime.accessToken,
      amount,
      title: itemTitle,
      externalReference: paymentId,
      payerEmail,
      payerName,
      payerCpf: cleanCpf,
      excludePix: true,
      backUrls: {
        success: `${baseUrl}/pagar/${slug}?mp=approved`,
        pending: `${baseUrl}/pagar/${slug}?mp=pending`,
        failure: `${baseUrl}/pagar/${slug}?mp=failure`,
      },
    });

    return NextResponse.json({
      success: true,
      method: "CARD",
      paymentId,
      amount,
      initPoint: pref.initPoint,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erro ao processar pagamento.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
