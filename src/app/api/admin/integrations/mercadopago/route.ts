import { NextResponse } from "next/server";
import { z } from "zod";
import {
  disconnectMercadoPago,
  getMercadoPagoGatewayView,
  updateMercadoPagoPreferences,
} from "@/lib/mercadopago";
import {
  ForbiddenError,
  requireAdminApi,
  UnauthorizedError,
} from "@/lib/security/rbac";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  isEnabled: z.boolean().optional(),
  defaultAccountId: z.string().nullable().optional(),
  acceptPix: z.boolean().optional(),
  acceptCard: z.boolean().optional(),
});

export async function GET() {
  try {
    await requireAdminApi("settings");
    const view = await getMercadoPagoGatewayView();
    return NextResponse.json({ gateway: view });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Erro ao consultar status do Mercado Pago." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    await requireAdminApi("settings");
    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados inválidos." },
        { status: 400 }
      );
    }

    await updateMercadoPagoPreferences(parsed.data);
    const updated = await getMercadoPagoGatewayView();
    return NextResponse.json({ success: true, gateway: updated });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Erro ao atualizar preferências do Mercado Pago." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    await requireAdminApi("settings");
    await disconnectMercadoPago();
    const view = await getMercadoPagoGatewayView();
    return NextResponse.json({ success: true, gateway: view });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Erro ao desconectar conta do Mercado Pago." },
      { status: 500 }
    );
  }
}
