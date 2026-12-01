import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import {
  confirmMercadoPagoLocalPayment,
  fetchMercadoPagoPayment,
  getActiveMercadoPagoRuntime,
} from "@/lib/mercadopago";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const url = new URL(request.url);
    const mpPaymentIdParam =
      url.searchParams.get("payment_id") ||
      url.searchParams.get("collection_id");

    let link = await prisma.paymentLink.findUnique({
      where: { slug },
      include: {
        service: { select: { name: true } },
        client: { select: { fullName: true } },
        payment: {
          select: {
            id: true,
            status: true,
            externalReference: true,
          },
        },
      },
    });

    if (!link) {
      return NextResponse.json(
        { error: "Link de pagamento não encontrado." },
        { status: 404 }
      );
    }

    // Se ainda está ACTIVE, verifica no Mercado Pago caso tenha payment_id no retorno ou externalReference salvo
    if (link.status === "ACTIVE" && link.payment && link.payment.status === "PENDING") {
      const mpIdToCheck = mpPaymentIdParam || link.payment.externalReference;
      if (mpIdToCheck && /^\d+$/.test(mpIdToCheck)) {
        const runtime = await getActiveMercadoPagoRuntime().catch(() => null);
        if (runtime?.accessToken) {
          const mpPay = await fetchMercadoPagoPayment(
            mpIdToCheck,
            runtime.accessToken
          ).catch(() => null);
          if (mpPay && mpPay.status === "approved") {
            await confirmMercadoPagoLocalPayment(
              mpPay.externalReference || link.payment.id
            );
            link = (await prisma.paymentLink.findUnique({
              where: { slug },
              include: {
                service: { select: { name: true } },
                client: { select: { fullName: true } },
                payment: {
                  select: { id: true, status: true, externalReference: true },
                },
              },
            }))!;
          }
        }
      }
    }

    return NextResponse.json({
      slug: link.slug,
      title: link.title,
      description: link.description,
      amount: toNumber(link.amount),
      allowPix: link.allowPix,
      allowCard: link.allowCard,
      status: link.status,
      serviceName: link.service?.name || null,
      prefilledName: link.payerName || link.client?.fullName || "",
      payerName: link.payerName,
      chosenMethod: link.chosenMethod,
      paidAt: link.paidAt ? link.paidAt.toISOString() : null,
    });
  } catch {
    return NextResponse.json(
      { error: "Erro ao consultar link de pagamento." },
      { status: 500 }
    );
  }
}
