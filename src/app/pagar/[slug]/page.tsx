import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import {
  confirmMercadoPagoLocalPayment,
  fetchMercadoPagoPayment,
  getActiveMercadoPagoRuntime,
} from "@/lib/mercadopago";
import { PaymentLinkClient } from "@/components/public/payment-link-client";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const link = await prisma.paymentLink.findUnique({
    where: { slug },
    select: { title: true },
  });
  return {
    title: link ? `${link.title} | Zanima Tattoo` : "Pagamento | Zanima Tattoo",
  };
}

export default async function PublicPaymentLinkPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    mp?: string;
    payment_id?: string;
    collection_id?: string;
  }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;

  let link = await prisma.paymentLink.findUnique({
    where: { slug },
    include: {
      service: { select: { name: true } },
      client: { select: { fullName: true } },
      payment: {
        select: { id: true, status: true, externalReference: true },
      },
    },
  });

  if (!link) notFound();

  const runtime = await getActiveMercadoPagoRuntime().catch(() => null);

  // Se retornou do Checkout Pro com payment_id/collection_id, confirma imediatamente se aprovado
  const mpIdParam = sp.payment_id || sp.collection_id;
  if (
    link.status === "ACTIVE" &&
    link.payment &&
    link.payment.status === "PENDING" &&
    runtime?.accessToken
  ) {
    const mpIdToCheck =
      mpIdParam && /^\d+$/.test(mpIdParam)
        ? mpIdParam
        : link.payment.externalReference &&
            /^\d+$/.test(link.payment.externalReference)
          ? link.payment.externalReference
          : null;

    if (mpIdToCheck) {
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

  return (
    <PaymentLinkClient
      initialLink={{
        slug: link.slug,
        title: link.title,
        description: link.description,
        amount: toNumber(link.amount),
        allowPix: link.allowPix && Boolean(runtime?.acceptPix ?? true),
        allowCard: link.allowCard && Boolean(runtime?.acceptCard ?? true),
        status: link.status,
        serviceName: link.service?.name || null,
        prefilledName: link.payerName || link.client?.fullName || "",
        payerName: link.payerName,
        chosenMethod: link.chosenMethod,
        paidAt: link.paidAt ? link.paidAt.toISOString() : null,
        gatewayReady: Boolean(runtime),
      }}
      mpReturnStatus={sp.mp || null}
    />
  );
}
