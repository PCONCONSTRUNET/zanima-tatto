import { NextResponse } from "next/server";
import {
  exchangeMercadoPagoCode,
  fetchMercadoPagoProfile,
  saveMercadoPagoOAuthCredentials,
  verifyMercadoPagoOAuthState,
} from "@/lib/mercadopago";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");
  const errorDescription =
    url.searchParams.get("error_description") || "Autorização cancelada no Mercado Pago.";

  if (error) {
    return NextResponse.redirect(
      new URL(
        `/admin/configuracoes?error=${encodeURIComponent(errorDescription)}`,
        url.origin
      )
    );
  }

  if (!code || !state) {
    return NextResponse.redirect(
      new URL(
        `/admin/configuracoes?error=${encodeURIComponent(
          "Parâmetros de autenticação ausentes do Mercado Pago."
        )}`,
        url.origin
      )
    );
  }

  const verified = verifyMercadoPagoOAuthState(state);
  if (!verified) {
    return NextResponse.redirect(
      new URL(
        `/admin/configuracoes?error=${encodeURIComponent(
          "Sessão de autorização expirou ou é inválida. Tente novamente."
        )}`,
        url.origin
      )
    );
  }

  try {
    const tokenData = await exchangeMercadoPagoCode(code);
    const profile = await fetchMercadoPagoProfile(tokenData.access_token);

    await saveMercadoPagoOAuthCredentials({
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresIn: tokenData.expires_in,
      publicKey: tokenData.public_key,
      mpUserId: tokenData.user_id,
      profileName: profile?.name,
      profileEmail: profile?.email,
    });

    return NextResponse.redirect(
      new URL(
        "/admin/configuracoes?mp=connected&account=" +
          encodeURIComponent(profile?.name || "Mercado Pago"),
        url.origin
      )
    );
  } catch (err: unknown) {
    const msg =
      err instanceof Error
        ? err.message
        : "Erro inesperado ao conectar conta do Mercado Pago.";
    return NextResponse.redirect(
      new URL(`/admin/configuracoes?error=${encodeURIComponent(msg)}`, url.origin)
    );
  }
}
