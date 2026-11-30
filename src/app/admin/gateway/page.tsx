import { requireAdminPage, canAccessPersonalFinance } from "@/lib/security/rbac";
import { getMercadoPagoGatewayView } from "@/lib/mercadopago";
import { prisma } from "@/lib/prisma";
import { GatewayClient } from "@/components/admin/gateway-client";

export const dynamic = "force-dynamic";

export default async function AdminGatewayPage() {
  const user = await requireAdminPage();
  const isOwner = canAccessPersonalFinance(user);

  const [gatewayView, studioAccounts, recentTransactions] = await Promise.all([
    getMercadoPagoGatewayView(),
    prisma.financialAccount.findMany({
      where: { context: "STUDIO", isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.payment.findMany({
      where: {
        method: { in: ["PIX", "CREDIT_CARD"] },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: {
        client: { select: { fullName: true } },
        appointment: { select: { title: true } },
      },
    }),
  ]);

  return (
    <GatewayClient
      isOwner={isOwner}
      initialGateway={gatewayView}
      studioAccounts={studioAccounts}
      recentPayments={recentTransactions.map((p) => ({
        id: p.id,
        amount: Number(p.amount),
        status: p.status,
        kind: p.kind,
        method: p.method,
        clientName: p.client?.fullName || "Cliente",
        title: p.appointment?.title || "Pagamento",
        createdAt: p.createdAt.toISOString(),
      }))}
    />
  );
}
