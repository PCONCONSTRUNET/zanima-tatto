"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  History,
  Loader2,
  PowerOff,
  QrCode,
  RefreshCw,
  Settings,
  ShieldCheck,
  Unlink,
  Wallet,
  Zap,
} from "lucide-react";
import { formatBRL, formatDateTimeBR } from "@/lib/format";
import type { MercadoPagoGatewayView } from "@/lib/mercadopago";
import {
  Button,
  ConfirmModal,
  Field,
  Select,
  StatusBadge,
} from "@/components/ui/primitives";

interface GatewayClientProps {
  isOwner: boolean;
  initialGateway: MercadoPagoGatewayView;
  studioAccounts: Array<{ id: string; name: string }>;
  recentPayments: Array<{
    id: string;
    amount: number;
    status: string;
    kind: string;
    method: string;
    clientName: string;
    title: string;
    createdAt: string;
  }>;
}

export function GatewayClient({
  isOwner,
  initialGateway,
  studioAccounts,
  recentPayments,
}: GatewayClientProps) {
  const router = useRouter();
  const [gateway, setGateway] = useState<MercadoPagoGatewayView>(initialGateway);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [disconnectModalOpen, setDisconnectModalOpen] = useState(false);

  // Monitorar feedback vindo do OAuth callback via URL
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const mpParam = params.get("mp");
    const accountParam = params.get("account");
    const errParam = params.get("error");

    if (mpParam === "connected") {
      setMsg(
        accountParam
          ? `Conta "${accountParam}" conectada com sucesso ao Mercado Pago! Cobranças automáticas ativadas.`
          : "Conta do Mercado Pago conectada com sucesso! Cobranças automáticas ativadas."
      );
      window.history.replaceState({}, "", window.location.pathname);
    } else if (errParam) {
      setError(decodeURIComponent(errParam));
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const handleUpdate = async (patch: Partial<MercadoPagoGatewayView>) => {
    setSaving(true);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/integrations/mercadopago", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erro ao atualizar preferências.");
      }
      setGateway(data.gateway);
      setMsg("Preferências salvas com sucesso!");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar.");
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    setSaving(true);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/integrations/mercadopago", {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erro ao desconectar conta.");
      }
      setGateway(data.gateway);
      setDisconnectModalOpen(false);
      setMsg("A conta do Mercado Pago foi desconectada com sucesso. As cobranças automáticas foram desativadas.");
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro ao desconectar.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Top Header com Tabs de Atalho */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-[var(--border-default)]">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-[#009ee3]/15 text-[#009ee3]">
              <Zap className="h-5 w-5" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
                Gateway de Pagamento
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Ecossistema de pagamentos automáticos do estúdio via Mercado Pago.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin/financeiro"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <Wallet className="h-3.5 w-3.5" />
            Ver Financeiro
          </Link>
          <Link
            href="/admin/configuracoes"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <Settings className="h-3.5 w-3.5" />
            Configurações
          </Link>
        </div>
      </div>

      {/* Alertas e Mensagens de Feedback */}
      {msg && (
        <div className="p-4 rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success)] text-xs flex items-center justify-between gap-3 shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span className="font-medium">{msg}</span>
          </div>
          <button
            onClick={() => setMsg(null)}
            className="text-xs hover:underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-[var(--status-danger-bg)] text-[var(--status-danger)] text-xs flex items-center justify-between gap-3 shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span className="font-medium">{error}</span>
          </div>
          <button
            onClick={() => setError(null)}
            className="text-xs hover:underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* CARD PRINCIPAL DO GATEWAY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          <section className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-6 space-y-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-[#009ee3]/15 text-[#009ee3] flex items-center justify-center font-bold text-lg">
                  MP
                </div>
                <div>
                  <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    Mercado Pago (Oficial)
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Integração com baixa automática instantânea e conciliação bancária
                  </p>
                </div>
              </div>

              <div>
                {gateway.connected ? (
                  <StatusBadge
                    label={
                      gateway.isEnabled ? "Conectado e Ativo" : "Conectado (Pausado)"
                    }
                    tone={gateway.isEnabled ? "success" : "neutral"}
                  />
                ) : (
                  <StatusBadge label="Não conectado" tone="warning" />
                )}
              </div>
            </div>

            {/* SE ESTIVER CONECTADO */}
            {gateway.connected ? (
              <div className="space-y-6">
                {/* Dados da Conta Conectada */}
                <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-3">
                  <div className="flex items-center justify-between text-xs pb-2 border-b border-[var(--border-subtle)]">
                    <span className="text-[var(--text-secondary)] font-medium">
                      Status da Conexão:
                    </span>
                    <span className="font-semibold text-[var(--status-success)] flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[var(--status-success)] animate-pulse" />
                      Conta Ativa e Operante
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Nome / Titular:
                      </p>
                      <p className="font-semibold text-[var(--text-primary)] text-sm">
                        {gateway.accountName || "Conta Mercado Pago"}
                      </p>
                    </div>

                    {gateway.accountEmail && (
                      <div>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          E-mail Mercado Pago:
                        </p>
                        <p className="font-mono text-[11px] text-[var(--text-primary)] truncate">
                          {gateway.accountEmail}
                        </p>
                      </div>
                    )}

                    <div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Modo de Conexão:
                      </p>
                      <p className="font-mono text-[11px] uppercase text-[#009ee3] font-semibold">
                        {gateway.mode === "OAUTH"
                          ? "OAuth 1-Clique Oficial"
                          : "Token de Servidor"}
                      </p>
                    </div>

                    {gateway.connectedAt && (
                      <div>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Data de Conexão:
                        </p>
                        <p className="text-[11px] text-[var(--text-tertiary)]">
                          {formatDateTimeBR(gateway.connectedAt)}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Preferências de Recebimento */}
                <div className="space-y-3 pt-2">
                  <h3 className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider">
                    Opções de Pagamento e Destino
                  </h3>

                  <label className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-subtle)] cursor-pointer hover:bg-[var(--bg-elevated)] border border-transparent hover:border-[var(--border-subtle)] transition-all">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Habilitar cobranças no sistema
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Permite que os clientes vejam as opções de pagamento online no portal.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={gateway.isEnabled}
                      disabled={saving}
                      onChange={(e) => handleUpdate({ isEnabled: e.target.checked })}
                      className="h-4 w-4 accent-[#009ee3] rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-subtle)] cursor-pointer hover:bg-[var(--bg-elevated)] border border-transparent hover:border-[var(--border-subtle)] transition-all">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                        <QrCode className="h-3.5 w-3.5 text-[#009ee3]" />
                        Pix Automático (QR Code + Copia e Cola)
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Gera QR Code dinâmico com confirmação em segundos e baixa automática.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={gateway.acceptPix}
                      disabled={saving}
                      onChange={(e) => handleUpdate({ acceptPix: e.target.checked })}
                      className="h-4 w-4 accent-[#009ee3] rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-subtle)] cursor-pointer hover:bg-[var(--bg-elevated)] border border-transparent hover:border-[var(--border-subtle)] transition-all">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                        <CreditCard className="h-3.5 w-3.5 text-[#009ee3]" />
                        Cartão de Crédito (Checkout Oficial MP)
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Permite que o cliente pague no cartão parcelado ou à vista.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={gateway.acceptCard}
                      disabled={saving}
                      onChange={(e) => handleUpdate({ acceptCard: e.target.checked })}
                      className="h-4 w-4 accent-[#009ee3] rounded cursor-pointer"
                    />
                  </label>

                  <Field label="Conta bancária de entrada no estúdio (Financeiro)">
                    <Select
                      value={gateway.defaultAccountId || ""}
                      disabled={saving}
                      onChange={(e) =>
                        handleUpdate({
                          defaultAccountId: e.target.value ? e.target.value : null,
                        })
                      }
                    >
                      <option value="">(Automático / Primeira conta do estúdio)</option>
                      {studioAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </Select>
                    <p className="text-[10px] text-[var(--text-tertiary)] mt-1">
                      Ao receber qualquer pagamento pelo Mercado Pago, o saldo desta conta no financeiro do estúdio será incrementado automaticamente.
                    </p>
                  </Field>
                </div>

                {/* BOTÕES DE AÇÃO: RECONECTAR E DESCONECTAR */}
                <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row items-center justify-between gap-3">
                  <a
                    href="/api/admin/integrations/mercadopago/connect"
                    className="inline-flex items-center gap-1.5 text-xs text-[#009ee3] hover:underline"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Reconectar ou Trocar de Conta
                  </a>

                  {/* BOTAO ATIVO E DESTACADO DE DESCONECTAR */}
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={saving}
                    onClick={() => setDisconnectModalOpen(true)}
                    className="gap-2 w-full sm:w-auto font-semibold px-4"
                  >
                    <PowerOff className="h-3.5 w-3.5" />
                    Desconectar Mercado Pago
                  </Button>
                </div>
              </div>
            ) : (
              /* SE ESTIVER DESCONECTADO */
              <div className="space-y-6">
                <div className="p-5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="h-9 w-9 rounded-xl bg-[#009ee3]/15 text-[#009ee3] flex items-center justify-center shrink-0">
                      <Zap className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Conexão Descomplicada em 1-Clique
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        A Letícia não precisa entrar em painel de desenvolvedor, copiar chaves ou colar tokens. Basta clicar no botão abaixo, autorizar no Mercado Pago e o sistema faz toda a vinculação e ativação automaticamente!
                      </p>
                    </div>
                  </div>

                  <div className="pt-2">
                    <a
                      href="/api/admin/integrations/mercadopago/connect"
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-[#009ee3] hover:bg-[#0089c7] text-white font-semibold text-sm shadow-md transition-all active:scale-[0.98]"
                    >
                      <Zap className="h-4 w-4" />
                      Conectar com Mercado Pago
                      <ExternalLink className="h-4 w-4 ml-1" />
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1">
                    <div className="flex items-center gap-2 text-[#009ee3]">
                      <QrCode className="h-4 w-4" />
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Pix Automático
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Geração de QR Code dinâmico com confirmação no mesmo segundo.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1">
                    <div className="flex items-center gap-2 text-[#009ee3]">
                      <CreditCard className="h-4 w-4" />
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Cartão de Crédito
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Seus clientes podem parcelar serviços com segurança oficial.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1">
                    <div className="flex items-center gap-2 text-[#009ee3]">
                      <ShieldCheck className="h-4 w-4" />
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Baixa no Financeiro
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Lançamento e saldo bancário conciliados sem trabalho manual.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Coluna Lateral: Informações Técnicas e Histórico Recente */}
        <div className="lg:col-span-4 space-y-6">
          <section className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 space-y-3.5 shadow-xs">
            <h3 className="font-display text-sm font-semibold flex items-center gap-2 text-[var(--text-primary)]">
              <ShieldCheck className="h-4 w-4 text-[var(--status-success)]" />
              Segurança e Webhook
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              O sistema monitora eventos em tempo real com assinatura criptográfica HMAC e proteção anti-duplicação de pagamentos.
            </p>
            <div className="p-3 rounded-xl bg-[var(--bg-subtle)] space-y-2 text-[11px]">
              <div>
                <span className="text-[var(--text-tertiary)] block">Webhook URL:</span>
                <span className="font-mono text-[10px] text-[var(--text-primary)] break-all select-all">
                  {gateway.webhookUrl}
                </span>
              </div>
              <div>
                <span className="text-[var(--text-tertiary)] block">Redirect URI:</span>
                <span className="font-mono text-[10px] text-[var(--text-primary)] break-all select-all">
                  {gateway.callbackUrl}
                </span>
              </div>
            </div>
          </section>

          {/* Histórico Recente de Pagamentos Online */}
          <section className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold flex items-center gap-2 text-[var(--text-primary)]">
                <History className="h-4 w-4 text-[var(--brand-champagne)]" />
                Últimos Recebimentos
              </h3>
              <Link
                href="/admin/financeiro"
                className="text-[11px] text-[#009ee3] hover:underline flex items-center gap-1"
              >
                Ver tudo
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {recentPayments.length === 0 ? (
              <p className="text-xs text-[var(--text-tertiary)] py-4 text-center">
                Nenhum pagamento registrado recentemente.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {recentPayments.slice(0, 5).map((pay) => (
                  <div key={pay.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div className="min-w-0 pr-2">
                      <p className="font-medium text-[var(--text-primary)] truncate">
                        {pay.clientName}
                      </p>
                      <p className="text-[10px] text-[var(--text-secondary)] truncate">
                        {pay.title} • {pay.method}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-semibold text-sm tabular-nums text-[var(--text-primary)]">
                        {formatBRL(pay.amount)}
                      </p>
                      <span
                        className={`text-[10px] font-semibold ${
                          pay.status === "CONFIRMED"
                            ? "text-[var(--status-success)]"
                            : "text-[var(--status-warning)]"
                        }`}
                      >
                        {pay.status === "CONFIRMED" ? "Confirmado" : "Pendente"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* MODAL DE CONFIRMAÇÃO DE DESCONEXÃO */}
      <ConfirmModal
        open={disconnectModalOpen}
        title="Desconectar Mercado Pago?"
        description="Ao desconectar, o estúdio não aceitará mais pagamentos automáticos até que a conta seja conectada novamente. O histórico de pagamentos anteriores permanecerá salvo intacto no sistema."
        confirmLabel="Sim, Desconectar Agora"
        cancelLabel="Cancelar"
        danger={true}
        loading={saving}
        onConfirm={handleDisconnect}
        onCancel={() => setDisconnectModalOpen(false)}
      />
    </div>
  );
}
