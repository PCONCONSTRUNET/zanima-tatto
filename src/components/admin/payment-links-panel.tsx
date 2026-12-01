"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Link2,
  MessageCircle,
  Plus,
  QrCode,
  Trash2,
  User,
  X,
} from "lucide-react";
import { formatBRL, formatDateTimeBR } from "@/lib/format";
import {
  Button,
  CurrencyInput,
  EmptyState,
  Field,
  Input,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui/primitives";

export type PaymentLinkItem = {
  id: string;
  slug: string;
  url: string;
  title: string;
  description: string | null;
  amount: number;
  allowPix: boolean;
  allowCard: boolean;
  serviceId: string | null;
  serviceName: string | null;
  clientId: string | null;
  clientName: string | null;
  clientWhatsapp: string | null;
  accountId: string | null;
  accountName: string | null;
  status: string;
  payerName: string | null;
  payerCpf: string | null;
  chosenMethod: string | null;
  paidAt: string | null;
  createdAt: string;
};

export type StudioServiceOption = {
  id: string;
  name: string;
  price: number;
  depositAmount: number;
};

export type StudioClientOption = {
  id: string;
  fullName: string;
  whatsapp: string;
};

export type StudioAccountOption = {
  id: string;
  name: string;
};

function buildWhatsAppShareUrl(link: PaymentLinkItem): string {
  const methods = [
    link.allowPix ? "Pix" : null,
    link.allowCard ? "Cartão de Crédito" : null,
  ]
    .filter(Boolean)
    .join(" ou ");

  const text = [
    `Olá${link.clientName ? `, ${link.clientName.split(" ")[0]}` : ""}! ✨`,
    `Segue o link para pagamento de *${link.title}* no valor de *${formatBRL(link.amount)}* (${methods}):`,
    link.url,
    "Basta informar seu nome e CPF para gerar o pagamento com segurança pelo Mercado Pago.",
  ].join("\n\n");

  const digits = (link.clientWhatsapp || "").replace(/\D/g, "");
  const phone = digits
    ? digits.startsWith("55")
      ? digits
      : `55${digits}`
    : "";

  return phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function CreatePaymentLinkModal({
  open,
  onClose,
  onCreated,
  services,
  clients,
  accounts,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (link: PaymentLinkItem) => void;
  services: StudioServiceOption[];
  clients: StudioClientOption[];
  accounts: StudioAccountOption[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [clientId, setClientId] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id || "");
  const [allowPix, setAllowPix] = useState(true);
  const [allowCard, setAllowCard] = useState(true);
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdLink, setCreatedLink] = useState<PaymentLinkItem | null>(null);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const resetAndClose = () => {
    setTitle("");
    setAmount("");
    setServiceId("");
    setClientId("");
    setAccountId(accounts[0]?.id || "");
    setAllowPix(true);
    setAllowCard(true);
    setDescription("");
    setError(null);
    setCreatedLink(null);
    setCopied(false);
    onClose();
  };

  const handleSelectService = (id: string) => {
    setServiceId(id);
    const svc = services.find((s) => s.id === id);
    if (!svc) return;
    if (!title.trim()) {
      setTitle(svc.name);
    }
    if ((!amount || Number(amount) <= 0) && svc.price > 0) {
      setAmount(svc.price.toFixed(2));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount);
    if (!title.trim()) {
      setError("Informe um título para a cobrança.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Informe um valor maior que zero.");
      return;
    }
    if (!allowPix && !allowCard) {
      setError("Ative pelo menos Pix ou Cartão de Crédito.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/payment-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          amount: parsedAmount,
          allowPix,
          allowCard,
          serviceId: serviceId || null,
          clientId: clientId || null,
          accountId: accountId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Erro ao gerar link de pagamento.");
        return;
      }
      setCreatedLink(data.paymentLink);
      onCreated(data.paymentLink);
      router.refresh();
    } catch {
      setError("Erro de conexão ao gerar link.");
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!createdLink) return;
    try {
      await navigator.clipboard.writeText(createdLink.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-[28px] sm:rounded-[24px] bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-full bg-[var(--brand-champagne-subtle)] text-[var(--brand-champagne)] flex items-center justify-center">
              <Link2 className="h-4 w-4" strokeWidth={2} />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold">
                {createdLink ? "Link de pagamento pronto!" : "Gerar link de pagamento"}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                A cliente informa nome e CPF e paga via Mercado Pago
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="h-8 w-8 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {createdLink ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[var(--status-success-bg)]/50 border border-[var(--status-success)]/35 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--status-success)]">
                  <CheckCircle2 className="h-4 w-4" />
                  Link ativo e pronto para envio
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {formatBRL(createdLink.amount)}
                </span>
              </div>
              <p className="text-xs font-medium text-[var(--text-primary)]">
                {createdLink.title}
              </p>
              {createdLink.serviceName ? (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Serviço: {createdLink.serviceName}
                </p>
              ) : null}
              {createdLink.clientName ? (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Cliente vinculada: {createdLink.clientName}
                </p>
              ) : null}
            </div>

            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] p-3 flex items-center justify-between gap-2">
              <p className="text-xs font-mono text-[var(--text-primary)] truncate">
                {createdLink.url}
              </p>
              <button
                type="button"
                onClick={handleCopy}
                className="h-8 px-3 rounded-lg bg-[var(--action-primary)] text-[var(--action-primary-fg)] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? "Copiado!" : "Copiar"}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <a
                href={buildWhatsAppShareUrl(createdLink)}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Enviar WhatsApp</span>
              </a>
              <a
                href={createdLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 hover:bg-[var(--bg-subtle)]"
              >
                <ExternalLink className="h-4 w-4" />
                <span>Abrir página</span>
              </a>
            </div>

            <div className="flex justify-end pt-1">
              <Button type="button" variant="secondary" onClick={resetAndClose}>
                Concluir
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {error ? (
              <p className="text-xs text-[var(--status-danger)] bg-[var(--status-danger-bg)] rounded-lg px-3 py-2">
                {error}
              </p>
            ) : null}

            <Field label="Serviço (opcional)">
              <Select
                value={serviceId}
                onChange={(e) => handleSelectService(e.target.value)}
              >
                <option value="">Sem serviço específico</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.price > 0 ? ` (${formatBRL(s.price)})` : ""}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <Field label="Título da cobrança *">
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex: Sinal Tatuagem, Sessão Fine Line..."
                    required
                  />
                </Field>
              </div>
              <Field label="Valor (R$) *">
                <CurrencyInput
                  value={amount}
                  onValueChange={setAmount}
                  required
                />
              </Field>
            </div>

            <Field label="Vincular cliente (opcional — registra no perfil da cliente)">
              <Select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
              >
                <option value="">Cliente avulsa (preenche na hora)</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Formas de pagamento aceitas neste link
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAllowPix((v) => !v)}
                  className={`h-11 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-between cursor-pointer transition-all ${
                    allowPix
                      ? "border-[#009EE3] bg-[#009EE3]/10 text-[var(--text-primary)]"
                      : "border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-[#009EE3]" />
                    Pix
                  </span>
                  <span className="text-[10px] uppercase">
                    {allowPix ? "Ativo" : "Off"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setAllowCard((v) => !v)}
                  className={`h-11 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-between cursor-pointer transition-all ${
                    allowCard
                      ? "border-[#009EE3] bg-[#009EE3]/10 text-[var(--text-primary)]"
                      : "border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-[#009EE3]" />
                    Cartão
                  </span>
                  <span className="text-[10px] uppercase">
                    {allowCard ? "Ativo" : "Off"}
                  </span>
                </button>
              </div>
            </div>

            {accounts.length > 0 ? (
              <Field label="Conta destino no financeiro">
                <Select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}

            <Field label="Descrição / observação para a cliente (opcional)">
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Referente à reserva de horário..."
              />
            </Field>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={resetAndClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Gerando..." : "Gerar link de pagamento"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function PaymentLinksTab({
  links,
  hideValues,
  onOpenCreate,
  onStatusChanged,
  onDeleted,
}: {
  links: PaymentLinkItem[];
  hideValues: boolean;
  onOpenCreate: () => void;
  onStatusChanged: (id: string, status: string) => void;
  onDeleted: (id: string) => void;
}) {
  const router = useRouter();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleCopy = async (link: PaymentLinkItem) => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiedId(link.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleCancel = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/payment-links/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CANCELLED" }),
      });
      if (res.ok) {
        onStatusChanged(id, "CANCELLED");
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/payment-links/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        onDeleted(id);
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
            Links de pagamento ({links.length})
          </h3>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Pagamentos confirmados entram automaticamente no extrato do estúdio
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCreate}
          className="h-9 px-3.5 rounded-full bg-[var(--action-primary)] text-[var(--action-primary-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
          <span>Novo link</span>
        </button>
      </div>

      {links.length === 0 ? (
        <EmptyState
          title="Nenhum link de pagamento criado"
          description="Gere um link rápido para a cliente pagar via Pix ou Cartão informando apenas nome e CPF."
        />
      ) : (
        <div className="space-y-2.5">
          {links.map((link) => {
            const statusTone =
              link.status === "PAID"
                ? "success"
                : link.status === "CANCELLED"
                  ? "danger"
                  : "warning";
            const statusLabel =
              link.status === "PAID"
                ? "Pago"
                : link.status === "CANCELLED"
                  ? "Cancelado"
                  : "Aguardando";

            return (
              <div
                key={link.id}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {link.title}
                      </p>
                      <StatusBadge tone={statusTone} label={statusLabel} />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[var(--text-secondary)]">
                      {link.serviceName ? (
                        <span className="text-[var(--brand-champagne)] font-medium">
                          {link.serviceName}
                        </span>
                      ) : null}
                      {link.clientId && link.clientName ? (
                        <Link
                          href={`/admin/clientes/${link.clientId}`}
                          className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] underline"
                        >
                          <User className="h-3 w-3" />
                          <span>{link.clientName}</span>
                        </Link>
                      ) : null}
                      <span>
                        {[
                          link.allowPix ? "Pix" : null,
                          link.allowCard ? "Cartão" : null,
                        ]
                          .filter(Boolean)
                          .join(" • ")}
                      </span>
                    </div>
                  </div>

                  <p className="text-sm font-semibold tabular-nums text-[var(--text-primary)] shrink-0">
                    {formatBRL(link.amount, hideValues)}
                  </p>
                </div>

                {link.status === "PAID" && (link.payerName || link.payerCpf) ? (
                  <div className="rounded-xl bg-[var(--status-success-bg)]/40 border border-[var(--status-success)]/25 px-3 py-2 text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Pago por{" "}
                      <strong className="text-[var(--text-primary)]">
                        {link.payerName || "Cliente"}
                      </strong>
                      {link.payerCpf ? ` • CPF ${link.payerCpf}` : ""}
                    </span>
                    <span>
                      {link.chosenMethod === "PIX" ? "Pix" : "Cartão"}
                      {link.paidAt ? ` • ${formatDateTimeBR(link.paidAt)}` : ""}
                    </span>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-default)]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {link.status === "ACTIVE" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopy(link)}
                          className="h-8 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-[11px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
                        >
                          {copiedId === link.id ? (
                            <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedId === link.id ? "Copiado" : "Copiar link"}</span>
                        </button>

                        <a
                          href={buildWhatsAppShareUrl(link)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-2.5 rounded-lg bg-emerald-600/15 border border-emerald-600/30 text-emerald-400 text-[11px] font-medium inline-flex items-center gap-1.5 hover:bg-emerald-600/25"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      </>
                    ) : null}

                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-8 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-[11px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Abrir</span>
                    </a>
                  </div>

                  {link.status !== "PAID" ? (
                    <div className="flex items-center gap-1.5">
                      {link.status === "ACTIVE" ? (
                        <button
                          type="button"
                          disabled={busyId === link.id}
                          onClick={() => handleCancel(link.id)}
                          className="h-8 px-2.5 rounded-lg text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--status-danger)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>Cancelar</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busyId === link.id}
                        onClick={() => handleDelete(link.id)}
                        aria-label="Excluir link"
                        className="h-8 w-8 rounded-lg text-[var(--text-secondary)] hover:text-[var(--status-danger)] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
