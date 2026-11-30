"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  QrCode,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import { formatBRL } from "@/lib/format";
import { Button } from "@/components/ui/primitives";

interface MercadoPagoPayModalProps {
  open: boolean;
  onClose: () => void;
  paymentId?: string;
  appointmentId?: string;
  title: string;
  amount: number;
}

export function MercadoPagoPayModal({
  open,
  onClose,
  paymentId,
  appointmentId,
  title,
  amount,
}: MercadoPagoPayModalProps) {
  const router = useRouter();
  const [method, setMethod] = useState<"PIX" | "CARD">("PIX");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pix data
  const [pixData, setPixData] = useState<{
    qrCode: string | null;
    qrCodeBase64: string | null;
    ticketUrl: string | null;
    paymentId: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  // Reset when opened
  useEffect(() => {
    if (open) {
      setMethod("PIX");
      setLoading(false);
      setError(null);
      setPixData(null);
      setCopied(false);
      setConfirmed(false);
    }
  }, [open]);

  // Polling de confirmação quando Pix estiver gerado
  useEffect(() => {
    if (!open || !pixData?.paymentId || confirmed) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/client/payments/mercadopago?paymentId=${encodeURIComponent(
            pixData.paymentId
          )}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.confirmed) {
          setConfirmed(true);
          clearInterval(interval);
          setTimeout(() => {
            router.refresh();
          }, 2000);
        }
      } catch {
        // ignore polling network errors
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [open, pixData?.paymentId, confirmed, router]);

  if (!open) return null;

  const handleGeneratePix = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/client/payments/mercadopago", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentId,
          appointmentId,
          method: "PIX",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erro ao gerar Pix no Mercado Pago.");
      }

      setPixData({
        qrCode: data.qrCode,
        qrCodeBase64: data.qrCodeBase64,
        ticketUrl: data.ticketUrl,
        paymentId: data.paymentId,
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível gerar a cobrança agora."
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePayWithCard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/client/payments/mercadopago", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentId,
          appointmentId,
          method: "CARD",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erro ao gerar checkout do cartão.");
      }

      if (data.initPoint) {
        window.location.href = data.initPoint;
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível iniciar o pagamento com cartão."
      );
      setLoading(false);
    }
  };

  const handleCopyPix = () => {
    if (!pixData?.qrCode) return;
    navigator.clipboard.writeText(pixData.qrCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-t-[28px] sm:rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          aria-label="Fechar"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mx-auto h-1 w-10 rounded-full bg-[var(--border-strong)] sm:hidden" />

        {confirmed ? (
          <div className="text-center py-6 space-y-3">
            <div className="h-14 w-14 rounded-full bg-[var(--status-success-bg)] text-[var(--status-success)] mx-auto flex items-center justify-center animate-bounce">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Pagamento Confirmado!
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Recebemos seu pagamento com sucesso via Mercado Pago. O estúdio já foi notificado e seu comprovante está disponível!
            </p>
            <div className="pt-2">
              <Button
                variant="primary"
                onClick={() => {
                  onClose();
                  router.refresh();
                }}
              >
                Concluir
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div>
              <div className="flex items-center gap-1.5 text-[11px] text-[#009ee3] font-semibold tracking-wide uppercase">
                <Zap className="h-3.5 w-3.5" />
                Mercado Pago Seguro
              </div>
              <h3 className="font-display text-lg font-semibold text-[var(--text-primary)] mt-0.5">
                {title}
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Valor a pagar:{" "}
                <span className="font-semibold text-[var(--text-primary)] text-sm">
                  {formatBRL(amount)}
                </span>
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-[8px] bg-[var(--status-danger-bg)] text-[var(--status-danger)] text-xs">
                {error}
              </div>
            )}

            {/* Seleção do Método */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => {
                  setMethod("PIX");
                  setPixData(null);
                  setError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  method === "PIX"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <QrCode className="h-3.5 w-3.5 text-[#009ee3]" />
                Pix Instantâneo
              </button>
              <button
                type="button"
                onClick={() => {
                  setMethod("CARD");
                  setPixData(null);
                  setError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  method === "CARD"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <CreditCard className="h-3.5 w-3.5 text-[#009ee3]" />
                Cartão de Crédito
              </button>
            </div>

            {/* Conteúdo do Método Pix */}
            {method === "PIX" && (
              <div className="space-y-3.5 pt-1">
                {!pixData ? (
                  <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-3 text-center">
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      Gere o Pix dinâmico do Mercado Pago. O pagamento é confirmado automaticamente pelo sistema em poucos segundos!
                    </p>
                    <Button
                      variant="primary"
                      onClick={handleGeneratePix}
                      disabled={loading}
                      className="w-full justify-center bg-[#009ee3] hover:bg-[#0089c7] text-white border-transparent"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                          Gerando QR Code...
                        </>
                      ) : (
                        <>
                          <QrCode className="h-4 w-4 mr-1.5" />
                          Gerar QR Code Pix
                        </>
                      )}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pixData.qrCodeBase64 && (
                      <div className="flex justify-center p-3 bg-white rounded-2xl border border-neutral-200 w-fit mx-auto shadow-xs">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`data:image/png;base64,${pixData.qrCodeBase64}`}
                          alt="QR Code Pix Mercado Pago"
                          className="h-44 w-44 object-contain"
                        />
                      </div>
                    )}

                    {pixData.qrCode && (
                      <div className="space-y-2">
                        <label className="text-[11px] font-medium text-[var(--text-secondary)] block text-center">
                          Pix Copia e Cola:
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            readOnly
                            value={pixData.qrCode}
                            className="w-full text-xs font-mono px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-primary)] truncate"
                          />
                          <Button
                            variant="secondary"
                            onClick={handleCopyPix}
                            className="shrink-0 gap-1.5"
                          >
                            {copied ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                                Copiado!
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copiar
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-center gap-2 text-xs text-[var(--text-tertiary)] pt-1">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#009ee3]" />
                      Aguardando confirmação do pagamento...
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Conteúdo do Método Cartão */}
            {method === "CARD" && (
              <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-3 text-center">
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Pague no cartão de crédito à vista ou parcelado através do Checkout Oficial Seguro do Mercado Pago.
                </p>
                <Button
                  variant="primary"
                  onClick={handlePayWithCard}
                  disabled={loading}
                  className="w-full justify-center bg-[#009ee3] hover:bg-[#0089c7] text-white border-transparent"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                      Iniciando Checkout...
                    </>
                  ) : (
                    <>
                      <CreditCard className="h-4 w-4 mr-1.5" />
                      Ir para Pagamento com Cartão
                      <ExternalLink className="h-3.5 w-3.5 ml-1.5" />
                    </>
                  )}
                </Button>
              </div>
            )}

            <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] text-[var(--text-tertiary)]">
              <span className="flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--status-success)]" />
                Ambiente Criptografado
              </span>
              <span>Processado por Mercado Pago</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
