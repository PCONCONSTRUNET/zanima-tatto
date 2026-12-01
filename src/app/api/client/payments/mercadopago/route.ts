import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuthApi, UnauthorizedError } from "@/lib/security/rbac";
import { toNumber } from "@/lib/format";
import {
  confirmMercadoPagoLocalPayment,
  createMercadoPagoCheckoutPreference,
  createMercadoPagoPixPayment,
  getActiveMercadoPagoRuntime,
} from "@/lib/mercadopago";

export const dynamic = "force-dynamic";

const createPaymentSchema = z.object({
  paymentId: z.string().optional(),
  appointmentId: z.string().optional(),
  method: z.enum(["PIX", "CARD"]),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuthApi();
    const body = await request.json().catch(() => null);
    const parsed = createPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados inválidos." },
        { status: 400 }
      );
    }

    const { paymentId, appointmentId, method } = parsed.data;

    let targetPayment: {
      id: string;
      amount: number;
      kind: string;
      client: { id: string; fullName: string; email: string | null };
      appointmentId: string | null;
      title: string;
    } | null = null;

    if (paymentId) {
      const p = await prisma.payment.findFirst({
        where: {
          id: paymentId,
          ...(user.role === "CLIENT" ? { clientId: user.clientId || "" } : {}),
          status: "PENDING",
        },
        include: {
          client: { select: { id: true, fullName: true, email: true } },
          project: { select: { name: true } },
          appointment: { select: { title: true } },
        },
      });

      if (!p) {
        return NextResponse.json(
          { error: "Cobrança não encontrada ou já confirmada." },
          { status: 404 }
        );
      }

      targetPayment = {
        id: p.id,
        amount: toNumber(p.amount),
        kind: p.kind,
        client: p.client || { id: "", fullName: user.name, email: user.email },
        appointmentId: p.appointmentId,
        title:
          p.project?.name ||
          p.appointment?.title ||
          (p.kind === "DEPOSIT" ? "Sinal do Agendamento" : "Pagamento do Estúdio"),
      };
    } else if (appointmentId) {
      const appt = await prisma.appointment.findFirst({
        where: {
          id: appointmentId,
          ...(user.role === "CLIENT" ? { clientId: user.clientId || "" } : {}),
        },
        include: {
          client: { select: { id: true, fullName: true, email: true } },
          payments: {
            where: { status: "PENDING" },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      });

      if (!appt) {
        return NextResponse.json(
          { error: "Agendamento não encontrado." },
          { status: 404 }
        );
      }

      const existingPending = appt.payments[0];
      if (existingPending) {
        targetPayment = {
          id: existingPending.id,
          amount: toNumber(existingPending.amount),
          kind: existingPending.kind,
          client: appt.client,
          appointmentId: appt.id,
          title: `Sinal - ${appt.title}`,
        };
      } else {
        const depositAmount = appt.depositRequired
          ? toNumber(appt.depositRequired)
          : 0;

        if (depositAmount <= 0) {
          return NextResponse.json(
            { error: "Este agendamento não possui valor de sinal pendente." },
            { status: 400 }
          );
        }

        const created = await prisma.payment.create({
          data: {
            clientId: appt.clientId,
            appointmentId: appt.id,
            kind: "DEPOSIT",
            method: "PIX",
            amount: depositAmount,
            status: "PENDING",
            idempotencyKey: `dep_${appt.id}_${Date.now()}`,
            notes: `Sinal automático Mercado Pago - ${appt.title}`,
          },
        });

        targetPayment = {
          id: created.id,
          amount: depositAmount,
          kind: created.kind,
          client: appt.client,
          appointmentId: appt.id,
          title: `Sinal - ${appt.title}`,
        };
      }
    }

    if (!targetPayment) {
      return NextResponse.json(
        { error: "Identificador de pagamento ou agendamento obrigatório." },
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

    if (method === "PIX") {
      if (!runtime.acceptPix) {
        return NextResponse.json(
          { error: "Pagamento via Pix está desativado pelo estúdio." },
          { status: 400 }
        );
      }

      const pixResult = await createMercadoPagoPixPayment({
        accessToken: runtime.accessToken,
        amount: targetPayment.amount,
        description: `${targetPayment.title} - Zanima Tattoo`,
        externalReference: targetPayment.id,
        payerEmail: targetPayment.client.email || user.email,
        payerName: targetPayment.client.fullName || user.name,
        idempotencyKey: `pix_${targetPayment.id}_${Date.now()}`,
      });

      return NextResponse.json({
        success: true,
        method: "PIX",
        paymentId: targetPayment.id,
        amount: targetPayment.amount,
        qrCode: pixResult.qrCode,
        qrCodeBase64: pixResult.qrCodeBase64,
        ticketUrl: pixResult.ticketUrl,
      });
    }

    if (method === "CARD") {
      if (!runtime.acceptCard) {
        return NextResponse.json(
          { error: "Pagamento via Cartão está desativado pelo estúdio." },
          { status: 400 }
        );
      }

      const pref = await createMercadoPagoCheckoutPreference({
        accessToken: runtime.accessToken,
        amount: targetPayment.amount,
        title: `${targetPayment.title} - Zanima Tattoo`,
        externalReference: targetPayment.id,
        payerEmail: targetPayment.client.email || user.email,
        payerName: targetPayment.client.fullName || user.name,
      });

      return NextResponse.json({
        success: true,
        method: "CARD",
        paymentId: targetPayment.id,
        amount: targetPayment.amount,
        initPoint: pref.initPoint,
      });
    }

    return NextResponse.json({ error: "Método não suportado." }, { status: 400 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    const message =
      err instanceof Error ? err.message : "Erro ao gerar pagamento no Mercado Pago.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireAuthApi();
    const url = new URL(request.url);
    const paymentId = url.searchParams.get("paymentId");
    if (!paymentId) {
      return NextResponse.json({ error: "paymentId obrigatório." }, { status: 400 });
    }

    const p = await prisma.payment.findFirst({
      where: {
        id: paymentId,
        ...(user.role === "CLIENT" ? { clientId: user.clientId || "" } : {}),
      },
      select: {
        id: true,
        status: true,
        amount: true,
        confirmedAt: true,
      },
    });

    if (!p) {
      return NextResponse.json({ error: "Cobrança não encontrada." }, { status: 404 });
    }

    return NextResponse.json({
      status: p.status,
      confirmed: p.status === "CONFIRMED",
      confirmedAt: p.confirmedAt ? p.confirmedAt.toISOString() : null,
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Erro ao consultar status." }, { status: 500 });
  }
}
