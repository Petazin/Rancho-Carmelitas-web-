-- =====================================================================
-- Migración: Soporte financiero unificado en event_quotes
-- Agrega canal/plataforma, comisión de plataforma, comisión admin e IVA
-- para que los Arriendos de Recinto Completo (8h) tengan el mismo trato
-- que las reservas de cabañas en el Reporte Financiero & SII.
-- Idempotente: segura de ejecutar más de una vez.
-- =====================================================================

ALTER TABLE public.event_quotes
  ADD COLUMN IF NOT EXISTS requires_invoice BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS plataforma_id UUID NULL REFERENCES public.plataformas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS plataforma_comision_aplicada NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS admin_comision_porcentaje NUMERIC NULL;

-- Si la columna existía con NOT NULL DEFAULT 0 de una ejecución previa, permitir NULL
ALTER TABLE public.event_quotes
  ALTER COLUMN admin_comision_porcentaje DROP NOT NULL,
  ALTER COLUMN admin_comision_porcentaje DROP DEFAULT;

-- Poblar registros existentes sin comisión configurada usando settings.default_admin_commission
UPDATE public.event_quotes
SET admin_comision_porcentaje = COALESCE(
  (SELECT NULLIF(value, '')::numeric FROM public.settings WHERE key = 'default_admin_commission' LIMIT 1),
  0
)
WHERE admin_comision_porcentaje IS NULL OR admin_comision_porcentaje = 0;

COMMENT ON COLUMN public.event_quotes.requires_invoice IS 'Indica si el cliente solicitó boleta o factura (aplica 19% IVA incluido en total_amount).';
COMMENT ON COLUMN public.event_quotes.plataforma_id IS 'Canal o plataforma de origen del arriendo de recinto (referencia a public.plataformas).';
COMMENT ON COLUMN public.event_quotes.plataforma_comision_aplicada IS 'Porcentaje de comisión de plataforma aplicado al arriendo (calculado sobre el monto sin IVA).';
COMMENT ON COLUMN public.event_quotes.admin_comision_porcentaje IS 'Porcentaje de comisión de administración aplicado al arriendo (calculado sobre el monto sin IVA).';
