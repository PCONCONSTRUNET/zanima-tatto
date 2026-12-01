import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  ForbiddenError,
  requireAdminApi,
  UnauthorizedError,
} from "@/lib/security/rbac";
import { recordAuditLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  status: z.enum(["ACTIVE", "CANCELLED"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAdminApi("studioFinance");
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Status inválido." },
        { status: 400 }
      );
    }

    const existing = await prisma.paymentLink.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Link de pagamento não encontrado." },
        { status: 404 }
      );
    }
    if (existing.status === "PAID") {
      return NextResponse.json(
        { error: "Links já pagos não podem ser alterados." },
        { status: 400 }
      );
    }

    const updated = await prisma.paymentLink.update({
      where: { id },
      data: { status: parsed.data.status },
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: "UPDATE_PAYMENT_LINK_STATUS",
      entityType: "PaymentLink",
      entityId: id,
      after: { status: updated.status },
    });

    return NextResponse.json({ status: updated.status });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Erro ao atualizar link de pagamento." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAdminApi("studioFinance");
    const { id } = await context.params;

    const existing = await prisma.paymentLink.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Link de pagamento não encontrado." },
        { status: 404 }
      );
    }
    if (existing.status === "PAID") {
      return NextResponse.json(
        { error: "Links já pagos não podem ser excluídos para manter o histórico financeiro." },
        { status: 400 }
      );
    }

    await prisma.paymentLink.delete({ where: { id } });

    await recordAuditLog({
      actorUserId: user.id,
      action: "DELETE_PAYMENT_LINK",
      entityType: "PaymentLink",
      entityId: id,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Erro ao excluir link de pagamento." },
      { status: 500 }
    );
  }
}
