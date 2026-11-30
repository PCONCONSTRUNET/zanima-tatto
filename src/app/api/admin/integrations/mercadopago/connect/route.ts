import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/security/session";
import {
  buildMercadoPagoAuthorizeUrl,
  isMercadoPagoOAuthAppReady,
  signMercadoPagoOAuthState,
} from "@/lib/mercadopago";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const user = await getCurrentUser();

  if (!user || (user.role !== "OWNER" && user.role !== "STAFF")) {
    return NextResponse.redirect(
      new URL("/login?redirect=/admin/configuracoes", url.origin)
    );
  }

  if (user.role === "STAFF" && !user.permissions.settings) {
    return NextResponse.redirect(
      new URL(
        "/admin/configuracoes?error=" +
          encodeURIComponent("Você não tem permissão para alterar integrações."),
        url.origin
      )
    );
  }

  const isReady = await isMercadoPagoOAuthAppReady();
  if (!isReady) {
    return NextResponse.redirect(
      new URL(
        "/admin/configuracoes?error=" +
          encodeURIComponent(
            "Aplicação do Mercado Pago não configurada no servidor (MERCADOPAGO_CLIENT_ID e SECRET ausentes)."
          ),
        url.origin
      )
    );
  }

  const state = signMercadoPagoOAuthState(user.id);
  const redirectUrl = await buildMercadoPagoAuthorizeUrl(state);

  return NextResponse.redirect(redirectUrl);
}
