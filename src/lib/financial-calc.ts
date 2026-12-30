/**
 * Módulo centralizado de cálculos financieros y tributarios (Chile - SII).
 *
 * Regla única y simple para Cabañas (bookings) y Eventos (event_quotes):
 * 1. `totalCliente` es el monto final cobrado (IVA incluido si `requiresInvoice === true`).
 * 2. `baseSinIva`: si lleva boleta/factura -> round(totalCliente / (1 + IVA_RATE)), si no -> totalCliente.
 * 3. `ivaMonto`: si lleva boleta/factura -> totalCliente - baseSinIva, si no -> 0.
 * 4. `comisionPlataformaMonto`: round(baseSinIva * (platComPct / 100)).
 * 5. `adminComisionMonto`: round(baseSinIva * (adminComPct / 100)).
 * 6. `pagoNetoDueño`: totalCliente - ivaMonto - comisionPlataformaMonto - adminComisionMonto.
 */

export const IVA_RATE = 0.19;

export interface FinancialInput {
  totalCliente: number;
  requiresInvoice?: boolean;
  platComPct?: number;
  adminComPct?: number;
  discount?: number;
}

export interface FinancialBreakdown {
  precioBaseOriginal: number;
  discount: number;
  precioBaseNeto: number;
  baseSinIva: number;
  precioBrutoSinIva: number;
  platComPct: number;
  comisionPlataformaMonto: number;
  ivaMonto: number;
  totalCliente: number;
  adminComPct: number;
  adminComisionMonto: number;
  pagoNetoDueño: number;
  aplicaIVA: boolean;
}

export function calculateFinancialBreakdown({
  totalCliente: rawTotal,
  requiresInvoice = false,
  platComPct: rawPlatPct = 0,
  adminComPct: rawAdminPct = 0,
  discount: rawDiscount = 0,
}: FinancialInput): FinancialBreakdown {
  const totalCliente = Math.max(0, Math.round(Number(rawTotal) || 0));
  const platComPct = Number(rawPlatPct) || 0;
  const adminComPct = Number(rawAdminPct) || 0;
  const discount = Math.max(0, Math.round(Number(rawDiscount) || 0));
  const aplicaIVA = !!requiresInvoice;

  const baseSinIva = aplicaIVA ? Math.round(totalCliente / (1 + IVA_RATE)) : totalCliente;
  const ivaMonto = aplicaIVA ? totalCliente - baseSinIva : 0;
  const comisionPlataformaMonto = Math.round(baseSinIva * (platComPct / 100));
  const adminComisionMonto = Math.round(baseSinIva * (adminComPct / 100));
  const pagoNetoDueño = totalCliente - ivaMonto - comisionPlataformaMonto - adminComisionMonto;
  const precioBaseOriginal = baseSinIva + discount;

  return {
    precioBaseOriginal,
    discount,
    precioBaseNeto: baseSinIva,
    baseSinIva,
    precioBrutoSinIva: baseSinIva,
    platComPct,
    comisionPlataformaMonto,
    ivaMonto,
    totalCliente,
    adminComPct,
    adminComisionMonto,
    pagoNetoDueño,
    aplicaIVA,
  };
}

/**
 * Calcula el `totalCliente` hacia adelante cuando se crea o edita una reserva
 * a partir del `precioBaseNeto` (después de descuentos) y el porcentaje de
 * comisión de plataforma (siempre sin IVA incluido).
 */
export function calculateForwardTotal({
  precioBaseNeto,
  requiresInvoice = false,
  platComPct = 0,
}: {
  precioBaseNeto: number;
  requiresInvoice?: boolean;
  platComPct?: number;
}) {
  const base = Math.max(0, Number(precioBaseNeto) || 0);
  const pct = Number(platComPct) || 0;
  const comisionPlataformaMonto = Math.round(base * (pct / 100));
  const subtotalNeto = base + comisionPlataformaMonto;
  const ivaMonto = requiresInvoice ? Math.round(subtotalNeto * IVA_RATE) : 0;
  const totalCliente = Math.round(subtotalNeto + ivaMonto);

  return {
    comisionPlataformaMonto,
    ivaMonto,
    totalCliente,
  };
}
