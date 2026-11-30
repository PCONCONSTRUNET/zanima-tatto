"use client";

import React, { useState } from "react";
import { Zap } from "lucide-react";
import { MercadoPagoPayModal } from "@/components/client/mercadopago-pay-modal";

interface ClientPayButtonProps {
  paymentId?: string;
  appointmentId?: string;
  title: string;
  amount: number;
  label?: string;
  className?: string;
}

export function ClientPayButton({
  paymentId,
  appointmentId,
  title,
  amount,
  label = "Pagar com Mercado Pago",
  className = "",
}: ClientPayButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ||
          "inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#009ee3]/15 border border-[#009ee3]/35 text-[#009ee3] text-[11px] font-semibold hover:bg-[#009ee3]/25 transition-colors cursor-pointer"
        }
      >
        <Zap className="h-3 w-3" />
        {label}
      </button>

      <MercadoPagoPayModal
        open={open}
        onClose={() => setOpen(false)}
        paymentId={paymentId}
        appointmentId={appointmentId}
        title={title}
        amount={amount}
      />
    </>
  );
}
