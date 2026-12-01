"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  formatBRL,
  formatCpfBR,
  formatDateTimeBR,
  isValidCpfBR,
} from "@/lib/format";
import { MercadoPagoIcon } from "@/components/ui/mercado-pago-icon";

interface PublicPaymentLinkData {
  slug: string;
  title: string;
  description: string | null;
  amount: number;
  allowPix: boolean;
  allowCard: boolean;
  status: "ACTIVE" | "PAID" | "CANCELLED";
  serviceName: string | null;
  prefilledName: string;
  payerName: string | null;
  chosenMethod: string | null;
  paidAt: string | null;
  gatewayReady: boolean;
}

export function PaymentLinkClient({
  initialLink,
  mpReturnStatus,
}: {
  initialLink: PublicPaymentLinkData;
  mpReturnStatus: string | null;
}) {
  const [link, setLink] = useState(initialLink);
  const [payerName, setPayerName] = useState(initialLink.prefilledName || "");
  const [payerCpf, setPayerCpf] = useState("");
  const [method, setMethod] = useState<"PIX" | "CARD">(
    initialLink.allowPix ? "PIX" : "CARD"
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    mpReturnStatus === "failure"
      ? "O pagamento no cartão não foi concluído. Você pode tentar novamente."
      : null
  );

  const [pixData, setPixData] = useState<{
    qrCode: string | null;
    qrCodeBase64: string | null;
    ticketUrl: string | null;
  } | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);

  // Polling automático quando Pix foi gerado ou retornou pendente do Checkout Pro
  useEffect(() => {
    if (link.status !== "ACTIVE") return;
    if (!pixData && mpReturnStatus !== "pending" && mpReturnStatus !== "approved") {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/public/payment-links/${link.slug}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "PAID") {
          setLink((prev) => ({
            ...prev,
            status: "PAID",
            payerName: data.payerName,
            chosenMethod: data.chosenMethod,
            paidAt: data.paidAt,
          }));
          setPixData(null);
        }
      } catch {
        // silent
      }
    }, 4000);

    return () => clearInterval(interval);
  }, [link.slug, link.status, pixData, mpReturnStatus]);

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (payerName.trim().length < 3) {
      setError("Informe seu nome completo.");
      return;
    }
    if (!isValidCpfBR(payerCpf)) {
      setError("CPF inválido. Confira os 11 dígitos.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`/api/public/payment-links/${link.slug}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payerName: payerName.trim(),
          payerCpf,
          method,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Não foi possível gerar o pagamento.");
        return;
      }

      if (data.method === "PIX") {
        setPixData({
          qrCode: data.qrCode || null,
          qrCodeBase64: data.qrCodeBase64 || null,
          ticketUrl: data.ticketUrl || null,
        });
      } else if (data.method === "CARD" && data.initPoint) {
        window.location.href = data.initPoint;
      }
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPix = async () => {
    if (!pixData?.qrCode) return;
    try {
      await navigator.clipboard.writeText(pixData.qrCode);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        {/* Header Zanima Tattoo */}
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--brand-champagne-subtle)] border border-[var(--brand-champagne)]/35 text-[11px] font-medium text-[var(--brand-champagne)]">
            <Sparkles className="h-3 w-3" />
            <span>Zanima Tattoo • Letícia Zanini</span>
          </div>
          <h1 className="font-display text-xl font-semibold tracking-tight pt-1">
            {link.title}
          </h1>
          {link.serviceName ? (
            <p className="text-xs text-[var(--brand-champagne)] font-medium">
              Serviço: {link.serviceName}
            </p>
          ) : null}
        </div>

        {/* Card Principal */}
        <div className="rounded-[24px] bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 sm:p-6 space-y-5 shadow-[0_14px_40px_rgba(0,0,0,0.22)]">
          {/* Resumo do valor */}
          <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-default)] p-4 text-center space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              Valor a pagar
            </p>
            <p className="font-display text-3xl font-semibold tabular-nums text-[var(--text-primary)]">
              {formatBRL(link.amount)}
            </p>
            {link.description ? (
              <p className="text-xs text-[var(--text-secondary)] pt-1 leading-relaxed">
                {link.description}
              </p>
            ) : null}
          </div>

          {link.status === "PAID" ? (
            <div className="rounded-2xl bg-[var(--status-success-bg)]/50 border border-[var(--status-success)]/35 p-5 text-center space-y-2.5">
              <div className="h-12 w-12 rounded-full bg-[var(--status-success)]/15 text-[var(--status-success)] flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-6 w-6" strokeWidth={2} />
              </div>
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Pagamento Confirmado!
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Obrigado{link.payerName ? `, ${link.payerName}` : ""}! Seu pagamento
                de <strong className="text-[var(--text-primary)]">{formatBRL(link.amount)}</strong>{" "}
                foi confirmado e registrado automaticamente.
              </p>
              <div className="pt-2 border-t border-[var(--border-default)] text-[11px] text-[var(--text-secondary)] space-y-0.5">
                {link.chosenMethod ? (
                  <p>
                    Forma:{" "}
                    <span className="text-[var(--text-primary)] font-medium">
                      {link.chosenMethod === "PIX" ? "Pix" : "Cartão de Crédito"}
                    </span>
                  </p>
                ) : null}
                {link.paidAt ? (
                  <p>Confirmado em {formatDateTimeBR(link.paidAt)}</p>
                ) : null}
              </div>
            </div>
          ) : link.status === "CANCELLED" ? (
            <div className="rounded-2xl bg-[var(--status-danger-bg)]/40 border border-[var(--status-danger)]/30 p-5 text-center space-y-2">
              <AlertCircle className="h-7 w-7 text-[var(--status-danger)] mx-auto" />
              <h2 className="font-display text-sm font-semibold">
                Link cancelado
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Este link de pagamento não está mais disponível. Caso precise,
                solicite um novo link ao estúdio.
              </p>
            </div>
          ) : !link.gatewayReady || (!link.allowPix && !link.allowCard) ? (
            <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-default)] p-5 text-center space-y-2">
              <AlertCircle className="h-7 w-7 text-[var(--brand-champagne)] mx-auto" />
              <p className="text-xs text-[var(--text-secondary)]">
                O gateway de pagamento está temporariamente indisponível. Entre em
                contato com o estúdio.
              </p>
            </div>
          ) : pixData ? (
            <div className="space-y-4 text-center">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--brand-champagne-subtle)] text-[var(--brand-champagne)] text-[11px] font-medium">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Aguardando pagamento do Pix...</span>
              </div>

              {pixData.qrCodeBase64 ? (
                <div className="bg-white p-3 rounded-2xl inline-block mx-auto shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`data:image/png;base64,${pixData.qrCodeBase64}`}
                    alt="QR Code Pix"
                    className="w-48 h-48 object-contain"
                  />
                </div>
              ) : null}

              {pixData.qrCode ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Ou copie o código Pix Copia e Cola:
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyPix}
                    className="w-full h-11 rounded-2xl bg-[var(--action-primary)] text-[var(--action-primary-fg)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
                  >
                    {copiedPix ? (
                      <>
                        <Check className="h-4 w-4" />
                        <span>Código Pix copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        <span>Copiar código Pix</span>
                      </>
                    )}
                  </button>
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => setPixData(null)}
                className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline cursor-pointer"
              >
                Voltar / trocar forma de pagamento
              </button>
            </div>
          ) : (
            <form onSubmit={handlePay} className="space-y-4">
              {error ? (
                <div className="rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger)]/35 px-3 py-2.5 text-xs text-[var(--status-danger)] flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              ) : null}

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Seu nome completo *
                  </label>
                  <input
                    type="text"
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                    placeholder="Ex: Maria Clara Oliveira"
                    required
                    className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand-champagne)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Seu CPF *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={payerCpf}
                    onChange={(e) => setPayerCpf(formatCpfBR(e.target.value))}
                    placeholder="000.000.000-00"
                    maxLength={14}
                    required
                    className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand-champagne)] tabular-nums"
                  />
                </div>
              </div>

              {/* Escolha da forma de pagamento */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Como deseja pagar?
                </label>
                <div
                  className={`grid gap-2.5 ${
                    link.allowPix && link.allowCard
                      ? "grid-cols-2"
                      : "grid-cols-1"
                  }`}
                >
                  {link.allowPix ? (
                    <button
                      type="button"
                      onClick={() => setMethod("PIX")}
                      className={`rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                        method === "PIX"
                          ? "border-[#009EE3] bg-[#009EE3]/10"
                          : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <QrCode
                        className={`h-5 w-5 mb-1.5 ${
                          method === "PIX"
                            ? "text-[#009EE3]"
                            : "text-[var(--text-secondary)]"
                        }`}
                      />
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Pix
                      </p>
                      <p className="text-[10px] text-[var(--text-secondary)]">
                        Aprovação imediata
                      </p>
                    </button>
                  ) : null}

                  {link.allowCard ? (
                    <button
                      type="button"
                      onClick={() => setMethod("CARD")}
                      className={`rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                        method === "CARD"
                          ? "border-[#009EE3] bg-[#009EE3]/10"
                          : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <CreditCard
                        className={`h-5 w-5 mb-1.5 ${
                          method === "CARD"
                            ? "text-[#009EE3]"
                            : "text-[var(--text-secondary)]"
                        }`}
                      />
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Cartão de Crédito
                      </p>
                      <p className="text-[10px] text-[var(--text-secondary)]">
                        Parcele no Mercado Pago
                      </p>
                    </button>
                  ) : null}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-2xl bg-[#009EE3] hover:bg-[#008ACA] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-60 shadow-sm"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Gerando pagamento...</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" />
                    <span>
                      {method === "PIX"
                        ? `Gerar Pix de ${formatBRL(link.amount)}`
                        : `Pagar ${formatBRL(link.amount)} no Cartão`}
                    </span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Selo de Segurança Mercado Pago */}
        <div className="flex items-center justify-center gap-2 text-[11px] text-[var(--text-secondary)]">
          <MercadoPagoIcon size={18} />
          <ShieldCheck className="h-3.5 w-3.5 text-[#009EE3]" />
          <span>Pagamento processado com segurança pelo Mercado Pago</span>
        </div>
      </div>
    </div>
  );
}
