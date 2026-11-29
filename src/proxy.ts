import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "zanima_session";
const SESSION_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const cookieVal = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const hasSessionCookie = Boolean(cookieVal);

  if (pathname.toLowerCase() === "/mimdamin" && pathname !== "/MIMDAMIN") {
    return NextResponse.redirect(new URL("/MIMDAMIN", request.url));
  }

  if (pathname.startsWith("/admin") && !hasSessionCookie) {
    const loginUrl = new URL("/MIMDAMIN", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname.startsWith("/minha-conta") && !hasSessionCookie) {
    const loginUrl = new URL("/entrar", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const response = NextResponse.next();

  // Renovação deslizante do cookie persistente ao navegar (PWA / Mobile)
  if (cookieVal) {
    response.cookies.set(SESSION_COOKIE_NAME, cookieVal, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
  }

  return response;
}

export const config = {
  matcher: [
    "/",
    "/entrar",
    "/cadastro",
    "/MIMDAMIN",
    "/admin/:path*",
    "/minha-conta/:path*",
    "/mimdamin",
    "/Mimdamin",
  ],
};
