# Changelog - Rancho Carmelitas

## [2.7.0] - 2026-12-30

### Rediseño Integral del Reporte Financiero & SII y Unificación Contable (v2.7.0)

- **Módulo Central de Cálculos Financieros ([financial-calc.ts](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/lib/financial-calc.ts)):**
  - Centralización de la tasa `IVA_RATE = 0.19` y las funciones `calculateFinancialBreakdown` y `calculateForwardTotal`.
  - Regla unificada y simple para cabañas (`bookings`) y eventos (`event_quotes`): el IVA se extrae del `Total Cliente` **únicamente** cuando `requires_invoice === true`; tanto la **comisión de canales** como la **comisión de administración** se calculan sobre el monto **sin IVA**; el **Neto Dueño** descuenta IVA, comisión de canales y comisión de administración.
  - Eliminada la duplicación e inconsistencia de fórmulas en `src/app/admin/reservas/page.tsx` (reporte, vistas previas de creación/edición y guardado), `PaymentConfirmationTemplate.tsx` (que antes forzaba IVA por tener plataforma) y `CheckoutForm.tsx`.
- **Soporte Financiero en Arriendos de Recinto Completo (`event_quotes`):**
  - Migración SQL idempotente [schema_update_event_quotes_financial.sql](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/database/history/schema_update_event_quotes_financial.sql) que agrega `requires_invoice`, `plataforma_id`, `plataforma_comision_aplicada` y `admin_comision_porcentaje` (permitiendo `NULL` y poblando registros existentes con `settings.default_admin_commission`).
  - Actualización del modal de edición en [AdminEventQuotes.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/components/admin/AdminEventQuotes.tsx) y de la creación manual de eventos en [page.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/admin/reservas/page.tsx) para heredar la comisión por defecto (`15%`) y permitir editar canal, comisiones e IVA.
- **Rediseño de la Pestaña `📊 Reporte Financiero & SII` ([page.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/admin/reservas/page.tsx)):**
  - **Filtros dinámicos:** selector de **Tipo** (`Todos`, `Solo Cabañas`, `Solo Eventos`), **Año dinámico** (sin `2025`/`2026` fijos) y **Mes**.
  - **Separación de Ingresos Reales vs. Proyectados:** los 5 KPIs principales contabilizan únicamente arriendos `CheckOut` / `Finalizado` con abono y cancelados/rechazados con abono retenido (sumando solo el abono). Las canceladas sin abono se excluyen. Los arriendos activos pendientes se muestran en una tarjeta y tabla aparte con conteo de *con abono* vs. *sin abono*.
  - **Tabla de detalle mejorada:** columna propia de **Fecha** (apilada en móvil), monto exacto de **IVA** en pesos cuando aplica boleta/factura, y **enlace directo al detalle** de la reserva o evento.
- **Herramienta de Sincronización Segura Prod → Test:**
  - Script [sync-prod-to-test.mjs](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/scripts/sync-prod-to-test.mjs) para clonar datos de producción hacia test validando URLs distintas y preservando `auth.users`/`profiles`.
- **Pendiente importante para próximos desarrollos:**
  - Implementar un flujo formal de ramas Git (`feat/*` / `test` → Pull Request → `master`) y guía documentada de paso a producción.

## [2.6.1] - 2026-11-24

### Reglas de Reserva, Anticipación y Privacidad en Calendario Público (v2.6.1)

- **Nuevos Parámetros Globales en Administración (`src/app/admin/configuraciones/page.tsx`):**
  - Agregada la sección **"📅 Reglas de Reserva y Anticipación"** en Configuraciones Globales, almacenada en la tabla `settings`:
    - `min_booking_nights` (Mínimo de noches de arriendo en cabañas, por defecto `1`).
    - `min_advance_booking_days` (Días mínimos de anticipación para reservar cabañas y recinto completo, por defecto `0`).
- **Motor Centralizado de Validación ([booking-rules.ts](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/lib/booking-rules.ts)):**
  - Cálculo de fechas en horario local sin desfase UTC y validación unificada de mínimo de noches y días de anticipación.
- **Validación en Flujo Público de Cabañas, Checkout y Recinto Completo:**
  - En [BookingForm.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/components/ui/BookingForm.tsx): bloqueo de fechas sin anticipación suficiente, badge informativo de reglas y bloqueo del botón de reserva si no se cumple el mínimo de noches.
  - En [checkout/[id]/page.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/checkout/%5Bid%5D/page.tsx) y [CheckoutForm.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/components/ui/CheckoutForm.tsx): doble validación en servidor y al enviar el formulario para evitar manipulación de URL.
  - En [recinto-completo/page.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/recinto-completo/page.tsx) y [VenueQuoteForm.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/components/ui/VenueQuoteForm.tsx): bloqueo de fechas en calendario y validación al enviar cotización según `min_advance_booking_days`.
- **Aviso No Bloqueante en Reservas Manuales Admin (`src/app/admin/reservas/page.tsx`):**
  - Al crear una reserva manual que no cumpla con el mínimo de noches o días de anticipación, se muestra un aviso informativo amarillo permitiendo al administrador continuar si así lo autoriza.
- **Privacidad en Calendario Público:**
  - Eliminada la exposición del campo interno `reason` de `cabin_closures` en tooltips y mensajes de error públicos de `BookingForm.tsx` y `CheckoutForm.tsx`, mostrando únicamente `"No disponible"`.

## [2.6.0] - 2026-11-24

### Operaciones Integrales, Historial de Pagos Separado y Reserva Manual de Recinto Completo (v2.6.0)

- **Modal Unificado de Reservas Manuales en PMS (`src/app/admin/reservas/page.tsx`):**
  - Alternador superior Stitch UI entre **Cabaña Individual** y **Recinto Completo (Evento 8h)**.
  - **Calendario Interactivo de Disponibilidad (`renderVenueCalendarAdmin`):** Muestra días ocupados tachados en rojo (`⛔ Ocupado`) antes de seleccionar fecha, sincronizando la selección con el formulario.
  - **Horarios Estándar y Avisos Visuales:** Botones de acceso rápido (`10:00 a 18:00`, `11:00 a 19:00`, `12:00 a 20:00`) y alertas visuales no bloqueantes si la duración difiere de 8 horas o supera las 20:00 hrs.
  - **Abonos Flexibles y Reactividad por Estado:** Soporte real para abonos de `$0`, `50%`, `100%` o montos personalizados sin forzar el 50% por defecto (`Number(val ?? 0)`). Al elegir estado **Aprobada (Enviar link de pago al cliente)**, el bloque de pagos se adapta y despacha el correo oficial `'approved'` con el enlace de Mercado Pago.
- **Historial de Pagos Separado (`event_payments`) y Cobro de Saldo:**
  - Creación de la tabla `event_payments` en PostgreSQL ([schema_venue_operations_and_payments.sql](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/database/history/schema_venue_operations_and_payments.sql)) con trigger `trg_sync_event_payments_total` para mantener sincronizado `event_quotes.deposit_paid`, migración automática de abonos históricos y auditoría nativa.
  - Integración idempotente en `/api/mercadopago/webhook` y `/api/mercadopago/sync` para registrar pagos online de eventos en `event_payments`.
  - Habilitación del botón **`💵 Cobrar Saldo ($X)`** en `AdminEventQuotes.tsx` incluso para eventos en estado `Confirmada` mientras exista saldo pendiente, conservando cada cuota como registro independiente.
- **Ciclo Operativo Check-in, Finalizado y Edición Integral (`AdminEventQuotes.tsx`):**
  - **Botón `✏️ Editar`:** Modal completo para modificar fecha, horario, organizador, asistentes, recálculo automático de tramos, montos, estado y notas, sincronizando bloqueos en `cabin_closures`.
  - **Botón `🔑 Check-in (Iniciar Uso)`:** Registra el ingreso del grupo validando que el saldo esté en `$0` (con opción de autorización excepcional documentada).
  - **Botón `🏁 Finalizar (Entrega)`:** Cierre de jornada con checklist de recepción de instalaciones y observaciones de entrega (`operational_status = 'Finalizado'`).
- **Correcciones Críticas de Correos y Triggers PostgreSQL:**
  - Humanización de asuntos y plantillas en [send-event-emails.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/lib/send-event-emails.tsx) y [EventQuoteTemplates.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/components/emails/EventQuoteTemplates.tsx) reflejando fielmente abonos `$0` y saldos reales.
  - Corrección del trigger `trg_sync_event_quote_closure` a `BEFORE UPDATE` ([fix_trigger_event_quotes.sql](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/database/history/fix_trigger_event_quotes.sql)) resolviendo el error de concurrencia MVCC al cancelar eventos confirmados.

## [2.5.1] - 2026-11-22

### Humanización y Lenguaje Natural en Auditoría (v2.5.1)

- **Traducción a Lenguaje Natural de Tramos de Recinto y Aforo (`src/app/admin/auditoria/page.tsx`):**
  - Eliminación total del volcado de código JSON crudo en la bitácora de auditoría al modificar los tramos tarifarios del Arriendo de Recinto Completo (`venue_pricing_tiers`).
  - Parseo automático inteligente que genera un resumen ejecutivo claro para usuarios no técnicos: cantidad de tramos, alcance de asistentes mín/máx y rango de precios formateado en moneda local (`$190.000 a $400.000`).
  - Formato de lenguaje natural con unidades de negocio para aforo máximo (`venue_max_capacity: 150 personas`), tarifa eléctrica de inflable (`venue_bouncy_castle_fee: $5.000 CLP`) y porcentaje de abono (`venue_deposit_percentage: 50%`).
- **Soporte Completo de Cotizaciones de Eventos Diurnos (`event_quotes`):**
  - Implementación de explicaciones amigables en lenguaje natural para creaciones, confirmaciones y rechazos de cotizaciones de recinto con fecha, cliente y montos.
  - Inclusión de la opción `event_quotes (Cotizaciones de Recinto)` en el menú desplegable de filtros por tabla de la bitácora.
- **Formateo Limpio en la Tabla Comparativa de Diferencias (Diff):**
  - Inyección de etiquetas de campo legibles en español en `FIELD_LABELS` y chips visuales Stitch UI amigables en `formatFieldValue`.
- **Actualización Documental:**
  - Sincronización del manual de usuario [documentacion/usuario/11-bitacora-auditoria.md](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/usuario/11-bitacora-auditoria.md) con los nuevos eventos y filtros.

## [2.5.0] - 2026-11-21

### Estandarización Documental EGM (Fase 4: Sincronización Integral v2.5.0)

- **Alineación Fidedigna de Documentación Técnica:**
  - Actualización de [documentacion/tecnica/07-sistema-recinto-completo.md](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/tecnica/07-sistema-recinto-completo.md) reflejando el motor de tramos dinámicos en base de datos (`settings.venue_pricing_tiers`), cálculo autoritativo en servidor PostgreSQL y la política de supresión de adicionales en recinto.
- **Actualización de Manuales Operativos de Usuario:**
  - Refactorización de [documentacion/usuario/06-arriendo-recinto-completo.md](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/usuario/06-arriendo-recinto-completo.md) con el tarifario por tramos fijos, aforo máximo y notas de operación vigentes.
  - Creación del manual oficial [documentacion/usuario/14-configuraciones-globales.md](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/usuario/14-configuraciones-globales.md) documentando la autogestión de parámetros de empresa y el editor interactivo de tramos de recinto con auto-encadenamiento sin gaps (`rechainTiers`).
  - Actualización del manual [documentacion/usuario/09-canales-venta-externos.md](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/usuario/09-canales-venta-externos.md) con la ruta oficial `/admin/canales`.
  - Sincronización del índice maestro en [documentacion/README.md](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/README.md) y [documentacion/usuario/index.md](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/usuario/index.md).

## [2.4.3] - 2026-11-21

### Responsividad Móvil y Usabilidad EGM (Fase 3: Drawer Móvil PMS, Menú Desplegable Landing y Rutas Semánticas v2.4.3)

- **Soporte Responsivo Total en PMS Admin (`src/app/admin/layout.tsx`):**
  - Implementación de drawer lateral deslizante con animación suave (`translate-x-0` / `-translate-x-full`) y backdrop difuminado en pantallas móviles (< 768px).
  - Incorporación de botón hamburguesa accesible en la cabecera del panel administrativo y botón de cierre rápido `✕` en el menú lateral.
  - Auto-cierre reactivo del drawer móvil al navegar entre rutas del panel PMS (`useEffect` dependiente de `pathname`).
  - Adaptación de espaciado dinámico en el contenedor principal (`p-4 sm:p-6 md:p-8`), erradicando el desbordamiento horizontal en pantallas táctiles.
- **Menú Móvil Interactivo en Landing Pública (`LandingNavbar.tsx`):**
  - Creación del componente de navegación `LandingNavbar.tsx` con menú hamburguesa animado en smartphones.
  - Menú desplegable móvil que expone con 1 clic accesos a: Cabañas (`#cabins`), Recinto Completo (8h) con badge destacado (`/recinto-completo`), Galería (`#gallery`), Ubicación (`#location-social`), Preguntas Frecuentes (`#faq`), Reglamento (`/reglamento`), Consulta de Reserva (`/reserva`) y Acceso Admin (`/admin`).
- **Estandarización Semántica de Rutas en PMS (`/admin/canales`):**
  - Creación de la ruta dedicada [src/app/admin/canales/page.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/admin/canales/page.tsx) para la gestión de plataformas externas (OTAs) y comisiones de canales de venta.
  - Redirección automática transparente en `/admin/configuracion` hacia `/admin/canales`, erradicando la ambigüedad con `/admin/configuraciones`.

## [2.4.2] - 2026-11-21

### Orden Estructural y Saneamiento EGM (Fase 2: Purga de Residuos, Consolidación SQL y Limpieza de Assets v2.4.2)

- **Centralización y Orden de la Raíz del Proyecto:**
  - Migración y organización de 20 scripts SQL dispersos en la raíz hacia la carpeta dedicada [database/history/](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/database/history).
  - Eliminación definitiva del archivo vacío `esquema_produccion.sql` (0 bytes).
  - Reubicación de scripts utilitarios sueltos (`download-logo.js` y `verify-rls.js`) dentro del directorio oficial [scripts/](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/scripts).
- **Limpieza de Assets Residuales en `public/`:**
  - Purgados 5 íconos SVG obsoletos heredados de la plantilla por defecto de Next.js (`file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`).
  - Eliminación de 4 imágenes mockups preliminares no referenciadas en `public/gallery/` (`dormitorio_new.png`, `hero_new.png`, `interior_new.png`, `lounge_new.png`).
- **Saneamiento Documental en `/documentacion/usuario`:**
  - Purgados 8 archivos Markdown duplicados y obsoletos (`auditoria.md`, `cabanas.md`, `canales-venta.md`, `configuraciones-globales.md`, `dashboard.md`, `login.md`, `reservas.md`, `usuarios.md`), dejando exclusivamente la serie oficial estandarizada y numerada del `01` al `13` más `index.md`.
- **Eliminación de Directorios Vacíos:**
  - Eliminada la carpeta huérfana vacía `src/components/layout`.

## [2.4.1] - 2026-11-21

### Seguridad y Blindaje EGM (Fase 1: Protección de Endpoints, RLS y Homologación de Pasarelas v2.4.1)

- **Neutralización de Escalada de Privilegios a Administrador:**
  - Supresión definitiva del auto-upsert incondicional a `role: 'admin'` en `/api/admin/users`. Únicamente perfiles existentes y verificados con rol administrador pueden invocar acciones de gestión de usuarios en el PMS.
  - Endurecimiento de `isStaffOrAdmin()` en `src/lib/server-auth.ts`: la tolerancia para cuentas sin perfil queda restringida exclusivamente al entorno local (`NODE_ENV === 'development'`), bloqueando cualquier acceso de este tipo en producción.
- **Blindaje de Endpoint de Correos de Recinto (`/api/send-event-quote-email`):**
  - Implementación de control de acceso RBAC exigiendo `isStaffOrAdmin()` para las acciones `approved` y `confirmed` (rechazo `401 Unauthorized` ante llamadas no autenticadas).
  - Validación defensiva de formato UUID estricto sobre `quoteId` y lista blanca de acciones permitidas (`created`, `approved`, `confirmed`), respondiendo `400 Bad Request` ante parámetros maliciosos.
- **Saneamiento y Robustez en Sincronización de Mercado Pago (`/api/mercadopago/sync`):**
  - Blindaje con `isStaffOrAdmin()` para evitar ejecuciones externas desautorizadas.
  - Soporte nativo para pagos de arriendo de recinto (`EVENT__quoteId__amount`), acreditando el depósito en `event_quotes` y disparando la notificación formal por correo sin interferir con la tabla `bookings`.
- **Homologación de Dominios y URLs Base de Retorno:**
  - Estandarización de dominios hacia `process.env.NEXT_PUBLIC_SITE_URL || 'https://ranchocarmelitas.com'` en `create-preference` y `event-preference`, eliminando fallbacks obsoletos con puertos locales en desuso (`3005`).
- **Actualización de Versión Oficial en `package.json`:**
  - Sincronización de versión a `2.4.1` cerrando la brecha histórica con la documentación.

## [2.4.0] - 2026-11-21

### Añadido / Optimizado (Tarifas Fijas por Tramo de Recinto, Supresión de Adicionales y Coordinación con Administración v2.4.0)

- **Alineación Comercial de Recinto Completo (8 Horas):**
  - **Supresión de Cobro por Adicional en Recinto:** Eliminación definitiva del concepto de persona adicional exclusivamente para el Arriendo de Recinto Completo, manteniendo 100% inalterada la política de huéspedes adicionales en las cabañas.
  - **Editor Simplificado de Tramos en `/admin/configuraciones`:** Remoción de los campos obsoletos de personas base, máximos adicionales y recargos unitarios. La interfaz ahora opera bajo una tabla minimalista de tramos puros: `Nombre del Plan / Tramo`, `Desde (pers.)` (auto-calculado), `Hasta (pers.)` (editable) y `Tarifa Fija del Tramo ($)`.
  - **Auto-Encadenamiento Robusto (`rechainTiers`):** Al editar el tope de personas de cualquier tramo, el siguiente tramo se actualiza de forma automática a `Hasta + 1`, fijando `extra_guest_fee = 0` para mantener total compatibilidad matemática y financiera.
  - **Cotizador en Línea (`VenueQuoteForm.tsx`):**
    - Las tarjetas de planes en el Paso 1 señalan explícitamente: `Adicionales: Coordinar con administración`.
    - El desglose financiero en vivo calcula directamente `Tarifa Fija del Plan + Inflable (opcional)`, suprimiendo de raíz cualquier línea o recargo por persona extra.
    - El campo *"Comentarios o requerimientos adicionales (Opcional)"* actualizó su placeholder de ejemplo a: `¿Tienen personas adicionales por coordinar con administración?, ¿traerán carritos de comida, animación o alguna consulta sobre el quincho?` con ampliación a `rows={3}` para máxima legibilidad.
  - **Script SQL Resiliente:** Creación de `schema_venue_tramos_sin_adicionales.sql` para actualizar la RPC autoritativa `create_public_event_quote` con montos fijos por tramo.

## [2.3.0] - 2026-11-21

### Añadido / Optimizado (Cotizador Dinámico de Recinto, Rediseño Visual Hero Full-Width y Control Granular de Asistentes v2.3.0)

- **Fase 4 (Motor de Cotización Dinámico de Recinto en `/recinto-completo#cotizador`):**
  - **Inyección SSR Inmediata desde Base de Datos:** Transformación de `/recinto-completo/page.tsx` en Server Component que consulta directamente `venue_pricing_tiers`, `venue_bouncy_castle_fee`, `venue_deposit_percentage`, `venue_max_capacity` y `whatsapp_number` desde la tabla `settings`, suministrándolos como props iniciales al cliente para erradicar el parpadeo de datos por defecto.
  - **Rediseño Hero a Ancho Completo (Full-Width Plan Selector):** Reestructuración de la jerarquía visual en `VenueQuoteForm.tsx` elevando la selección de planes a **Paso 1 a 12 columnas (ancho completo)**. Cada tarjeta ahora dispone de ~280px libres, erradicando el truncamiento de textos ("PA...") y luciendo tipografía generosa, precios base destacados ($190.000, $200.000, $250.000), aforos base incluidos y botones interactivos `✓ Plan Seleccionado` / `Elegir este Plan`.
  - **Detalle Granular de Asistentes:** Especificación detallada de participantes con contadores independientes para Adultos (coordinadores/profesores/apoderados), Niños de 3 a 17 años y Bebés menores de 3 años con exención total de cobro.
  - **Bloqueo Inteligente y Canal de Eventos Masivos:** Detección de aforo superior al límite físico configurado (`isOverCapacity`), deshabilitando de forma preventiva el botón de cotización ordinario y desplegando un enlace directo prellenado a WhatsApp para coordinar requerimientos corporativos o eventos especiales a medida.
  - **Integración Transaccional Zero-Trust:** Conexión segura con la RPC autoritativa en PostgreSQL `create_public_event_quote` y disparo en segundo plano de notificaciones por correo vía `/api/send-event-quote-email`.

## [2.2.0] - 2026-11-21

### Añadido / Optimizado (Editor de Tramos Dinámicos, Máx. Adicionales y Alerta Reactiva de Aforo en Admin v2.2.0)

- **Fase 3 (Editor de Tramos Extensibles y Parametrización en `/admin/configuraciones`):**
  - **Modelo Intuitivo por Tramo:** Configuración por tramos dinámicos mediante Personas Base (`included_guests`), Precio Base (`base_price`), Máximo de Adicionales Permitidos (`max_extra_guests`), y Valor por Adicional (`extra_guest_fee`).
  - **Auto-Encadenamiento Continuo (`rechainTiers`):** Cálculo reactivo y automático de aforo por tramo (`min_guests` a `max_guests`) que previene de raíz solapamientos o vacíos tarifarios sin requerir cálculos manuales por parte del administrador.
  - **Banner Reactivo y Protección de Aforo Máximo:** Detección de incoherencias en tiempo real entre el Aforo Máximo Físico del Recinto y el alcance de los tramos configurados. Incluye botón interactivo de 1 clic (`Alinear Aforo a X pers.`) y bloqueo preventivo de guardado ante inconsistencias.
  - **Gestión Dinámica de Rangos:** Botón `➕ Agregar Nuevo Rango` para añadir tramos contiguos ilimitados, eliminación con `✕` y botón de restablecimiento rápido a los 2 tramos oficiales recomendados (1 a 29 pers. / 30 a 70 pers.).
  - **Persistencia Atómica en Supabase:** Almacenamiento seguro en `settings.venue_pricing_tiers`, `venue_bouncy_castle_fee`, `venue_deposit_percentage` y `venue_max_capacity`, manteniendo 100% de compatibilidad con la RPC Zero-Trust `create_public_event_quote`.

## [2.1.0] - 2026-11-21

### Añadido / Optimizado (Arriendo de Recinto Completo 8h: Fotos Dinámicas, Pestañas en Landing y Blindaje Zero-Trust v2.1.0)

- **Fase 1 (Seguridad y Base de Datos):**
  - Columna `category TEXT DEFAULT 'general'` en la tabla `landing_gallery` para segregar fotos de cabañas (`general`) de eventos (`recinto`).
  - Sembrado e inicialización de parámetros en la tabla `settings`: `venue_pricing_tiers`, `venue_bouncy_castle_fee`, `venue_deposit_percentage` y `venue_max_capacity`.
  - Triggers antiruido para `settings` y `landing_gallery` hacia `audit_logs` con condición `WHEN (OLD.* IS DISTINCT FROM NEW.*)`, garantizando cero registros duplicados en guardados masivos.
  - Función RPC `create_public_event_quote` blindada con modelo **Zero-Trust Client**: cálculo y validación autoritativa de precios en PostgreSQL, impidiendo inyección de montos fraudulentos desde el cliente.
- **Fase 2 (Rediseño Modular de `/admin/landing` y Galería de Recinto):**
  - Implementación de la barra superior de navegación por pestañas en `/admin/landing` estilo `/admin/reservas`: `🌌 Hero & Portada`, `🖼️ Galería Portada`, `🎉 Galería Recinto (8h)`, `📋 Textos & Reglas`, `👥 Equipo`, `📍 Contacto & Ubicación`, eliminando por completo el scroll vertical excesivo.
  - Montaje persistente de formularios con CSS `hidden` para evitar la pérdida silenciosa de datos no guardados al alternar entre pestañas.
  - Módulo de subida de fotos de recinto a `landing/recinto/`, reordenamiento con flechas ▲▼, edición de títulos y eliminación con purga limpia en Supabase Storage (sanitización de query strings).
  - Integración dinámica de fotos en la sección "Instalaciones Reales" y Hero de `/recinto-completo` con fallback defensivo elegante.
- **Mailing y Excepciones:**
  - Envío automático de confirmaciones por correo en reservas manuales y supresión de alertas de conflicto para excepciones conversadas en fechas de eventos.

## [2.0.0] - 2026-11-17

### Añadido / Transformación Mayor (Sistema de Arriendo de Recinto Completo, Auditoría Forense EGM y Reconstrucción Documental 360° v2.0.0)

- **Módulo Integral de Arriendo de Recinto Completo (Eventos Diurnos):**
  - Modelo de negocio para eventos diurnos (8 horas) con uso exclusivo de las 4 cabañas y áreas comunes (piscina, quincho, áreas verdes).
  - Cotizador y checkout dedicado (`/recinto-completo`, `/recinto-completo/cotizar`, `/recinto-completo/checkout`, `/recinto-completo/pago`).
  - Lógica de precios por tramos de asistentes: Tramo 1 (hasta 40 personas: $450.000), Tramo 2 (hasta 60 personas: $650.000), personas adicionales ($10.000/persona hasta 100 personas máx.), inflables ($40.000) y exención total para menores de 3 años.
  - Gestión operativa en PMS (`/admin/recinto-completo`) con estados (`solicitada`, `aprobada`, `rechazada`, `confirmada`), registro de pagos y bloqueo automático total de todas las cabañas en `cabin_closures` al confirmarse el evento.
  - Sistema de cotización con expiración a 48h y notificaciones multicanal (correo y WhatsApp).
- **Reconstrucción Integral de la Biblioteca Documental (`/documentacion`):**
  - **Portal Maestro y Glosario:** Creación de [`documentacion/README.md`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/README.md) con mapa interactivo y glosario terminológico.
  - **Documentación Técnica (8 Runbooks Exhaustivos):** Arquitectura, Modelo de Datos y ER, Seguridad RLS y Auth, APIs y Route Handlers, Pasarela Mercado Pago, Sistema Mailing Resend, Sistema Recinto Completo e Infraestructura/DevOps.
  - **Manual de Usuario y Operativo PMS (14 Guías Detalladas):** Cubriendo todos los roles y módulos del PMS (Dashboard, Cabañas, Cierres, Reservas, Recinto Completo, Housekeeping, Contabilidad/SII, Canales, Equipo, Auditoría, Landing, Desarrollo y Acceso).
  - **Auditoría Forense EGM:** Informe de 20 inconsistencias detectadas con plan de acción priorizado en 5 fases (`documentacion/auditoria-egm/`).

## [1.9.0] - 2026-10-25

### Añadido / Blindaje de Seguridad (Suite Integral de Blindaje RLS, Privacidad de Datos y Accesibilidad v1.9.0)

- **Blindaje Total de Row Level Security (RLS) en Supabase:**
  - Revocación del acceso permisivo público (`USING true`) en la tabla `bookings` para usuarios anónimos (`anon`), protegiendo RUT, pasaportes, teléfonos, patentes y registros contables de extracciones indebidas.
  - Implementación de funciones RPC con `SECURITY DEFINER` para operaciones públicas seguras: `get_occupied_dates`, `check_dates_overlap` y `create_public_booking` (con conversión estricta a `integer[]` para edades de niños).
- **Protección de Endpoints de Correo (Next.js App Router & Resend):**
  - Autenticación administrativa mandatoria (`isStaffOrAdmin()`) en `/api/send-cancelation` y `/api/send-checkout-thankyou`.
  - Verificación estricta de propiedad y existencia de reserva en `/api/send-confirmation` y `/api/send-payment-confirmation`.
- **Marco Legal y Cumplimiento de Privacidad (Ley N° 19.628):**
  - Portal institucional `/privacidad` con directrices de tratamiento, finalidad exclusiva y seguridad de datos.
  - Checkbox legal obligatorio en checkout vinculado a políticas y reglamento.
- **Accesibilidad Web (WCAG 2.1):**
  - Incorporación de atributos `aria-label` descriptivos y navegación por teclado en el selector de fechas de `BookingForm.tsx`.

## [1.8.1] - 2026-10-11

### Añadido / Mejorado (Fotografía Real para Portada Open Graph, Redes Sociales y Galería v1.8.1)

- **Fotografía Real Panorámica de Portada Social (Meta / Open Graph):** Sustitución de la imagen vertical previa por una fotografía real panorámica de alta resolución de la piscina con familias y cabañas de fondo (`public/og-image.jpg` y `public/og-image.png`). Optimizada para el ratio estándar 1.91:1 (1200x630 px) requerido por Meta (Facebook, WhatsApp e Instagram) y Twitter/X, asegurando una vista previa horizontal completa en lugar de tarjetas verticales recortadas.
- **Busting de Caché de CDN de Redes Sociales:** Actualización de la ruta de imagen en `src/app/layout.tsx` a `/og-image.jpg` para invalidar de inmediato la caché perimetral previa de los servidores de Meta y acelerar la visualización del nuevo banner sin esperas de expiración.
- **Integración de Nuevas Vistas en Galería y Portada Principal:** Incorporación de las nuevas fotografías en alta resolución para el carrusel y galería del complejo (`public/gallery/piscina_principal.jpg`, `public/gallery/areas_verdes.jpg` y `public/gallery/jardin.jpg`), y configuración como fallback prioritario en el Hero banner en `src/app/page.tsx`.

## [1.8.0] - 2026-10-09

### Añadido / Optimizado (Suite Integral de Optimización SEO, Redes Sociales Meta/Open Graph, Rendimiento LCP, Datos Estructurados JSON-LD y 404 Personalizado v1.8.0)

- **Open Graph y Twitter Cards Oficiales:** Configuración completa en `src/app/layout.tsx` con metadatos enriquecidos y tarjeta de portada oficial en alta resolución (`/og-image.png` en 1200x630 px) para generar vistas previas atractivas y profesionales en WhatsApp, Instagram, Facebook y Twitter/X.
- **Indexación con Sitemap Dinámico y Robots.txt:**
  - Creación de `src/app/sitemap.ts` que genera dinámicamente `sitemap.xml` integrando las rutas principales y consultando en tiempo real las cabañas activas desde Supabase (`/cabins/[id]`).
  - Creación de `src/app/robots.ts` que expone `robots.txt` permitiendo el rastreo de páginas públicas y protegiendo de la indexación las rutas privadas `/admin` y `/api`.
- **URL Canónica y MetadataBase Global:** Configuración de `metadataBase: new URL('https://ranchocarmelitas.com')` y `alternates: { canonical: '/' }` en el layout raíz para consolidar la autoridad de dominio y eliminar alertas de contenido duplicado.
- **Datos Estructurados Schema.org (JSON-LD):**
  - **LodgingBusiness:** Inyección de esquema en `layout.tsx` con geolocalización en Pullally (Papudo), teléfono, email, rango de precios, horarios de check-in (15:00-21:00) y check-out (12:00), amenidades (piscina, estacionamiento, aire acondicionado) y enlaces a redes sociales para Google Maps y Google Rich Results.
  - **FAQPage:** Integración de bloque de preguntas frecuentes en la landing page con esquema estructurado para activar preguntas desplegables en los resultados de Google.
- **Aceleración LCP del Hero Banner (Largest Contentful Paint):** Reemplazo del background-image CSS en el Hero de `src/app/page.tsx` por el componente nativo de Next.js `<Image fill priority />`, reduciendo el tiempo de Largest Contentful Paint (LCP) de 4.37 segundos a menos de 1.5 segundos. Habilitación de formatos modernos AVIF y WebP en `next.config.ts`.
- **Página 404 Personalizada Branded (`not-found.tsx`):** Creación de plantilla institucional con la identidad de Rancho Carmelitas (acento `#11d442`, botones de rescate hacia Inicio, Cabañas, Mi Reserva y Reglamento).
- **Protección de Correo contra Spam Scrapers:** Ofuscación del email de contacto en `SocialSection.tsx` para evitar que bots cosechadores de correo extraigan la dirección en texto plano.
- **Metadatos SEO Dinámicos en Cabañas y Subpáginas:** Función `generateMetadata` en `/cabins/[id]` con títulos, descripciones y fotos Open Graph individuales de cada cabaña, además de layouts dedicados para `/reglamento` y `/reserva`.

### Añadido / Mejorado (Saneamiento Defensivo y Renderizado Condicional de la Sección Nuestro Equipo v1.7.6)

- **Desacoplamiento Total de Datos Dummy en "Nuestro Equipo":** Se eliminaron de raíz los integrantes ficticios hardcodeados con fotografías de stock de Unsplash en la portada principal (`src/app/page.tsx`). La fuente de verdad ahora depende exclusivamente de los registros que el administrador gestione en Supabase (`landing_team`).
- **Renderizado Condicional Estricto (Cero Secciones en Blanco):** En [`TeamSection.tsx`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/components/ui/TeamSection.tsx) y en `page.tsx`, si la tabla `landing_team` está vacía o no tiene integrantes válidos, el componente retorna `null` y no renderiza nada en el DOM. Esto previene completamente que la página muestre títulos huérfanos, marcos vacíos o secciones en blanco.
- **Navegación Dinámica en Portada:** El enlace "Equipo" en el navbar superior solo se dibuja si existen integrantes registrados en el equipo, manteniendo la barra limpia y coherente.
- **Script de Mantenimiento (`scripts/clear_landing_team.mjs`):** Script independiente para depurar y vaciar registros de prueba en la tabla `landing_team` de Supabase sin dependencias externas.

## [1.7.5] - 2026-10-09

### Añadido / Mejorado (Gestión de Fechas Parciales de Adicionales, Tarifa con Piso Mínimo de $10.000 y Módulo de Reglamento v1.7.5)

- **Gestión de Fechas Exactas para Huéspedes Adicionales en PMS (`/admin/reservas`):**
  - Implementación del selector de estadía en edición y creación manual: `🗓️ Estadía Completa` vs `🌙 Días Posteriores / Noches Parciales`.
  - Controles de fecha dedicados para **Llegada Adicional** (`extra_check_in`) y **Salida Adicional** (`extra_check_out`), acotados reactivamente al rango de la reserva (`min` y `max`).
  - Cálculo dinámico e instantáneo de noches pernoctadas y del valor proporcional total.
  - Generación automática de glosas enriquecidas en notas administrativas (`admin_notes`): `[Adicionales: X pers. del YYYY-MM-DD al YYYY-MM-DD (Z noches parciales) x $W/noche = $Total]`.
- **Fórmula de Cobro de Adicionales con Piso Mínimo de $10.000 CLP / noche:**
  - Garantía de piso mínimo de $10.000 por persona por noche en todo el flujo de cotización: `BookingForm`, detalle de cabañas, checkout y panel de administración.
  - Guía pedagógica interactiva para el recepcionista con desglose de capacidad base, valor por persona, recargo porcentual y botón directo de 1 clic `✨ Aplicar Tarifa Sugerida`.
- **Módulo Oficial de Reglamento y Convivencia Sincronizado con Cartelería:**
  - Nueva página pública `/reglamento` con filtros dinámicos (General y Piscina) y botón de impresión en PDF.
  - Sincronización fiel de normas: prohibición absoluta de mascotas, check-out a las 12:00 hrs, no música ni parlantes en áreas comunes y adicionales coordinados desde $10.000.
  - Validación obligatoria y contextualizada en checkout con scroll inteligente y diferenciación estricta frente a errores de ocupación.

## [1.7.3] - 2026-09-27

### Añadido / Mejorado (Unificación Cromática de Calendario y Tabla de Reservas, Soporte de Abonos y Filtro de Canceladas v1.7.3)

- **Cálculo Financiero Real en Calendario del Dashboard (`/admin`):** Se integró la consulta relacional de `booking_payments` y la suma acumulada de abonos (`getBookingTotalAbonado`). Ahora las reservas con abono del 50% (como las de Fernando Fernández, John Vega y Olga Virginia) se pintan con su color oficial **Verde 🟢 (Abonada 50%)**, y las pagadas al 100% con **Azul 🔵 (Totalmente Pagada)**, resolviendo de raíz el Bug #6 reportado por administración.
- **Armonización Completa en la Tabla de Reservas (`/admin/reservas`):** La columna de Estado en la tabla principal ahora distingue con precisión:
  - `🟢 Confirmada (Abonada)` para reservas con abono parcial.
  - `🔵 Confirmada (Pagada)` para reservas con 100% liquidado.
  - `🟠 Confirmada (Sin Abono)` para reservas sin pagos registrados.
  - `🟡 Pendiente`, `🔑 En Cabaña (Check-In)`, `👋 Completada (Check-Out)` y `🔴 Cancelada`.
- **Exclusión de Reservas Canceladas en "Próximas Llegadas Inminentes":** El widget de llegadas inminentes del Dashboard ahora filtra estrictamente con `b.status !== 'Cancelada'`, garantizando que las reservas canceladas no ocupen cupos ni generen falsas alarmas operativas al equipo de recepción.

## [1.7.2] - 2026-09-27

### Añadido / Mejorado (Sincronización Idempotente Silenciosa y Blindaje Defensivo de Cancelaciones v1.7.2)

- **Sincronización Idempotente Silenciosa (`/api/mercadopago/sync`):** Si un pago online ya fue procesado y existe en `booking_payments`, la sincronización salta inmediatamente la transacción sin ejecutar consultas `UPDATE` redundantes sobre `bookings`. Esto erradica por completo la generación de registros clones o repetidos en la Bitácora (`audit_logs`) al cargar la página de reservas.
- **Blindaje Estricto de Cancelaciones:** Tanto la ruta de sincronización periódica (`/api/mercadopago/sync`) como el Webhook en tiempo real (`/api/mercadopago/webhook`) validan el estado actual de la reserva antes de actualizarla. Si la reserva tiene estado `'Cancelada'`, el sistema **jamás** la reactiva ni la devuelve a `'Confirmada'`, protegiendo de forma irrevocable la decisión operativa de los administradores.
- **Cero Ruido en Auditoría:** Los disparadores de base de datos en PostgreSQL ahora sólo se activan cuando realmente entra dinero nuevo o cambia una condición operativa real, garantizando una bitácora limpia, sobria y concisa.

## [1.7.1] - 2026-09-27

### Añadido / Mejorado (Clarificación y Reconstrucción Histórica de la Bitácora de Auditoría y Cancelaciones v1.7.1)

- **Reconstrucción y Visibilidad Total de Estados en Auditoría (`/admin/auditoria`):** Eliminación de la regla que excluía `status` del comparador de diferencias (`renderDataDiff`), permitiendo visualizar de inmediato y de forma retroactiva todos los cambios históricos de estado (`Confirmada`, `Cancelada`, `Pendiente`, `Check-in`, etc.).
- **Desglose Amigable con Formateo Visual:** Diccionario semántico de etiquetas en español (`FIELD_LABELS`) y formateo inteligente de valores: badges visuales en rojo para `Cancelada`, verde para `Confirmada`, valores en pesos chilenos (`$XX.XXX`) para montos y precios, y explicación clara cuando una operación corresponde a sincronización o validación sin alteración de datos.
- **Explicaciones en Lenguaje Natural de Alto Nivel:** El generador de la línea de tiempo ahora detalla explícitamente cancelaciones (con liberación de fechas), confirmaciones con monto de abono, actualizaciones de montos, cambios de fechas de estadía y sincronizaciones de pasarela online en lugar de textos genéricos.
- **Soporte y Filtro para Abonos y Pagos (`booking_payments`):** Incorporación de la tabla `booking_payments` tanto en las explicaciones narrativas de auditoría como en el selector desplegable de filtros por tabla/módulo.
- **Registro de Motivo de Cancelación en PMS (`/admin/reservas`):** Al cancelar una reserva con el botón papelera (`🗑️`), se almacena automáticamente el motivo específico seleccionado en el modal dentro de `admin_notes` con timestamp para auditoría interna.

## [1.7.0] - 2026-09-26

### Añadido / Mejorado (Integración Oficial de Mercado Pago Producción, Reconciliación Automática y Pasarela Online v1.7.0)

- **Credenciales Oficiales de Producción de Mercado Pago:** Configuración e integración segura de las llaves productivas de Mercado Pago (`MERCADOPAGO_ACCESS_TOKEN` y `NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY`), protegidas en variables de entorno sin exposición en el código fuente.
- **Redirección Directa a Checkout Pro:** Los pagos de abono inicial (50%) en checkout y de liquidación de saldo (50%) en el Portal del Huésped se dirigen directamente a la pasarela oficial segura de Mercado Pago en Chile (`init_point`), admitiendo tarjetas de débito (Redcompra), crédito (con cuotas) y Webpay.
- **Eliminación Total de Simulaciones y Mocks QA:** Remoción de los selectores de simulación (`Mock Aprobado`, `Mock Rechazado`, etc.) y de retardos artificiales, garantizando que el flujo opere 100% en vivo y con transacciones reales.
- **Generalización y Sobriedad de Marca en UI:** Se estandarizó la interfaz para denominar el método como `💳 Pago Online (Tarjetas Débito / Crédito / Webpay)` y el botón del panel PMS como `🔄 Sincronizar Pagos Online`, evitando la sobreexposición de marcas.
- **Reconciliación Automática y Webhook IPN:** Implementación de sincronización bajo demanda (`/api/mercadopago/sync`) y webhook (`/api/mercadopago/webhook`) para acreditar abonos automáticamente en `booking_payments`, actualizar `bookings` a Confirmada y emitir el correo de comprobante al instante.

## [1.6.0] - 2026-08-14

### Añadido / Mejorado (Sistema Multicanal de Pagos, Simulador QA, Portal del Huésped y Flujo Comunicacional v1.6.0)

- **Selector Multicanal de Pagos en Checkout (`CheckoutForm.tsx`):** Tarjetas interactivas con selección de Mercado Pago (Tarjetas de crédito en cuotas, débito, Redcompra, dinero en cuenta), Transbank Webpay Plus y Transferencia Bancaria Directa para el abono del 50%.
- **Simulador Interactivo de Pasarelas (Modo QA):** Barra de pruebas para simular respuestas en tiempo real (Aprobado, Pendiente, Rechazado) con animación de modal de pasarela y persistencia automática en base de datos.
- **Rediseño de Voucher de Éxito (`/checkout/success`):** Barra de progreso financiero dinámico (50% Abono Acreditado vs. 50% Saldo Restante al Check-in), datos de cuenta bancaria y botón directo de contacto por WhatsApp al anfitrión con mensaje personalizado.
- **Portal del Huésped (`/reserva/[id]`):** Vista pública personalizada para el cliente con contador de días para el viaje, accesos GPS directos a Waze y Google Maps, desglose de cuenta corriente en tiempo real y soporte completo para las 5 modalidades de pago de saldo (Mercado Pago, Webpay, Transferencia bancaria, POS Point presencial y Efectivo).
- **Página Pública de Búsqueda de Reservas (`/reserva`):** Buscador multivariable que permite a los huéspedes consultar su portal en cualquier momento ingresando código de reserva corto de 8 dígitos, UUID completo, correo electrónico o RUT.
- **Acceso Directo en Navbar (`page.tsx`):** Botón destacado "🔍 Mi Reserva" en la barra de navegación superior de la portada principal.
- **Modalidades de Pago y Sello Humano en Panel Admin (`/admin/reservas`):** Soporte en el modal PMS para las 5 modalidades de pago y botones de 1 clic para generar mensajes directos de WhatsApp de "Bienvenida Cálida" y "Link de Cobro de Saldo Restante".

## [1.5.3] - 2026-08-14

### Añadido / Mejorado (Filtrado de Métricas del Administrador en Vercel Analytics v1.5.3)

- **Wrapper Cliente de Vercel Analytics (`VercelAnalytics.tsx`):** Creación del componente cliente [`src/components/analytics/VercelAnalytics.tsx`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/components/analytics/VercelAnalytics.tsx) que intercepta los eventos de navegación antes de ser despachados a Vercel mediante el middleware `beforeSend`.
- **Exclusión Automática de Rutas `/admin`:** Descarte completo de eventos originados en el panel de administración (`/admin`, `/admin/desarrollo`, `/admin/cabanas`, `/admin/landing`, etc.), evitando que inflen la métrica de vistas de página globales.
- **Marca de Administrador en Navegador (`rc_is_admin`):** Integración en [`src/app/admin/layout.tsx`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/admin/layout.tsx) para establecer `localStorage.setItem('rc_is_admin', 'true')` cuando el administrador accede al panel de control, y limpiarlo al cerrar sesión.
- **Exclusión de Visitas Públicas del Administrador:** El filtro `beforeSend` detecta la marca de administrador y descarta también las visitas que realice el propietario/administrador a la portada pública o fichas de cabañas mientras navega en su dispositivo personal.
- **Actualización de Layout Raíz:** Reemplazo de `<Analytics />` nativo por `<VercelAnalytics />` en [`src/app/layout.tsx`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/layout.tsx).

## [1.5.2] - 2026-08-10

### Añadido / Mejorado (Desactivación de Optimización en Vercel y Compresión de Imágenes en Cliente v1.5.2)

- **Desactivación Global de Optimización de Vercel:** Adición de la directiva `unoptimized: true` en [`next.config.ts`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/next.config.ts), lo que instruye a Next.js a servir las imágenes directamente desde las URLs públicas de Supabase, evitando por completo el procesamiento en Vercel y eliminando el límite mensual de 5,000 transformaciones.
- **Utilidad de Compresión del Lado del Cliente (Navegador):** Creación de la utilidad modular helper [`src/lib/image-compress.ts`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/lib/image-compress.ts) en React/TypeScript. Esta herramienta utiliza Canvas HTML5 nativo para redimensionar y comprimir imágenes en milisegundos de forma transparente para el administrador antes de ser enviadas al Storage de Supabase.
- **Compresión en Cabañas:** Integración en [`src/app/admin/cabanas/page.tsx`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/admin/cabanas/page.tsx) para fotos de portada y galería de cabañas, limitándolas automáticamente a un máximo de **1600px** de dimensión y una calidad JPEG de **80%** (peso reducido a ~200-300 KB).
- **Compresión en Landing Page:** Integración en [`src/app/admin/landing/page.tsx`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/admin/landing/page.tsx) para fondos Hero (máx. **1920px**), logotipos (máx. **400px**) y carrusel de momentos (máx. **1600px**) con calidad JPEG del **80%**.
- **Compresión de Comprobantes:** Integración en [`src/app/admin/reservas/page.tsx`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/admin/reservas/page.tsx) en el registro de abonos y transferencias de PMS para fotos del recibo (máx. **1000px**, calidad del **75%** para total legibilidad de textos), ignorando y preservando de manera segura archivos PDF de forma nativa.

## [1.5.1] - 2026-08-10

### Añadido / Mejorado (Parametrización de Contacto y Ubicación en Landing Page v1.5.1)

- **Parametrización Dinámica de Contacto y Ubicación:** Desacoplamiento de los textos y enlaces de la sección de contacto y localización que antes estaban en duro en el código del Home público (`SocialSection.tsx`), moviéndolos a la base de datos Supabase en la tabla `landing_settings`.
- **Campos Agregados a Base de Datos:** Se crearon las columnas `contact_address`, `contact_phone`, `contact_email`, `contact_maps_url` y `contact_location_legend` en Supabase mediante un nuevo script de migración SQL.
- **Gestión Agrupada en el Panel Administrativo:** Adición de una sección interactiva de edición en `/admin/landing` que agrupa todos los datos de contacto del Rancho (dirección física, número de WhatsApp/llamada, correo electrónico de consultas, enlace al mapa de Google Maps y leyenda de distancias/regiones al pie), permitiendo su edición y persistencia en Supabase.
- **Script SQL de Contacto:** Creación del script de migración `schema_update_landing_contact.sql` en el directorio raíz.

## [1.5.0] - 2026-08-09

### Añadido / Mejorado (Textos Autogestionables en Landing y Comentario del Desarrollador v1.5.0)

- **Desacoplamiento de Textos de Landing Page:** Migración de los textos de la página pública (títulos, descripciones y sellos de confianza) que antes estaban escritos en duro en el código JSX, centralizándolos en la tabla única `landing_settings` de Supabase.
- **Sanitización de Cabañas:** Remoción de la frase "de madera" de la descripción por defecto de las cabañas por requerimiento del propietario, dejando la descripción fluida y natural.
- **Gestor Dinámico de Reglas de Convivencia:** Implementación en el panel administrativo (`/admin/landing`) de un editor interactivo Rancho Stitch UI que permite añadir, reordenar con flechas de prioridad (`▲`/`▼`) y eliminar reglas de la lista (`rules_list` array en PostgreSQL), visualizándose inmediatamente en el Home público mediante un mapeo reactivo.
- **Campo de Explicación del Desarrollador en Roadmap:** Adición de la columna `developer_comment` en la tabla `desarrollo_ideas` y la correspondiente visualización e ingreso en el panel de Roadmap (`/admin/desarrollo`). Permite al desarrollador documentar en lenguaje no técnico el estado de la mejora, cómo se resolvió y cómo se interactúa con ella por pantalla, mostrándose en una tarjeta azul Rancho destacada al expandir el requerimiento.
- **Scripts de Migración SQL:** Creación de `schema_update_landing_texts.sql` y `schema_update_desarrollo_comment.sql` en el directorio raíz para actualizar la base de datos en Supabase.
- **Hotfix de Validación Instantánea de Disponibilidad:** Se refactorizó la lógica en `BookingForm.tsx` eliminando el estado asíncrono `isAvailable` que se calculaba en un `useEffect`. En su lugar, el solapamiento de fechas se evalúa de manera 100% sincrónica durante la fase de renderizado. Esto elimina de raíz el retardo visual (delay) y el banner de conflicto transitorio al hacer clic en las fechas del calendario, haciendo que la transición al botón "Confirmar y Reservar" sea instantánea.
- **Número de Habitaciones Parametrizable en Cabañas:** Se implementó el campo de habitaciones (`bedrooms`) en el administrador de cabañas (`/admin/cabanas`), permitiendo crearlas y editarlas con su valor real en Supabase (tabla `cabins`). En el detalle de la cabaña (`/cabins/[id]`), se consume dinámicamente este campo; si está vacío en base de datos, aplica un fallback redondeando la capacidad al entero inferior (`Math.floor(capacidad / 2)`) y despliega un badge amarillo animado Stitch UI de advertencia en el listado del administrador para incentivar su configuración.
- **Script SQL de Habitaciones:** Creación del script de migración `schema_update_cabins_bedrooms.sql` en el directorio raíz para inyectar la columna en Supabase.
- **Hotfix de Diseño Adaptable en Hero de Portada:** Se resolvió el desbordo de contenido y el recorte de los botones `Ver Disponibilidad` y `Ver Instalaciones` en resoluciones bajas o al aumentar el zoom de pantalla. Se reemplazó la altura rígida del Hero `h-[80vh] min-h-[600px]` y su recorte `overflow-hidden` por una altura mínima adaptativa `min-h-[85vh]` y relleno vertical `py-20 sm:py-24 md:py-28`, permitiendo que el contenedor del banner crezca de manera fluida y adaptativa según la extensión de la descripción.
- **Corrección de Mapeo de Habitaciones en Catálogo Público:** Se actualizó la renderización de `CabinCard` en el listado del Home para usar la propiedad de base de datos `cabin.bedrooms` y aplicar el fallback `Math.floor` en lugar de una fórmula de redondeo hacia arriba estática que creaba discrepancias con el detalle.

## [1.4.9] - 2026-08-06

### Añadido / Mejorado (Módulo de Desarrollo, Mejoras, Evidencias Visuales de Bugs y Auditoría v1.4.9)

- **Módulo de Desarrollo y Roadmap con Drag & Drop:** Creación de una pantalla dedicada de administración en [page.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/admin/desarrollo/page.tsx) para listar propuestas de mejora y reportes de fallas ordenados por prioridad consecutiva. El orden se modifica interactivamente arrastrando y soltando las tarjetas (HTML5 drag & drop nativo sin librerías externas), lo que gatilla un `upsert` masivo reactivo en Supabase.
- **Soporte de Evidencias Multimedia y Pegado Rápido (Ctrl+V):** El formulario de creación permite adjuntar explicaciones en texto y añadir múltiples imágenes de soporte mediante input clásico, arrastrado (dropzone) o pegado directo desde el portapapeles (`Ctrl+V`) para una captura ultra veloz de fallas. Los archivos se suben al bucket `cabin-images` dentro del directorio `/bugs/`.
- **Control de Completado y Fecha de Finalización:** Inclusión de un checkbox interactivo por tarjeta para marcar las tareas como resueltas. Al completarse, se registra la hora en `completed_at`, la tarjeta se difumina suavemente y el título se tacha. Se inyectó también un badge de estado con la fecha de finalización.
- **Auditoría Trace Trail en Lenguaje Natural:** Se actualizó la bitácora de auditoría in-app en [page.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/admin/auditoria/page.tsx) para traducir los logs de `desarrollo_ideas` a español en lenguaje natural, identificando de manera descriptiva qué administrador creó, editó, reordenó, completó o eliminó una tarea e indicando su título.
- **Estadísticas de Roadmap en Cabecera:** Adición de un tercer badge azul en el encabezado del panel de desarrollo que cuenta y actualiza en tiempo real la cantidad de soluciones completadas.
- **Actualización de Sidebar y SQL de Inicialización:** Modificación de [layout.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/admin/layout.tsx) para inyectar el enlace de navegación lateral y creación de [schema_update_desarrollo_ideas.sql](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/schema_update_desarrollo_ideas.sql) en el directorio raíz para inicializar la base de datos de producción con el trigger de auditoría histórica.

## [1.4.8] - 2026-08-05

### Corregido / Mejorado (Responsividad Global, Pautas de Gobernanza en GEMINI.md y Hotfix de Desborde Horizontal v1.4.8)

- **Corrección de Desborde Horizontal en Detalles de Cabaña:** Se inyectó la clase `min-w-0` en el contenedor principal `<div className="flex-1">` de [page.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/cabins/%5Bid%5D/page.tsx). Esto resuelve el error por el cual el scroller horizontal de fotos forzaba la expansión del contenedor flexible hacia la derecha, rompiendo los márgenes laterales del layout y generando scrollbars horizontales globales en el navegador.
- **Galería de Fotos Adaptativa Híbrida:** Rediseño del componente [CabinDetailTabs.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/components/ui/CabinDetailTabs.tsx) para dividir la galería en dos layouts controlados dinámicamente por breakpoints de Tailwind CSS:
  * *📱 Vista Móvil:* Scroller horizontal nativo con scroll por inercia (`snap-x flex gap-4 overflow-x-auto md:hidden`), ideal para desplazarse con el dedo en pantallas táctiles.
  * *💻 Vista Tablet y PC:* Grid responsivo simétrico (`hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-4`) que distribuye las imágenes con una relación de aspecto uniforme `aspect-[4/3]` (4:3) y micro-animaciones premium al pasar el cursor (`hover:scale-105 transition-transform duration-500`).
- **Gobernanza de Diseño Responsivo en GEMINI.md:** Se agregó la nueva sección de gobernanza y pautas de desarrollo responsivas obligatorias en [GEMINI.md](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/GEMINI.md). Establece los estándares estrictos de adaptabilidad para Móvil, Tablet y PC, así como las restricciones técnicas para prevenir desbordes horizontales de Flexbox y anchos estáticos en el futuro.

## [1.4.7] - 2026-07-31

### Añadido / Mejorado (Integración de Vercel Analytics para Medición de Tráfico v1.4.7)

- **Instalación de Vercel Analytics:** Se añadió el paquete oficial `@vercel/analytics` al archivo [package.json](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/package.json) para habilitar el seguimiento del tráfico.
- **Inserción del Componente de Analíticas:** Se importó e integró el componente `<Analytics />` en el RootLayout global en [layout.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/layout.tsx), lo que permite capturar visitas, procedencia y rendimiento del sitio una vez desplegado en Vercel.

## [1.4.6] - 2026-07-31

### Corregido / Mejorado (Robustecimiento de Recuperación de Contraseñas y Soporte PKCE v1.4.6)

- **Soporte PKCE y Flujo Implícito en Login:** Se actualizó la lógica de inicialización en [page.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/login/page.tsx) (`checkRecovery` dentro de `useEffect`) para soportar de forma nativa e integrada tanto el flujo moderno de PKCE (intercambiando el código `?code=...` de la URL mediante `exchangeCodeForSession` de Supabase Auth) como el flujo implícito heredado (`#access_token=...`). Esto evita la pérdida de la sesión de autenticación al redirigir al usuario tras hacer clic en su enlace de restablecimiento o invitación.
- **Prevención de Enlaces Caducados:** Se inyectó lógica en `LoginPage` para detectar de forma preventiva parámetros de error en el hash (`error=...`) que retorna Supabase cuando un enlace de recuperación de contraseña ha expirado o ya ha sido consumido (por ejemplo, por un pre-escaneo de spam en el cliente de correo del usuario). La interfaz ahora captura la descripción del error y lo muestra en color rojo en la modal de login, impidiendo que el usuario navegue a una pantalla de cambio de clave no autenticada que posteriormente fallaría con el error "Auth session missing!".
- **Corrección de Token de Service Role en Enlace de Recuperación:** Se identificó que al reenviar la recuperación de contraseña para un usuario ya confirmado (`isConfirmed`), el backend invocaba `resetPasswordForEmail` utilizando el cliente administrativo `supabaseAdminLocal` (con clave `SUPABASE_SERVICE_ROLE_KEY`). Esto causaba que Supabase emitiera erróneamente un token maestro con rol `service_role` en la URL de redirección en lugar de un token de usuario (`authenticated`), lo que hacía que `updateUser` en el frontend fallara con "Auth session missing!". Se solucionó inicializando un cliente Supabase público temporal (`supabaseAnon` con la anon key pública) para disparar el correo de recuperación en el backend de forma segura y correcta.

## [1.4.5] - 2026-06-04

### Añadido / Mejorado (Envío Automático de Correo de Agradecimiento y Despedida tras el Check-Out v1.4.5)

- **Envío Automatizado de Correo de Despedida:** Se integró en el flujo operativo del PMS el envío automático de un correo electrónico de agradecimiento y despedida al huésped en el momento exacto en que se realiza con éxito su Check-Out en el PMS.
- **Plantilla de Agradecimiento Premium:** Creación del componente `CheckoutThankYouTemplate.tsx` en [CheckoutThankYouTemplate.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/components/emails/CheckoutThankYouTemplate.tsx) con maquetación de tablas HTML para total compatibilidad y centrado perfecto en Gmail. Incluye un saludo personalizado, un mensaje cálido de agradecimiento y buenos deseos de viaje, un desglose claro de la estadía y una sección crema de Stitch UI (`#fffbeb`) que invita a compartir su experiencia o dejar su valoración en las redes sociales.
- **API Dedicada:** Implementación del endpoint `/api/send-checkout-thankyou/route.tsx` en [route.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/api/send-checkout-thankyou/route.tsx) para despachar el correo utilizando el cliente de Resend con las configuraciones institucionales de emisor.
- **Llamada Asíncrona en PMS:** Modificación en [page.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/admin/reservas/page.tsx) (`handlePmsCheckOut`) para ejecutar la petición fetch asíncrona hacia la nueva API en segundo plano, evitando añadir demoras de red en la interfaz del panel de reservas.

## [1.4.4] - 2026-06-04

### Añadido / Mejorado (Desglose de Todos los Abonos Realizados en el Correo de Confirmación v1.4.4)

- **Historial de Abonos Detallado en el Correo:** Se implementó el desglose detallado de todos los abonos o pagos individuales registrados para una reserva en el cuerpo del correo electrónico de confirmación, reemplazando el bloque estático de abono único consolidado. En su lugar, se inyecta una subtabla elegante con fondo gris suave y bordes finos que detalla el número correlativo del abono, el método de pago, la referencia de la transacción y la fecha exacta del abono formateada localmente en formato chileno.
- **Totalización y Soporte de Fallback:** Se actualizó la interfaz de props `PaymentConfirmationEmailProps` en [PaymentConfirmationTemplate.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/components/emails/PaymentConfirmationTemplate.tsx) para recibir de forma opcional el historial de pagos relacionales a través de `payments`. Si este array no es provisto (reservas legacy o sin abonos registrados), el componente aplica automáticamente un fallback al formato clásico de abono único consolidado, previniendo errores de renderizado.
- **Sincronización en la API de Confirmación:** Se configuró y validó la inyección de la propiedad `payments` en la invocación de `React.createElement` dentro de la API [route.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/api/send-payment-confirmation/route.tsx), pasándole de manera limpia la lista de abonos consultada cronológicamente de Supabase.

## [1.4.3] - 2026-06-04

### Corregido / Mejorado (Suma Acumulada de Abonos, Notificación de Abonos Posteriores y Saneamiento de Maquetación de Correos v1.4.3)

- **Cálculo de Abono Acumulado en el Frontend para Confirmación Rápida:** Se corrigió el problema por el cual al confirmar una reserva mediante el flujo rápido manual (`handleConfirmBooking`), el correo que le llegaba al cliente indicaba un abono de `$0` y saldo por pagar equivalente al total. Se modificó el frontend en `src/app/admin/reservas/page.tsx` para que calcule de manera exacta en el frontend el total de abonos acumulados (pagos previos registrados en la tabla relacional `booking_payments` más el abono que se ingresa en el momento de confirmar) y se lo envíe de forma consistente al backend en la variable `paymentAmount`.
- **Notificación Automatizada de Abonos Subsecuentes:** Se implementó una lógica de notificación por correo para abonos registrados cuando la reserva ya se encuentra en estado `'Confirmada'`. En `handleAddPmsPayment`, si la reserva ya está confirmada y se registra un abono nuevo (por ejemplo, un segundo pago), el sistema dispara el correo de confirmación de pago al cliente notificando el abono y detallando el nuevo saldo pendiente al check-in en tiempo real.
- **Saneamiento de Maquetación en Correos (Gmail Compatibility):** Se solucionó el problema por el cual el correo se visualizaba desplazado a la derecha en Gmail y se colapsaba con el botón `...` (trimmed content). Se refactorizó [PaymentConfirmationTemplate.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/components/emails/PaymentConfirmationTemplate.tsx) reemplazando la maquetación flexbox y márgenes de divs por tablas HTML tradicionales con alineación `align="center"`. Esto garantiza un centrado perfectamente simétrico del correo de 600px en todos los clientes. Además, se inyectó una marca de tiempo dinámica de transacción en el footer del correo.
- **Asunto Dinámico Desagrupado:** Se modificó la API de envío en [route.tsx](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/src/app/api/send-payment-confirmation/route.tsx) para incluir el número de referencia de la reserva en el asunto (`✓ Reserva Confirmada: Cabaña (Ref: XXXX)`), logrando que Gmail cree hilos de conversación individuales por reserva y no oculte el contenido por similitud reiterada de hilos comunes.

## [1.4.2] - 2026-06-04

### Corregido / Mejorado (Auto-relleno de Comisión de Administración en Edición de Reservas v1.4.2)

- **Auto-relleno de Comisión Administrativa en Edición Inline:** Se solucionó el problema por el cual no se mostraba ni se auto-rellenaba la comisión de administración por defecto al editar una reserva inline. Se modificó la inicialización del formulario de edición en `src/app/admin/reservas/page.tsx` (`startEditing`) para cargar de manera reactiva la comisión global `defaultCommission` configurada en el sistema (ej. 10%) si el registro histórico o de prueba de la reserva tiene un valor nulo, indefinido o `0` (el cual era el valor asignado por defecto en la base de datos para reservas creadas en versiones previas a la parametrización). Se cambió el operador de coalescencia nula `??` por el operador lógico OR `||`, logrando que las reservas legacy que tengan `0` adopten el valor por defecto configurado al abrirlas para edición en la Ficha de Liquidación.
- **Correcion de Tipo en Columna confirmed_by (Test SQL):** Se detectó que el campo `confirmed_by` en la tabla `bookings` de la base de datos de Test se creó como tipo `UUID`. Sin embargo, el código Next.js envía strings (ej: correos como `user.email` o literals como `Admin Auto-Abono`), causando un error SQL de casteo al promover automáticamente el estado de la reserva. Se creó el parche `migration/parche_test_pms.sql` para alterar la columna al tipo `TEXT` de manera compatible con producción.
- **Aprovisionamiento de Storage en Test:** Se añadió al parche SQL la creación y registro del bucket público de almacenamiento `payment-receipts` y sus correspondientes políticas RLS para evitar el fallo de subida `StorageApiError: Bucket not found` al adjuntar comprobantes físicos de abonos en el entorno de pruebas local.

## [1.4.1] - 2026-06-03

### Corregido / Mejorado (Corrección de Doble IVA en Edición de Reservas v1.4.1)

- **Corrección de Doble Cobro de IVA:** Solución al problema de doble cobro de IVA al editar reservas. Se modificó el botón de edición (✏️) en el listado de reservas en `src/app/admin/reservas/page.tsx` para invocar de forma consistente el método `startEditing(booking)`. Este método realiza la reconstrucción matemática inversa correcta, sustrayendo el IVA del total para obtener la base neta original y re-calcular el IVA de forma limpia en el desglose de previsualización y guardado.
- **Robustecimiento de Fechas en startEditing:** Se actualizó la función `startEditing` para aplicar el formateador `formatDateString` a `check_in` y `check_out` de forma segura, garantizando la consistencia del rango temporal de estadía.
- **Corrección de UUID en Script de Limpieza de Prueba:** Se subsanó un error de transcripción en el UUID de la reserva de prueba (`migration/limpiar_reserva_prueba.js`), sustituyendo el ID erróneo con el valor real encontrado mediante consultas diagnósticas (`01032258-c75a-4b42-8fa6-f176d61c9110`), asegurando que al ser ejecutado elimine efectivamente los datos huérfanos.
- **Estrategia de Entornos de Base de Datos y Clonación:** Se formularon directrices y alternativas de duplicación y aislamiento de bases de datos de Supabase (por medio de pg_dump/pg_restore y Database Branching) para dotar al proyecto de un entorno de pruebas ("test/dev") separado de la instancia de producción actual.
- **Scripts de Clonación Híbrida y DDL Consolidado:** Se crearon los archivos `migration/crear_esquema_completo.sql` (esquema físico, llaves, RLS y triggers de auditoría) y `migration/clonar_datos_base.js` (script en Node.js que copia datos de cabañas, plataformas y landing settings usando el SDK de Supabase). Juntos permiten estructurar y poblar el nuevo entorno de Test sin dependencias de Docker ni CLI locales.
- **Mitigación de Fuga de Credenciales (GitHub Alert):** Se modificó el script `clonar_datos_base.js` para extraer las claves secretas escritas temporalmente en duro. El script ahora lee dinámicamente el ambiente de Test desde `.env.local` y el de Producción desde `.env.prod`, protegiendo la seguridad del código y eliminando de raíz la alerta de GitHub.
- **Aprovisionamiento de Administrador de Test:** Se programó el script `migration/crear_admin_test.js` para crear e inicializar la cuenta de administrador `claudio.milanolo@gmail.com` en Supabase Auth de Test con auto-confirmación, vinculándola automáticamente al perfil público con rol `'admin'`. Esto resuelve la falta de cuentas de acceso en la sección interna de autenticación del nuevo proyecto.

## [1.4.0] - 2026-06-01

### Añadido / Mejorado (Migración de Infraestructura, Gobernanza in-app y Documentación Académica v1.4.0)

- **Desvinculación y Parametrización de Mailing (Resend):** Refactorización completa de los endpoints API `/api/send-confirmation`, `/api/send-payment-confirmation` y `/api/send-cancelation` para eliminar correos y remitentes fijos en el código. Ahora leen dinámicamente de Supabase settings las claves `company_email` (para notificaciones al administrador) y `email_sender` (remitente oficial con dominio verificado `@ranchocarmelitas.com`), resguardando las credenciales personales del programador.
- **Panel de Gobernanza Técnica e Infraestructura:** Desarrollo de una nueva sección administrativa en `/admin/infraestructura` (`src/app/admin/infraestructura/page.tsx`) con diseño premium Stitch UI. Permite monitorear cuotas de correo de Resend en tiempo real, visualizar la conexión relacional de la base de datos de producción y delegar DNS de Vercel/DominiosChile de forma desatendida.
- **Llavero Seguro in-app (Vault) y Re-autenticación de Seguridad:** Sistema de almacenamiento y enmascaramiento de contraseñas de infraestructura (`settings`) cifradas simétricamente en PostgreSQL. Para ver, copiar o alterar las claves, el panel exige re-autenticar la sesión en caliente mediante el modal de validación que consulta con contraseña actual a Supabase Auth, restringido a roles administrativos `'admin'`.
- **Estructura del Sidebar Actualizada:** Adición de la pestaña de navegación `"Gobernanza y Servidores"` en el layout lateral administrativo (`src/app/admin/layout.tsx`) con ícono de escudo de seguridad interactivo y estilos Rancho activos.
- **Creación de Centro de Documentación de Doble Nivel:** Creación física del directorio `/documentacion` en la raíz del proyecto.
  * **Nivel 1 (Guía de Usuario):** Redacción detallada de 9 manuales funcionales en `/documentacion/usuario/` que explican de manera exhaustiva el mapa del sitio, los flujos operativos de reservas, housekeeping, baneo de usuarios, auditoría en lenguaje natural y la especificación de lógicas de cálculo financiero (redondeo a decenas, auto-confirmación del 50% y desgloses contables para el SII).
  * **Nivel 2 (Runbook de Servidores):** Redacción de 7 guías técnicas en `/documentacion/infraestructura/` que describen la arquitectura Zero-Trust, backups PostgreSQL en Supabase, autenticación Auth, configuración DKIM/SPF DNS en Resend, transferencia de proyectos en Vercel, renovación de dominios en DominiosChile, hoja de ruta de Handover y planes de contingencia para emergencias.

## [1.3.8] - 2026-06-01

### Añadido / Mejorado (Flujo Completo de Restablecimiento y Renovación de Contraseñas v1.3.8)

- **Acción Inteligente del Administrador:** Modificación de `/api/admin/users/route.ts` para que, en caso de pulsar "Reenviar" sobre un colaborador cuya cuenta de Supabase ya ha sido confirmada y está activa, envíe automáticamente un correo oficial de restablecimiento/renovación de contraseña utilizando `auth.resetPasswordForEmail` y retorne un mensaje explicativo al panel administrativo.
- **Hotfix de Compilación de Producción en Vercel:** Se corrigió un error de tipado en `src/app/api/admin/users/route.ts:152` donde se invocaba `inviteUserByEmail` directamente sobre `supabaseAdminLocal.auth` en lugar del namespace administrador `supabaseAdminLocal.auth.admin.inviteUserByEmail`, resolviendo de inmediato el fallo en la nube de Vercel.
- **Auditoría Trace Trail Enriquecida:** Actualización de `src/app/admin/auditoria/page.tsx` para interpretar los nuevos logs de auditoría manuales del backend:
  * Si la acción en perfiles es un reenvío de invitación, renderiza el timeline con `📩` y una descripción en lenguaje natural en español.
  * Si la acción es un envío de restablecimiento de contraseña, renderiza el timeline con `🔑` y una descripción detallada en español.
- **Mensajería Reactiva en el Panel de Miembros:** Actualización en `src/app/admin/usuarios/page.tsx` para que el alert despliegue el mensaje personalizado devuelto por el backend en lugar de un texto fijo genérico, permitiendo al administrador saber con precisión qué tipo de correo se envió.
- **Interfaz de Auto-servicio en Acceso (`/login`):** Rediseño y evolución completa de `src/app/login/page.tsx` incorporando un sistema interactivo de 3 vistas fluidas con transiciones de diseño premium:
  * **Vista 1 (Login Tradicional):** Añade el botón "¿Olvidaste tu contraseña?" que transiciona a la segunda vista.
  * **Vista 2 (Solicitar Recuperación):** Formulario para ingresar el correo y recibir el enlace autogestionado de restauración mediante `resetPasswordForEmail`.
  * **Vista 3 (Establecer Nueva Contraseña):** Se activa dinámicamente mediante `useEffect` al escuchar cambios de hash (`#type=recovery` o `access_token`) en la URL cuando el usuario regresa del enlace de Supabase. Permite ingresar y validar una nueva contraseña, actualizándola de forma segura en Supabase Auth mediante `supabase.auth.updateUser` y redirigiendo al panel administrativo.

## [1.3.7] - 2026-06-01

### Añadido / Mejorado (Auditoría de Reenvío de Invitaciones de Correo v1.3.7)

- **Control Temporal en Base de Datos (`updated_at`):** Creación del script SQL `schema_update_reinvite_audit.sql` para inyectar de forma defensiva la columna `updated_at` a la tabla pública `profiles` en Supabase.
- **Sincronización en Backend (Next.js API):** Modificación en la API de gestión de usuarios (`src/app/api/admin/users/route.ts`) para registrar y actualizar la marca de tiempo `updated_at` con la fecha actual del servidor cada vez que un administrador invita, reenvía una invitación de correo SMTP o actualiza los datos de un colaborador.
- **Detección e Interpretación en Lenguaje Natural en el Timeline:** Actualización del panel de Auditoría (`src/app/admin/auditoria/page.tsx`) ampliando la función `getNaturalLanguageExplanation(log)` para identificar cambios exclusivos en el campo `updated_at` en `profiles`. Esto permite redactar fluidamente eventos con el icono de correo `📩` indicando de forma explícita que se reenvió la invitación al colaborador, al mismo tiempo que se excluyó este campo del diff técnico comparativo de campos modificados para evitar ruido visual en la UI.

## [1.3.6] - 2026-06-01

### Corregido / Mejorado (Hotfix de Redirección Robusta de Invitaciones en Producción v1.3.6)

- **Redirección Defensiva de Invitación a Colaboradores:** Se implementó una lógica de origen defensiva (`siteOrigin`) en el endpoint API de administración de usuarios (`src/app/api/admin/users/route.ts`). El sistema ahora detecta de forma activa si el flujo opera en entorno local (`localhost:3000`) o en la nube. Si es en la nube, fuerza estrictamente el uso del dominio oficial de producción `https://ranchocarmelitas.com` en el parámetro `redirectTo` enviado a Supabase Auth. Esto previene de forma rígida que se generen enlaces de confirmación dirigidos al servidor local de desarrollo (`localhost:3000`) cuando las invitaciones o reenvíos de invitaciones son gestionados desde el panel en producción.

## [1.3.5] - 2026-05-30

### Corregido / Mejorado (Hotfix de Renderizado Dinámico en Tiempo Real v1.3.5)

- **Soporte de Autogestión Inmediata en el Home:** Se inyectó la directiva `export const dynamic = 'force-dynamic';` al inicio de la Landing Page pública (`src/app/page.tsx`). Esto fuerza a Next.js a desactivar la compilación estática (SSG) de la página principal en Vercel, permitiendo realizar consultas en caliente y en tiempo real a Supabase en cada visita. De esta forma, cualquier cambio realizado por el administrador en `/admin/landing` (cambios en el lema, textos del Hero, logotipo del Rancho o fotos de la Galería de Momentos) se refleja de inmediato en `ranchocarmelitas.com` sin requerir reconstrucciones ni nuevos despliegues del sitio en la nube.
- **Renderizado Dinámico en Detalles de Cabañas:** Se inyectó la misma directiva `export const dynamic = 'force-dynamic';` en la ruta dinámica pública de cabañas (`src/app/cabins/[id]/page.tsx`), garantizando que la disponibilidad de bloqueos por housekeeping, tarifas, adicionales y la pestaña de identidad local de Pullally muestren siempre información fresca y sin caché en producción.

## [1.3.4] - 2026-05-30

### Añadido / Mejorado (Cabañas Narrativas e Identidad de Pullally con Pestañas Dinámicas v1.3.4)

- **Campos Narrativos en Base de Datos:** Creación y despliegue del script de base de datos `schema_update_cabana_narrativa.sql` para inyectar cuatro nuevas columnas seguras en la tabla `cabins` de Supabase: `slogan` (lema/bajada poética), `origin_title` (título de sección de origen), `origin_description` (reseña histórica/local de conexión) y `fun_fact` (dato curioso destacado de Pullally).
- **Módulo de Edición e Inserción Narrativa en el PMS:** Modificación integral del panel administrativo de cabañas (`src/app/admin/cabanas/page.tsx`) ampliando los formularios de creación y de edición inline para capturar y guardar de forma estructurada los lemas, reseñas y datos curiosos locales de cada cabaña, sincronizándose en tiempo real con Supabase.
- **Componente de Cliente de Pestañas Dinámicas (Stitch UI):** Creación del componente interactivo `<CabinDetailTabs />` (`src/components/ui/CabinDetailTabs.tsx`) que divide de forma responsiva la información de la cabaña:
  - **Pestaña 1: La Estadía:** Renderiza ordenadamente la descripción física tradicional, la galería secundaria de fotos y la lista de instalaciones/comodidades.
  - **Pestaña 2: El Alma de la Cabaña:** Despliega con transiciones fluidas el Slogan en Serif itálico grande, el origen de su nombre y el recuadro estilizado crema cálida (`bg-[#fef9f3]`) del **Dato Curioso** con icono de bombilla (`💡`) sutilmente animado.
- **Integración Modular en la Vista Pública:** Reemplazo de los bloques estáticos en el Server Component del detalle de cabaña (`src/app/cabins/[id]/page.tsx`) por el nuevo componente interactivo, manteniendo la tarjeta de reservas (`BookingForm`) 100% operativa e inalterada en su comportamiento de checkout.

## [1.3.3] - 2026-05-29

### Añadido / Mejorado (Ampliación de Auditoría Completa en Lenguaje Natural v1.3.3)

- **Triggers de Auditoría Extendida en Supabase:** Creación y despliegue del script de migración SQL `schema_update_auditoria_completa.sql` que asocia el trigger `process_audit_logging()` a las tablas restantes del sistema que carecían de auditoría: `landing_settings` (logotipo y textos del Hero), `landing_gallery` (imágenes de la galería), `settings` (variables de configuración del negocio como WhatsApp, RUT y correos) y `plataformas` (canales de venta externos y comisiones). Esto garantiza que absolutamente cualquier cambio de contenido realizado en el PMS y la página pública quede registrado con precisión milimétrica.
- **Explicaciones Dinámicas en Lenguaje Natural en Español:** Actualización completa del timeline y el inspector en la sección de Auditoría (`src/app/admin/auditoria/page.tsx`). Se programó soporte nativo para estas cuatro tablas dentro de la función `getNaturalLanguageExplanation(log)`, interpretando campos específicos y generando descripciones fluidas y explicativas en español de los cambios visuales, subida/eliminación de fotos, cambios de logotipo, reordenamiento de galería, y alteraciones en las variables comerciales globales.
- **Filtros Adicionales de Auditoría:** Incorporación de las nuevas tablas al selector de filtros del Timeline de Auditoría, facilitando la auditoría y depuración en caliente por parte de los administradores.

## [1.3.2] - 2026-05-29

### Añadido / Mejorado (Despliegue Exitoso en Vercel & Vinculación de Dominio v1.3.2)

- **Puesta en Marcha en Vercel:** Compilación e integración exitosa del pipeline de Vercel en base al commit `3ec5989`. La aplicación se encuentra en línea y 100% operativa en su URL directa.
- **Configuración DNS de Producción:** Vinculación exitosa del dominio propio `ranchocarmelitas.com` en Vercel. Se configuraron en el proveedor de dominios (Dominios Chile) el registro tipo `A` apuntando a la IP Anycast regional `216.198.79.1` y el subdominio `www` tipo `CNAME` apuntando a la dirección de validación delegada `3f849c1cb6125e21.vercel-dns-017.com`.
- **Propagación y Certificado SSL:** Los registros DNS fueron validados con éxito a nivel global por los servidores DNS de Google (`8.8.8.8`). Vercel generó y activó automáticamente el certificado de seguridad SSL (HTTPS), asegurando una conexión segura y cifrada para todos los usuarios.

## [1.3.1] - 2026-05-29

### Corregido / Mejorado (Hotfix de Build de Producción en Vercel v1.3.1)

- **Error de Tipado en Acceso a Cabaña de Reserva:** Corrección del error de TypeScript en `src/app/admin/cabanas/page.tsx:156` donde el tipo de `c.cabin` inferido por la consulta de Supabase era tratado estrictamente como un array de objetos (`{ name: any; }[]`) en lugar de un objeto plano. Se introdujo una comprobación segura (`Array.isArray(c.cabin) ? c.cabin[0] : (c.cabin as any)`) que extrae de forma defensiva el primer elemento del array si existe, o utiliza la aserción de tipo si es un objeto simple, neutralizando el fallo de compilación estática y habilitando que el pipeline de Vercel complete el build exitosamente.
- **Falta de Propiedad en Interfaz Cabin:** Corrección del error de compilación en `src/app/admin/cabanas/page.tsx:558` donde la verificación del estado de aseo de housekeeping (`housekeeping_status === 'Necesita Aseo'`) fallaba porque la propiedad `housekeeping_status` no estaba declarada en la interfaz estática `Cabin`. Se agregó `housekeeping_status?: string` en la declaración de la interfaz de TypeScript, erradicando el error estático de compilación de producción.
- **Falta de Propiedad logo_url en Interfaz LandingSettings:** Corrección del error de compilación en `src/app/admin/landing/page.tsx:92` donde el guardado del Hero Banner fallaba porque la propiedad `logo_url` no estaba definida en la interfaz estática `LandingSettings`. Se añadió `logo_url?: string` en la declaración de la interfaz de TypeScript, neutralizando el fallo de compilación.
- **Firma de Argumentos en saveEdit:** Corrección de la llamada en `src/app/admin/reservas/page.tsx:2585` donde el botón de guardar invocaba `saveEdit(booking.id)` pasando una clave de ID que la función no requiere, puesto que lee y actualiza a partir del estado de React `editingBooking`. Se removió el argumento innecesario de la llamada (`saveEdit()`), erradicando el fallo de compilación.
- **Inconsistencia de Tipos en Valor de Descuento:** Corrección del error de compilación en `src/app/admin/reservas/page.tsx:3162` debido a la comparación estricta del string `createForm.discount_value` con el valor numérico `0`. Se removió la comparación numérica sin overlap (`=== 0`), manteniendo las comparaciones exclusivas de string (`=== '0' || === ''`), satisfaciendo las restricciones de TypeScript.
- **Saneamiento de database.types.ts:** Corrección de un fallo crítico del compilador provocado por la corrupción del archivo `src/lib/database.types.ts`. El archivo contenía texto residual de instalación de `npx` ("Need to install the following packages...") y estaba guardado en codificación UTF-16 LE generada por PowerShell. Se sobrescribió con una estructura de tipos TypeScript válida en UTF-8, erradicando el error estático de sintaxis.

## [1.3.0] - 2026-05-27

### Reinicio Operacional y Carga Masiva (Inicio de Datos Reales)

- **Reinicio Total de Base de Datos de Prueba:** Se eliminaron de forma irreversible y confirmada por el propietario todos los datos de prueba del sistema. Las tablas limpiadas son: `bookings`, `booking_payments`, `cabin_closures`, `cabins`, `plataformas`, `audit_logs` y `landing_gallery`. La tabla `landing_settings` fue restaurada a sus valores por defecto del Hero Banner.
- **Preservación de Usuarios:** La tabla `profiles` con los **2 usuarios** registrados del equipo fue preservada completamente e intacta.
- **Módulo de Carga Masiva e Importación Histórica:** 
  - **Plantilla CSV del Historial:** Creación de [`plantilla_carga_masiva.csv`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/migration/plantilla_carga_masiva.csv) delimitada por punto y coma (`;`), lista para rellenarse con datos reales y compatible de forma nativa con Excel de Windows.
  - **Archivo de Ejemplo:** Creación de [`ejemplo_carga_masiva.csv`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/migration/ejemplo_carga_masiva.csv) con datos basados en el Excel real de origen (ej. Empresa ERE, Constanza Soto, Broyan Rojas) que ilustra cómo mapear el control diario a registros relacionales históricos tabulares.
  - **Script de Importación Inteligente:** Creación de [`importador.js`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/migration/importador.js) que lee el CSV, normaliza formatos de fecha y RUT chileno, crea dinámicamente las cabañas y canales de venta faltantes, inserta de forma segura las reservas y registra los pagos históricos acumulados en la tabla relacional `booking_payments` usando Supabase.
- **Estado:** El sistema queda en estado cero y con el motor de carga masiva listo para recibir todo el historial de reservas de Rancho Carmelitas (2023-2026).


## [1.2.6] - 2026-05-27

### Corregido / Mejorado (Registro de Bloqueo en Auditoría v1.2.6)

- **Detección Dinámica de banned_until en Auditoría:** Modificación en la función `getNaturalLanguageExplanation` dentro de `src/app/admin/auditoria/page.tsx` para interceptar si la propiedad `banned_until` en la tabla pública `profiles` sufre modificaciones durante un `UPDATE`.
- **Normalización Defensiva Coalescente:** Se inyectó coalescencia nula (`|| null`) en la comparación de `banned_until` para normalizar los valores vacíos de baneo (`null` y `undefined`). Esto neutraliza de raíz los falsos positivos de reactivación/desbloqueo al actualizar perfiles históricos que no contenían explícitamente esa clave en su estructura anterior.
- **Íconos y Explicación Contextualizada:** Si se suspende y bloquea a un colaborador de pruebas, se traduce a lenguaje natural detallando al administrador operador, el usuario bloqueado y el motivo del bloqueo (`block_reason`) con el ícono `🔒`. Si se desbloquea al usuario, se ilustra su reactivación con el ícono `🔓`.

## [1.2.5] - 2026-05-27

### Corregido / Mejorado (Hotfix Definitivo de Reactividad en Check-In v1.2.5)

- **Inyección Reactiva Inmediata en Check-In:** Modificación en la función `handleAddPmsPayment` en `reservas/page.tsx` para inyectar localmente y en caliente el nuevo pago registrado directamente en el array `booking_payments` de la reserva seleccionada para Check-In (`selectedBookingForCheckIn`), además de la de pagos múltiples. Esto garantiza que el modal de Check-In re-renderice instantáneamente el saldo pendiente a `$0` (`✓ Pagado 100%`) y active al segundo el botón `"🚗 Completar Check-In & Entregar Cabaña"` en color verde Rancho sin forzar cierres de modal ni esperas asíncronas de red.
- **Simplificación del onClick:** Eliminación de la consulta redundante de red a Supabase en el callback del botón azul `"✓ Registrar Pago de Saldo"` en el modal de Check-In, delegando la reactividad al flujo centralizado y optimizado de `handleAddPmsPayment`.

## [1.2.4] - 2026-05-27

### Corregido / Mejorado (Hotfix de Reactividad en Check-In v1.2.4)

- **Consulta en Caliente de Supabase:** Intento preliminar de solucionar el bug de reactividad diferida en el Check-in mediante la consulta en caliente a Supabase de la reserva específica (`freshBooking`) en el `onClick` del botón azul del Check-in, que posteriormente se mejoró y simplificó en la v1.2.5 con la inyección local directa.

## [1.2.3] - 2026-05-27

### Añadido / Mejorado (Sincronización Total de Cobros y Botones Transformables v1.2.3)

- **Auditoría Cruzada de Pagos Rápidos:** Modificación del flujo de confirmación rápida de fila (`confirmPaymentAndBooking`) para registrar de forma directa el abono de bienvenida en la tabla relacional `booking_payments`. Esto unifica el origen de los datos y asegura que el panel de historial y transacciones (`💳 Pagos`) liste y sume este pago inicial de forma automática, manteniendo consistencia absoluta.
- **Sugerencia de Faltante en Modal Rápido:** Rediseño del modal de confirmación rápida de fila para calcular el abono previo acumulado (restando registros de `booking_payments`) y sugerir exactamente el monto faltante necesario para alcanzar el 50% de la tarifa total de la reserva, pre-llenando el formulario reactivo al instante de abrirse.
- **Botón Reactivo Transformable (Monto Inteligente):** Reemplazo del botón estático de pagos múltiples por un IIFE reactivo. En reservas pendientes, si el monto a abonar ingresado + abonos previos es menor al 50%, el botón permanece azul como `"✓ Registrar Abono"`. Si se alcanza o supera el 50% mínimo, el botón cambia dinámicamente en caliente a color verde oficial y su texto muta a `"✓ Registrar y Confirmar Reserva"`, gatillando la confirmación, auditoría y despacho de correos en un único paso al hacer clic.

## [1.2.2] - 2026-05-27

### Añadido / Mejorado (Control de Abonos, Auto-Confirmación y Sugerencias de Pago v1.2.2)

- **Auto-Confirmación Inteligente al 50% de Abonos:** Incorporación de lógica dentro de `handleAddPmsPayment` en `reservas/page.tsx` para verificar reactivamente si el abono total acumulado (abonos anteriores + abono nuevo) alcanza o supera el 50% de la tarifa total de la reserva pendiente. Si se cumple este umbral, el sistema actualiza automáticamente el estado de la reserva a `'Confirmada'`, asocia los metadatos de auditoría de confirmación en Supabase y realiza una llamada desatendida y asíncrona al endpoint de correo `/api/send-payment-confirmation` para notificar al huésped sobre su reserva definitiva.
- **Banner Dinámico de Sugerencia del 50% en Modal de Pagos:** Diseño de un banner de información de Stitch UI (`bg-orange-50`) inyectado en el modal de pagos múltiples (`paymentsModalOpen`). Muestra de forma destacada el 50% requerido del total y ofrece botones rápidos de pre-llenado interactivos de un solo clic que calculan el 50% exacto o el saldo faltante necesario para alcanzar dicho umbral en reservas en estado `'Pendiente'`.
- **Botón Manual de Confirmación en Fila:** Adición del botón visual `✓ Confirmar` en las acciones de fila para reservas en estado `'Pendiente'`, permitiendo desplegar de forma interactiva el modal de confirmación estándar y abonos iniciales de manera manual ante excepciones de negocio.

## [1.2.1] - 2026-05-27

### Añadido / Mejorado (Mejoras de Control de Negocio y UX v1.2.1)

- **Localización Chilena de Moneda Estricta (es-CL):** Normalización total de la visualización de montos y dinero en toda la plataforma (cotizador público `BookingForm`, cotizador de confirmación `CheckoutForm`, panel operativo PMS `reservas/page.tsx` y Dashboard administrativo `page.tsx`). Reemplazo estricto de `.toLocaleString()` y `$amount` manuales por el helper centralizado `formatMoney(amount)` para forzar punto (`.`) para miles y coma (`,`) para decimales de forma independiente del idioma del navegador del usuario.
- **Formateo y Autocompletado Reactivo de RUT:** Integración del helper `formatRut` en todos los inputs de RUT de la plataforma. Formatea dinámicamente y reactivamente a medida que se digita en los campos de checkout (Titular y Facturación Empresa) y del PMS (modal de creación manual, formulario de edición inline, y modal operativo de Check-in).
- **Cotizador con Edades de Niños Individuales:** Sustitución de la caja de texto única para las edades de los niños en `CheckoutForm.tsx` por inputs numéricos individuales dinámicos y obligatorios correspondientes a la cantidad exacta de niños seleccionados. Las edades son serializadas en un string separado por comas (ej. `"10, 8, 4"`) al persistirse en `children_ages` para mantener el 100% de compatibilidad con la base de datos de Supabase sin migraciones disruptivas.
- **Transparencia en Huéspedes Adicionales y Tarifas:** Incorporación de un banner informativo Stitch UI premium en color naranja suave (`bg-orange-50/60`) en la página pública de detalles de cabaña (`src/app/cabins/[id]/page.tsx`) y en el cotizador de reservas (`BookingForm.tsx`). Detalla claramente la capacidad base, el máximo de adicionales permitidos y el valor exacto del recargo por huésped adicional por noche, previniendo malos entendidos comerciales.
- **Nomenclatura y Código de Colores Consistente en Dashboard:** Actualización de la función `getStatusColor` y de los badges de la tabla *"Próximas Llegadas Inminentes"* en el Dashboard (`src/app/admin/page.tsx`). Traduce los estados a español nativo y normaliza los badges según la nomenclatura y colores del ciclo de vida del PMS (Pendiente `🟡`, Confirmada `🟠`, En Cabaña `🟢`, Completada `🔵`, Cancelada `🔴`).
- **Unificación de Estado "pending" a Español:** Corrección de la inserción de reservas nativas en `CheckoutForm.tsx` para registrarse directamente en español con el estado `'Pendiente'` en la base de datos, manteniendo retrocompatibilidad visual robusta.
- **Visibilidad Extrema del Teléfono en PMS:** Resaltado de alta legibilidad en el teléfono del cliente dentro de la tabla de reservas con un badge premium azul con ícono de llamada (`📞`), facilitando el cierre de tratos por parte de los recepcionistas.
- **Hotfix de Referencias en Checkout (`CheckoutForm.tsx`):** Corrección del error de ejecución de `ReferenceError: confirmEmail is not defined` mediante la inyección del estado `confirmEmail` y `guestPhone` que se habían omitido accidentalmente en los estados de React, restaurando la estabilidad del 100% de la experiencia de reserva.

## [1.2.0] - 2026-05-27

### Añadido / Mejorado (Sistema PMS Unificado de Operaciones v1.2.0 - Fase 2)

- **Gestión Unificada de Pagos Múltiples:** Desacoplamiento total del flujo de pagos en una tabla relacional `booking_payments`, permitiendo recibir múltiples abonos en diferentes monedas/medios (transferencia, cash, tarjeta) con desglose en tiempo real y soporte para subir comprobantes físicos directamente a Supabase Storage.
- **Historial e Histórico de Transacciones (Timeline):** Visualización interactiva premium (Línea de tiempo Stitch UI) en un modal dedicado a pagos para inspeccionar todos los abonos, referencias y comprobantes cargados, con soporte de fallbacks retrocompatibles automáticos para abonos históricos preexistentes.
- **Check-In Operativo Restrictivo y Defensivo:** Flujo asistido mediante el botón `🚗 Registrar Check-In` para reservas confirmadas. Valida y completa de forma obligatoria la ficha del huésped (RUT, Patente, Nacionalidad, Preferencias, Cumpleaños) y restringe de forma estricta el check-in si existe algún cobro pendiente. Permite registrar el pago del saldo pendiente ahí mismo de forma fluida. Al completar, actualiza la cabaña a `Ocupada` y el estado de reserva a `checkin`.
- **Check-Out Físico Asistido:** Flujo guiado por el botón `🔑 Registrar Check-Out` para huéspedes en estadía. Requiere que el recepcionista corrobore físicamente la recepción de llaves y la inspección general de la cabaña, con captura de notas/daños y actualización automática del alojamiento a `Necesita Aseo` y la reserva a `checkout`.
- **Panel de Limpieza y Housekeeping Activo:** Módulo premium e interactivo inyectado en la página de Gestión de Cabañas (`src/app/admin/cabanas/page.tsx`). Si alguna cabaña requiere aseo, se despliega una tarjeta de alerta Stitch UI roja pulsante, permitiendo al personal de aseo pulsar `🧼 Registrar Aseo Terminado` para restablecer asíncronamente el estado a `Disponible`.
- **Reportabilidad Financiera y Contabilidad SII:** Pestaña premium `"📊 Reporte Financiero & SII"` en el panel de reservas con filtros por Año y Mes. Realiza el cálculo matemático en caliente del Ingreso Bruto, el IVA Recaudado para declaración tributaria ante el SII (19% sobre reservas con factura), comisiones pagadas a canales (Airbnb/Booking) y la comisión de Rancho Carmelitas, determinando el Ingreso Neto final a transferir al dueño.

## [1.1.5] - 2026-05-27

### Añadido / Mejorado (Eliminación Segura de Cabañas con Validación de Reservas y Rol v1.1.5)

- **Eliminación Defensiva de Cabañas en el PMS:** Implementación del botón "Eliminar" en la sección de administración de cabañas (`src/app/admin/cabanas/page.tsx`), inyectado con estilo Stitch UI rojo, bordes limpios y un ícono interactivo de papelera.
- **Restricción Estricta por Rol (RBAC):** El botón "Eliminar" y la funcionalidad asociada están condicionados y restringidos de forma única para usuarios que posean el rol de administrador (`profiles.role = 'admin'`).
- **Validación en Caliente de Reservas Futuras:** Al invocar la acción de eliminación, el sistema realiza una consulta directa en caliente a la tabla `bookings` de Supabase para buscar reservas activas en curso o a futuro (donde `check_out >= HOY` y el estado no sea `'Cancelada'`).
- **Bloqueo Informativo de Seguridad:** Si se detectan reservas conflictivas, la eliminación se detiene de forma definitiva y se despliega una alerta descriptiva al administrador que lista cada uno de los huéspedes y las fechas correspondientes para que proceda a cancelarlas o reubicarlas antes de dar de baja el alojamiento.
- **Bitácora de Auditoría Automática (Trace Trail):** Al realizar una eliminación permitida, el trigger de PostgreSQL `audit_cabins_trigger` registra de forma transparente y sin interacción humana una entrada de tipo `DELETE` en la tabla `audit_logs`, resguardando el registro anterior en formato JSONB e identificando plenamente al administrador ejecutor.
- **Ajuste de Redondeo Inteligente a la Decena:** A petición del usuario, se modificó el algoritmo de redondeo automático hacia abajo para que aplique sobre la decena (múltiplo de 10) en lugar de los miles. Esta mejora de precisión se propagó transparentemente al cotizador de clientes (`BookingForm.tsx`), al formulario de confirmación final (`CheckoutForm.tsx`) y al cotizador interno de reservas manuales en el PMS (`reservas/page.tsx`).

## [1.1.4] - 2026-05-25

### Añadido / Mejorado (Sección Premium "Ubicación y Comunidad" e Integración de Logo v1.1.4)

- **Evolución y Jerarquía Visual de Marca (Branding Hierarchy):** Se implementó un sistema de escala visual para el logotipo oficial en la landing page pública, consagrando la dedicación al arte y la marca del Rancho. Se estructuró en tres niveles jerárquicos:
  *   **Logo Grande (Protagonista / Pieza de Arte):** Inyección majestuosa del logotipo con un tamaño de `w-32` a `w-40` (`w-40 h-40` en pantallas grandes) como elemento central en el **Hero Section**, justo encima del título principal de bienvenida. Cuenta con bordes semitransparentes en cristal, sombras profundas tridimensionales y micro-interacciones de escala al pasar el cursor, brindando un impacto visual espectacular de resort de primer nivel.
  *   **Logos Medianos (Identidad de Sección):** Rediseño de las cabeceras de las secciones clave (Nuestras Cabañas, Galería de Momentos y Reglas de Convivencia) ampliando el isotipo a un tamaño de `w-24` a `w-28` con sombras medias y sutiles efectos de escala dinámicos, permitiendo apreciar nítidamente los detalles artísticos del logo.
  *   **Logos Sutiles (Identificación y Respaldo):** Se conservó el logo en tamaños discretos en el Navbar (`w-10`) para un scroll no invasivo, en la tarjeta de SERNATUR (`w-16`) como sello de confianza, y en el Footer (`w-14`) para el cierre de página.
- **Script Local de Descarga Auxiliar:** Se conservó el script de Node.js [`download-logo.js`](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/download-logo.js) para descargar de manera inicial el logo oficial de redes como respaldo local en `public/logo.png`.
- **Nuevo Componente Reutilizable `SocialSection`:** Creación de un componente paramétrico y autónomo en `src/components/ui/SocialSection.tsx`, diseñado con iconos SVG nativos optimizados para maximizar el rendimiento de carga y el SEO.
- **Google Maps Interactivo Integrado:** Incorporación de un mapa responsivo y estable de Google Maps centrado con precisión en "Rancho Carmelitas Cabañas, Pullally, Papudo, Chile", integrado mediante iframe con estilos adaptados al modo claro y oscuro del sitio.
- **Tarjetas Sociales Estilizadas en Stitch UI:** Diseño asimétrico y sumamente interactivo para las cuentas oficiales de Instagram (`@ranchocarmelitas`) y Facebook (`rancho.c.pullally`). Cuentan con micro-animaciones al pasar el cursor (`hover-lift`), bordes decorativos dinámicos degradados y un feed visual simulado utilizando fotos reales de las cabañas y piscinas del Rancho Carmelitas.
- **Optimización de Metadatos de SEO:** Ajuste estructural en `src/app/layout.tsx` reemplazando los títulos genéricos de Next.js por metadatos altamente descriptivos y optimizados para buscadores: *"Rancho Carmelitas • Exclusivas Cabañas en Pullally, Papudo"*, incluyendo una descripción cautivadora y palabras clave.
- **Navegación e Integración de Anclajes:** Inyección de enlaces fluidos y consistentes de redes sociales y ubicación física en el Header/Navbar superior ("Ubicación" apuntando a `#location-social`) y en el Footer general del sitio.

## [1.1.3] - 2026-05-25

### Añadido / Mejorado (Comisión de Administración por Defecto Autogestionable v1.1.3)

- **Parámetro Global de Comisión:** Incorporación de la clave de configuración global `default_admin_commission` en el panel de Configuraciones Globales (`/admin/configuraciones`), permitiendo a los administradores parametrizar y actualizar el porcentaje por defecto en Supabase.
- **Auto-relleno Inteligente en Reservas Manuales:** Al abrir el modal de nueva reserva manual en el PMS, el campo `admin_comision_porcentaje` se inicializa dinámicamente con el porcentaje por defecto cargado asíncronamente desde Supabase.
- **Flexibilidad de Edición Individual:** El recepcionista conserva la libertad absoluta de modificar o sobrescribir manualmente el porcentaje en esa reserva individual si se acuerda una tarifa o trato preferencial, respetando y persistiendo el valor personalizado directamente en `bookings.admin_comision_porcentaje`.

## [1.1.2] - 2026-05-25

### Añadido / Mejorado (Ficha de Registro de Huésped y Vehículo - Check-in v1.1.2)

- **Ficha Detalle en Tabla de Reservas:** Integración premium debajo de la información de contacto de una tarjeta fluida Stitch UI. Despliega al instante el RUT o Pasaporte (`🪪`), la Patente/Matrícula del Vehículo (`🚗`), la Nacionalidad/Ciudad de Origen (`🌎`), la Fecha de Nacimiento formateada en español (`🎂`), y las Preferencias u Observaciones del Huésped (`✨`), proporcionando una visibilidad completa de la ficha de Check-in al recepcionista.
- **Edición en Caliente en Formulario Inline:** Inyección de los 5 inputs de registro en el formulario de edición inline del PMS administrativo. Esto permite al recepcionista capturar, completar o corregir en caliente la patente, el RUT o las observaciones del huésped en el momento del Check-in o en cualquier punto del hospedaje previo al check-out.
- **Modal de Creación Manual Enriquecido:** Adición de la tarjeta de inputs *"🪪 Ficha de Registro de Huésped (Check-in Anticipado)"* en el modal de reservas manuales externas del PMS, asegurando que el recepcionista pueda capturar estos datos cruciales al crear reservas administrativas.
- **Reseteo Seguro de Formulario:** Inclusión de lógica segura de reseteo (`guest_rut`, `vehicle_plate`, `guest_nationality`, `guest_preferences`, `guest_birthdate` a cadena vacía `''`) al abrir el modal de creación y tras guardar la reserva en la base de datos de Supabase.
- **Persistencia Transparente en Supabase:** Sincronización y persistencia garantizada en la tabla nuclear `bookings` de Supabase, actualizando el estado reactivo en caliente de React al momento de guardar.

## [1.1.1] - 2026-05-25

### Añadido / Mejorado (Gestión Avanzada, Edición y Bloqueo Nativo de Usuarios v1.1.1)

- **Edición en Caliente de Datos de Equipo:** Implementación del botón "Editar" en la tabla de miembros que abre un modal Stitch UI reactivo para modificar en tiempo real el Nombre Completo, el Celular/Teléfono de Contacto y el Rol Operativo de cualquier colaborador del Rancho.
- **Bloqueo y Suspensión Nativa con Motivo Obligatorio:** Integración nativa con la propiedad de baneo de Supabase Auth (`ban_duration: '87600h'` para bloqueo permanente y `ban_duration: 'none'` para desbloquear). Solicita de forma obligatoria un motivo de bloqueo que se almacena en los metadatos de autenticación y se sincroniza en caliente en la tabla pública de perfiles (`profiles.block_reason` y `profiles.banned_until`), garantizando trazabilidad y transparencia absoluta en el panel.
- **Badges Premium de Visualización de Bloqueo:** Adición de un badge de estado `🔒 BANEADO` con estilo Stitch UI rojo en la tabla de miembros bajo el nombre del usuario bloqueado. Despliega de forma interactiva e inmediata el motivo del bloqueo al pasar el cursor o mediante texto auxiliar descriptivo.
- **Eliminación Definitiva de Colaboradores:** Habilitación de la revocación completa de accesos a la plataforma eliminando de forma física y permanente al colaborador en Supabase Auth y en la tabla de perfiles sincronizada.

## [1.1.0] - 2026-05-25

### Añadido / Mejorado (Bitácora de Auditoría Trace Trail y Roles Dinámicos Fase 1)

- **Triggers de Auditoría en Supabase PostgreSQL:** Creación del script `src/lib/setup_audit_logs.sql` que inicializa de forma automatizada y segura la tabla centralizada `audit_logs` con seguridad de filas (RLS) habilitada únicamente para roles de administrador. Registra de forma proactiva cada `INSERT`, `UPDATE` o `DELETE` sobre las tablas nucleares del PMS (`bookings`, `cabins`, `cabin_closures` y `profiles`), comparando mediante diferencias JSONB los datos anteriores (`old_data`) y posteriores (`new_data`), identificando al instante el ID, correo, nombre y rol del operador que ejecutó el cambio.
- **Panel Premium interactivo "Bitácora de Auditoría":** Desarrollo de una sofisticada interfaz de usuario Stitch UI bajo la ruta exclusiva `/admin/auditoria`. Incorpora un timeline vertical interactivo y filtros avanzados reactivos de tipo de acción, módulo/tabla, fecha y búsqueda por usuario.
- **Traductor Inteligente a Lenguaje Natural:** Incorporación de un motor generador de explicaciones en lenguaje natural en el timeline e inspector de detalles. Traduce al instante las operaciones JSON frías en enunciados amigables para humanos en español nativo. Resuelve de forma proactiva nombres dinámicos de cabañas cargados en memoria a través de su identificador y formatea los eventos de manera contextual según el módulo:
  - **Cierres/Bloqueos (`cabin_closures`):** Detalla si es de una cabaña específica o un cierre total del Rancho, el motivo exacto, fechas y estado (Ej: *"⚙️ Claudio Milanolo aplicó un nuevo bloqueo por 'EXTRA Vacaciones' restringiendo la cabaña 'Suite del Lago'..."* o *"🔓 Claudio Milanolo levantó y eliminó el bloqueo..."*).
  - **Reservas (`bookings`):** Identifica el nombre del huésped, la cabaña asignada, acciones de creación, modificación general, eliminación o cambios puntuales de estado de reserva (Ej: *"🔄 Claudio Milanolo cambió el estado de la reserva de 'Huésped' a 'Confirmada'..."*).
  - **Usuarios/Perfiles (`profiles`):** Traduce creaciones, cambios específicos de roles de seguridad (Staff, Administrador, etc.) o revocaciones (Ej: *"👤 Claudio Milanolo creó el perfil de usuario asignándole el rol de..."* o *"🛡️ Claudio Milanolo actualizó el rol de seguridad..."*).
  - **Cabañas (`cabins`):** Narra creaciones, deshabilitaciones o activaciones de servicio y bajas.
- **Visualizador Comparativo de Cambios en Caliente:** Diseño en el panel de detalle de un renderizador de diferencias inteligente (`renderDataDiff`) que detecta y lista de forma coloreada y formateada únicamente las propiedades modificadas de primer nivel en updates, ofreciendo también exportación directa de la bitácora a formato JSON.
- **Enlace Dedicado en Sidebar:** Adición del enlace *"Bitácora de Auditoría"* con ícono de documento en el sidebar lateral de administrador (`src/app/admin/layout.tsx`).
- **Pestaña de Roles y Permisos Dinámicos en Usuarios:** Rediseño modular de `/admin/usuarios` estructurado en pestañas fluidas. La primera contiene el listado de miembros del equipo y la segunda presenta la **Matriz de Permisos Dinámicos**, donde el administrador puede visualizar interactivamente la matriz de permisos de los roles principales (`admin`, `staff`, `recepcion`, `mantenimiento`) con preajustes de acceso a pantallas y botones del PMS.
- **Robustecimiento del Pipeline de Invitación y Reenvío de Usuarios:** Rediseño estructural en el flujo de invitaciones de Supabase Auth. El endpoint GET de `api/admin/users/route.ts` ahora cruza dinámicamente y en caliente la tabla pública `public.profiles` con la base de datos interna de usuarios de autenticación `auth.users` mediante privilegios administrativos (`listUsers`), garantizando que **todos los datos de contacto reales** (email y teléfono/celular) se visualicen de inmediato en la tabla de miembros en `/admin/usuarios` sin esperar a que el usuario complete su registro. Se inyectó soporte para capturar e invitar con **Celular / Teléfono de Contacto**, columna de Contacto enriquecida visualmente con íconos premium de correo/teléfono de Stitch UI, y un flujo interactivo de **Reenvío de Invitaciones** en caliente.


## [1.0.1] - 2026-05-25

### Añadido / Mejorado (Enlaces Directos y Vista Centralizada de Reservas en Conflicto)

- **Enlaces Directos en Banners de Alerta Crítica:** Modificación de los banners rojos interactivos animados en el **Dashboard** (`src/app/admin/page.tsx`) y en la **Gestión de Reservas** (`src/app/admin/reservas/page.tsx`). Ahora el nombre de los huéspedes en conflicto con cierres temporales es un `<Link>` interactivo directo que filtra el panel a esa reserva específica al instante, acelerando los tiempos de reubicación del PMS.
- **Pestaña Centralizada de Conflictos en Reservas:** Integración de un sistema de pestañas premium Stitch UI sobre la tabla principal en el panel de reservas.
- **Agrupación y Conteo Reactivo de Incidentes:** Creación de una pestaña dedicada `"⚠️ Reservas en Conflicto"` que calcula y muestra dinámicamente un contador de advertencia rojo pulsante con el total de incidentes activos. Al seleccionarse, la tabla principal se filtra instantáneamente para agrupar únicamente:
  - Reservas con colisiones por **cierres temporales** (`closureConflicts`).
  - Reservas con colisiones por **overbooking o duplicidad de fechas** cruzadas.
- **Barra de Filtro Activo Inteligente con Alternador de Conflictos:** Rediseño completo del banner de filtro de URL (`bookingIdFilter`). Ahora despliega de forma explícita el nombre del huésped filtrado, su cabaña y el rango de fechas. Además, incluye un selector dinámico (`select`) Rancho Stitch UI para alternar instantáneamente entre todas las reservas en conflicto activas de manera ágil y visual.
- **Refresco Reactivo de Conflictos en Tiempo Real:** Corrección en el flujo del PMS; ahora tras confirmar, cancelar, registrar pagos o guardar modificaciones de reservas en la base de datos (incluso a través del modal de confirmación de cancelación), el sistema invoca de forma inmediata `fetchBookings()`. Esto recalcula las colisiones y asegura que los banners superiores de advertencia se limpien y desvanezcan al instante tan pronto como los incidentes sean resueltos en Supabase.
- **Limpieza de Filtrado Multi-Capa:** Garantía de coherencia al mezclar el filtro de URL proveniente del Dashboard con la pestaña de conflictos de forma robusta.

## [1.0.0] - 2026-05-25

### Añadido / Mejorado (Sistema de Cierres y Bloqueos Temporales Parcial y Total)

- **Arquitectura de Base de Datos para Bloqueos:** Creación e integración de la tabla `cabin_closures` en Supabase con RLS habilitada para lectura pública y permisos administrativos de edición, optimizada con índices cronológicos para búsquedas de disponibilidad inmediatas.
- **Cierre Individual y Cierre Total:** Capacidad para configurar bloqueos parciales por rango de fechas para cabañas específicas (mantenciones, reparaciones, etc.) y opción rápida de **Cierre Total** (todas las cabañas a la vez) para vacaciones del Rancho.
- **Bloqueo Estricto de Reservas (Frontend Cliente):** Integración de cierres temporales en la Landing y Checkout públicos. El calendario interactivo (`BookingForm.tsx`) ahora marca los días cerrados como no seleccionables con un estilo visual premium de bloqueo (`bg-gray-100 border border-dashed border-gray-300`) y despliega alertas animadas Stitch UI especificando el motivo del cierre ingresado por el administrador.
- **Bloqueo Estricto de Reservas (Frontend Admin):** Inyección de la misma lógica de deshabilitación y marcado en los calendarios interactivos del modal de creación manual y edición inline de reservas en el PMS.
- **Lógica de Seguridad en Backend (API & Supabase):** Implementación de validaciones a nivel de base de datos y en los métodos de inserción y actualización (`CheckoutForm.tsx`, `createBooking` y `saveEdit`). Bloquea de forma absoluta cualquier intento de inserción de reserva si coincide con un cierre temporal, mostrando mensajes de error descriptivos.
- **Detección Preventiva de Conflictos de Cierre:** Al configurar un cierre, el panel analiza reservas activas en ese rango de fechas y despliega un diálogo confirmatorio detallado advirtiendo las colisiones.
- **Alertas Críticas e Intensas (`🚨`):** Si existe algún conflicto activo entre un cierre y una reserva, el sistema inyecta un banner rojo animado de Stitch UI super llamativo y prioritario en el **Dashboard** y la **Lista de Reservas**, exigiendo la atención del administrador.
- **Apagado Reactivo de Alertas:** Las alertas se desvanecen automáticamente del PMS tan pronto como todas las colisiones sean resueltas (reubicando o cancelando las reservas afectadas, o eliminando el cierre temporal).
- **Módulo de Gestión "Cierres y Bloqueos" en Cabañas:** Nueva pestaña/sección autogestionable premium en la página de Gestión de Cabañas (`src/app/admin/cabanas/page.tsx`) con un formulario intuitivo de bloqueo y tabla dinámica para auditar y remover cierres futuros o en curso.

## [0.9.4] - 2026-05-23

### Añadido / Mejorado (Módulo de Gestión de Landing Page Autogestionable en el PMS)

- **Módulo Administrativo "Gestión de Landing":** Creación de una página exclusiva de administración (`/admin/landing`) protegida para roles `admin` que permite gestionar globalmente el diseño de la Landing Page pública de Rancho Carmelitas de manera centralizada.
- **Autogestión de Hero Banner (Textos y Fondo):** Integración de campos editables en tiempo real para el título y el subtítulo del encabezado del Home. Permite subir de forma independiente una imagen de fondo panorámica al Storage de Supabase, impactando de forma reactiva en el portal.
- **Galería de Momentos Dinámica y Reordenable:** Módulo de administración para el carrusel de la Landing. Permite la subida múltiple de archivos de fotos de instalaciones reales con edición directa del texto alternativo (SEO) y controles interactivos premium de flechas (`▲` / `▼`) para reordenar las imágenes e intercambiar el `order_index` en la base de datos de manera fluida.
- **Nueva Pestaña en Sidebar:** Inyección en el menú lateral administrativo de Next.js (`layout.tsx`) de la pestaña `"Gestión de Landing"` con un ícono interactivo Stitch UI estilizado y validación de permisos de seguridad RBAC.
- **Arquitectura de Base de Datos Separada (v0.9.4):** Diseño del script `schema_update_v3.sql` que implementa la tabla de configuración global única `landing_settings` y la tabla relacional de fotos `landing_gallery` con seguridad de filas (RLS) habilitada para lectura pública y control de escritura administrativa.
- **Lógica Defensiva de Fallback Local:** Integración de bloques robustos de interceptación `try-catch` en la Landing pública (`src/app/page.tsx`). Si la base de datos no tiene las nuevas tablas creadas, el sistema atrapa el error y de forma automática usa el fallback de fotos locales estáticas en `/public/gallery` y textos por defecto, garantizando que el portal permanezca 100% estable y visible sin interrupciones del servicio.

## [0.9.3] - 2026-05-23

### Añadido / Mejorado (Gestión Diferenciada de Fotos de Portada y Galería en el PMS)

- **Cargador Dedicado de Portada Principal:** Incorporación de una sección exclusiva e independiente en el panel de administración (creación y edición inline) para subir la **Foto de Portada Principal** oficial de cada cabaña (`image_url` en Supabase). Cuenta con previsualizaciones interactivas locales y persistidas en la nube y la indicación de su tamaño ideal sugerido (**Aspecto 3:2, ej: 1200x800 px**).
- **Badges de Ayuda Visual Inteligentes en Galería:** Rediseño completo del panel de carga de la galería de fotos. Incorpora un banner instructivo de posicionamiento de imágenes y badges dinámicos en tiempo real sobre las miniaturas que clasifican la **Primera Foto** de la galería combinada como `🌌 BANNER HERO` (**Recomendado: 1920x1080 px, 16:9/21:9**) y las **Fotos 2 en adelante** como `🖼️ CARRUSEL` (**Recomendado: 1200x800 px, 3:2**), reflejando con precisión matemática y visual el despliegue del portal público.
- **Limpieza de Sintaxis TSX:** Saneamiento y validación de las etiquetas React y el flujo de estados condicionales en el formulario de edición inline para evitar warnings de consola y fallos de compilación con Turbopack.

## [0.9.2] - 2026-05-23

### Añadido / Mejorado (Gestión Operativa de Reservas y Cancelación Multicanal)

- **Expiración de 24 Horas con Acción Rápida:** Implementación de la visualización y alerta para reservas pendientes que superen las 24 horas de antigüedad desde su creación sin registrar abono. Se muestra un badge interactivo vibrante `⏰ Expirada (+Xh)` y un botón rápido de acción *"⏳ Expirar y Liberar"* que redirige automáticamente al flujo de cancelación multicanal.
- **Resolución y Priorización de Conflictos de Fechas (Overbooking):** Sistema inteligente de colisiones que cruza reservas no canceladas de una misma cabaña. Se establece prioridad absoluta para la reserva confirmada primero (`confirmed_at` más antiguo) o en su defecto la creada primero (`created_at` más antiguo). La reserva secundaria de menor prioridad despliega un banner de alerta rojo animado de Stitch UI informando el conflicto. Se integró un control interactivo `📢 Marcar: Ya le avisé` que persiste el estado en Supabase (`admin_notified_conflict`), cambiando de inmediato a un banner verde mitigado de huésped notificado.
- **Flujo de Cancelación Multicanal Interactivo:** Nuevo modal Stitch UI premium al cancelar o expirar una reserva que ofrece la opción de enviar correo electrónico oficial de cancelación (Resend), abrir WhatsApp Web con un mensaje cortés personalizado y pre-redactado de acuerdo a la razón del desestimiento (por vencimiento de 24h, colisión de fechas, u otros), o ambas opciones en paralelo.
- **Plantilla de Correo de Cancelación Oficial:** Creación del componente `CancelationEmailTemplate` en `src/components/emails/CancelationTemplate.tsx` y el endpoint `/api/send-cancelation` para el envío transaccional automático utilizando Resend, respetando los estándares de maquetación y de privacidad corporativa del Rancho.
- **Hotfix de Carga de Imagen en Checkout (v0.9.2):** Corrección del error de consola de Next.js/React: *"An empty string ("") was passed to the src attribute"*. Se implementó un renderizado condicional en `CheckoutForm.tsx` para evitar que cabañas de prueba con `imageUrl` vacío o nulo pasen una cadena vacía a la propiedad `src` del componente de imagen, desplegando en su lugar un elegante contenedor de marcador de posición (placeholder) gris premium con un ícono y texto descriptivo.

## [0.9.1] - 2026-05-23

### Añadido / Mejorado (Refinamiento de Capacidad y Canales de Venta del PMS)

- **Bloqueo Estricto de Capacidad:** Exceder la capacidad de la cabaña (capacidad base + adicionales) ahora bloquea de forma rígida y absoluta el guardado de la reserva manual en el PMS. Se ha removido por completo la opción interactiva de anulación ("Autorizar sobrecapacidad") y el botón de guardado en el formulario se deshabilita automáticamente con una advertencia en rojo absoluto. También valida en el submit para mayor seguridad.
- **Página de Canales Independiente:** La administración autogestionable de plataformas y comisiones externas de venta se ha reubicado en su propia ruta exclusiva `/admin/configuracion` bajo una interfaz Stitch UI premium, agregando un acceso directo dedicado ("Canales de Venta" con ícono de conector `🔌`) en el Sidebar de navegación del PMS.
- **Saneamiento de la Página de Configuraciones:** La vista de configuraciones globales fue limpiada a fondo de secciones duplicadas de plataformas, manteniéndose fiel a su propósito original (datos de contacto de WhatsApp, correo, dirección, teléfono y empresa).
- **Hotfix de Inputs Controlados:** Resolución del warning/error de React en la página de administración de reservas que indicaba *"A component is changing an uncontrolled input to be controlled"*. Se introdujeron operadores de coalescencia nula (`?? ''`) en la asignación de `editForm` (como `plataforma_comision_aplicada`, `admin_comision_porcentaje` y `admin_notes`) al iniciar la edición y directamente en las propiedades de renderizado JSX. Esto previene que registros históricos de reservas con valores `null` en Supabase rompan el control del formulario en React al momento de su apertura.
- **Referencia Financiera en Registro de Pago:** Integración de la visualización en tiempo real del *Total Neto* de la reserva junto al valor *Sugerido (50%)* en el modal de confirmación y registro de pago. Esto provee al administrador de toda la información de cobro de un vistazo rápido sin abandonar el modal.
- **Calendario Interactivo Premium en Edición:** Integración de la interfaz Stitch UI de calendario de ocupación en la edición de reservas inline. Realiza consultas a Supabase de los días ocupados para la cabaña, excluyendo la reserva que se está editando para evitar autoconflictos, permitiendo al administrador extender, mover o conservar las fechas con absoluta flexibilidad y con el mismo estándar de UX de la creación.

## [0.9.0] - 2026-05-23

### Añadido / Mejorado (Control de Capacidad, Calendario Interactivo y Configuración de Canales)

- **Calendario Interactivo Premium en Reservas Manuales:** Integración de la elegante interfaz de calendario Stitch UI en el modal de reserva manual del PMS. Consulta en tiempo real las reservas existentes en Supabase para la cabaña elegida y deshabilita/marca en rojo tachado (`bg-red-50 text-red-400 line-through`) las fechas ocupadas para evitar overbookings accidentales, vinculando la selección reactiva a los campos de fecha de solo lectura.
- **Control de Capacidad y Límite de Huéspedes:** Obtención dinámica de la capacidad y adicionales máximos de la cabaña. Si la cantidad ingresada la supera, se muestra un banner de advertencia visual rojo y se bloquea el guardado a menos que el administrador autorice de forma explícita mediante una casilla interactiva de *"Autorizar sobrecapacidad (Reserva de Emergencia)"*.
- **Descuento Unificado de Tipo/Valor en Modal:** Implementación de la selección de descuento porcentual (`%`) y descuento fijo (`$`) en el modal de creación manual de reservas. Realiza la conversión matemática automática a pesos y agrega la información del porcentaje en las notas administrativas de forma transparente.
- **Desacoplamiento Estricto de IVA:** Modificación de la lógica financiera para que el IVA (19%) dependa única y exclusivamente de la casilla *"Suma 19% de IVA para Cálculo de Bruto"*, permitiendo que las reservas asociadas a plataformas o huéspedes directos se calculen sin IVA si el administrador desmarca la casilla.
- **Panel Autogestionable de Configuración de Canales:** Enriquecimiento de la página `/admin/configuraciones` con una sección dedicada premium para agregar y eliminar canales/plataformas con sus respectivas comisiones por defecto en Supabase. Las comisiones ingresadas aquí se propagan automáticamente al selector de plataforma de la reserva manual.

## [0.8.1] - 2026-05-22

### Corregido / Mejorado (Reserva Manual y Desglose Financiero)

- **Remoción de Alertas Restrictivas:** Eliminación de los paneles visuales de overbooking ("Cabaña Ocupada") y capacidad ("Capacidad Máxima Excedida") en la creación de reservas manuales. Se quitó el bloqueo por `alert` en el `onSubmit` del formulario para conceder control y libertad total al administrador.
- **Autopreferencia de Tarifas Reactiva:** Modificación de los inputs de selección de cabaña, fechas, adultos y niños en el modal de reserva manual para usar el helper reactivo `handleCreateFormChange`, garantizando que al cambiar de cabaña o fechas se auto-rellene de forma inmediata el precio base oficial de la cabaña (calculado mediante `calcularTarifaOficial`), permitiendo su edición manual posterior.
- **Saneamiento de Sintaxis JSX:** Reparación completa del bloque roto al pie del modal de reservas manuales (línea de notas administrativas y fragmentos JSX residuales corruptos) que provocaba errores de renderizado/compilación en Next.js.
- **Desglose de Previsualización Avanzada:** Adición de la visualización del campo `Precio Bruto (Sin IVA)` en el desglose del huésped en el modal manual, permitiendo previsualizar los cálculos de IVA y comisiones tal como se hace en la edición inline de la tabla de reservas.

## [0.8.0] - 2026-05-22

### Añadido / Mejorado (Evolución de Cobros y Liquidación)

- **Sistema Parametrizable de Comisiones:** Creación e integración de la tabla `plataformas` en Supabase para almacenar canales de reserva (Booking, Airbnb, etc.) con sus comisiones por defecto en %.
- **Campos Estáticos en Reservas:** Modificación de la tabla `bookings` para registrar estáticamente `plataforma_id`, `plataforma_comision_aplicada` (el porcentaje específico al reservar) y `admin_comision_porcentaje` (comisión de administración interna).
- **Selector de Plataforma al Editar/Crear:** Carga relacional en la UI de reservas de las plataformas disponibles. Al seleccionar una plataforma, se pre-rellena el porcentaje sugerido, con opción de sobreescritura manual.
- **Cálculo Dinámico sobre Precio Bruto:** Lógica en frontend para calcular la comisión de plataforma sobre el Precio Bruto de la reserva (antes de IVA, dividiendo por 1.19 si la reserva requiere factura en base a las regulaciones de Chile).
- **Ficha de Liquidación Interna Privada:** Incorporación en el detalle de la reserva de una tarjeta interactiva en tiempo real ("Ficha de Liquidación") exclusiva para administradores. Calcula la comisión de administración sobre el Total (post-IVA) y el pago neto estimado al dueño.
- **Visualización de Origen en la Lista de Reservas:** Etiquetas personalizadas e interactivas en la tabla de reservas para identificar de inmediato si es una reserva directa (`👤 Directo`) o externa (`🔌 Booking`, `Airbnb`, etc.).
- **Micro-ficha de Liquidación Discreta:** Bloque de uso interno privado desplegado directamente en la columna "Total Pagar" si la reserva cuenta con comisiones registradas.
- **Modal Premium de Creación Manual:** Formulario premium de registro de reservas externas bajo el estándar Stitch UI (bordes de 12px, Inter, color `#11d442`). Incluye los datos del huésped, fechas de estadía, requiere boleta/factura y una sección interactiva de previsualización de costos y liquidación en tiempo real.
- **Desglose de Comisión Externa en Correos:** Modificación de `PaymentConfirmationTemplate.tsx` (Resend) para presentar al cliente el cobro de la comisión de servicio externa de la plataforma en base a su precio bruto.
- **Garantía de Privacidad Absoluta:** Exclusión rigurosa de la comisión de administración interna en las plantillas y flujos de envío de correos electrónicos.

## [0.7.4] - 2026-05-20

### Añadido / Mejorado (QA Parte 4)

- **Redondeo Inteligente de Tarifas:** Implementación de redondeo automático hacia abajo (al múltiplo de 1000 más cercano) en el precio total de las reservas.
- **Desglose de Descuentos por Redondeo:** Visualización clara y transparente del "Descuento por redondeo" tanto en la vista previa del cliente (`BookingForm`) como en el resumen de confirmación del checkout (`CheckoutForm`).
- **Formatos Premium de Moneda:** Incorporación de formato de números localizado con separador de miles en los resúmenes financieros para una estética impecable.
- **Sugerencia de Abono en Confirmación:** Al momento de registrar un pago para confirmar la reserva en el PMS, el sistema calcula de forma dinámica y pre-rellena el campo del abono con el 50% recomendado del saldo neto a pagar, incluyendo un mensaje descriptivo.
- **Diferenciación de Reservas en Calendario:** Visualización avanzada con código de colores en el calendario del Dashboard para distinguir claramente entre reservas Pendientes (Amarillo `🟡`), Confirmadas sin abono (Naranja `🟠`), Abonadas parcialmente al 50% (Verde `🟢`), Totalmente Pagadas (Azul `🔵`), y Conflictos de Overbooking (Rojo/Alerta `⚠️` / `🔴`). Actualización de la leyenda visual del pie del calendario.
- **Navegación Interactiva de Reservas:** El nombre del huésped en el calendario y en la lista de llegadas inminentes del Dashboard ahora es un enlace interactivo. Al hacer clic, redirige al administrador a la vista de reservas filtrando automáticamente por esa reserva específica.
- **Banner de Filtro Activo:** Implementación de un banner informativo animado de color azul en la sección de reservas cuando hay un filtro por ID activo, permitiendo restablecer la vista de todas las reservas con un solo clic.
- **Nombre de Huésped y Cabaña en Calendario:** Las tarjetas en el calendario del Dashboard ahora muestran la información en formato `Huésped: Cabaña` (ej. `Juan Pérez: Suite del Lago`) en lugar de solo el nombre de la cabaña, permitiendo al administrador identificar de un vistazo a quién pertenece cada reserva.


## [0.7.3] - 2026-05-20

### Añadido / Mejorado (QA Parte 3)

- **Gestión Avanzada de Huéspedes:** Añadida configuración por cabaña para el número máximo de huéspedes adicionales y el porcentaje de cobro extra por persona.
- **Facturación Dinámica:** El sistema de reservas y checkout ahora calcula y desglosa automáticamente el costo de los huéspedes adicionales en el total de la reserva.
- **Configuraciones Globales:** Nueva pantalla de configuración en el panel de administrador para modificar variables globales, comenzando con el número de WhatsApp de contacto.
- **Descuentos Administrativos:** Añadida funcionalidad en el panel de reservas para que los administradores puedan aplicar descuentos manuales y añadir notas a reservas existentes.

## [0.7.2] - 2026-05-20
### Corregido / Mejorado (QA Parte 2)

- **Límite Dinámico de Huéspedes:** Ahora el formulario de reserva impide matemáticamente seleccionar un total de huéspedes mayor a la capacidad máxima de la cabaña + 2 (reservado para cargos extras).
- **Validación Estricta:** El formulario de Checkout ahora impide por completo enviar la reserva si no hay datos de contacto reales en Nombre, Correo y Teléfono (evitando envíos vacíos).
- **Dashboard Administrativo:** El teléfono del huésped ahora es visible en la lista de reservas para facilitar el contacto rápido por WhatsApp.

## [0.7.1] - 2026-05-20
### Corregido / Mejorado (QA Parte 1)

- **Selector de Huéspedes:** Reemplazo de dropdowns nativos en formulario de reservas por un diseño personalizado y animado.
- **Flujo de Facturación:** Inclusión de campos obligatorios (RUT, Razón Social, Giro) al solicitar Boleta/Factura durante el Checkout.
- **Validación de Correo:** Nuevo campo de confirmación de email para evitar errores de contacto.
- **Contacto Proactivo:** Agregado botón de WhatsApp en la página de éxito de reserva para facilitar la gestión del abono.

## [0.7.0] - 2026-03-19
### Agregado

- **Sincronización con GitHub:** Preparación y subida del repositorio oficial a GitHub.
- **Documentación Actualizada:** Revisión de `GEMINI.md`, `README.md` y `CHANGELOG.md` para reflejar el estado actual del proyecto.

## [0.6.2] - 2026-03-18

### Mejorado

- **Calidad de Imágenes HD:** Sustitución de capturas de baja resolución por fotografías profesionales de alta definición (3000x2000) obtenidas de fuentes oficiales (Booking.com).
- **Contenido Auténtico:** Selección rigurosa de fotos de instalaciones reales y huéspedes disfrutando, sin textos publicitarios.

## [0.6.1] - 2026-03-18


### Corregido

- **Sustitución de Contenido IA por Real:** Reemplazo de todas las imágenes generadas artificialmente por fotografías auténticas capturadas de las redes sociales oficiales.
- **Transparencia Visual:** Ajuste de textos para reflejar fielmente las instalaciones reales del Rancho.

## [0.6.0] - 2026-03-18


### Agregado

- **Contenido Real de Redes Sociales:** Integración de información extraída de Instagram y Facebook (Pullally, Papudo).
- **Imágenes Premium Personalizadas:** Sustitución de placeholders genéricos por recursos visuales generados por IA que reflejan la arquitectura y entorno real del Rancho (Cabañas, Piscina, Bosque).
- **Sello de Confianza SERNATUR:** Inclusión visual del registro oficial № 71034 para validación de servicios turísticos.
- **Galería Local:** Implementación de una estructura de archivos en `public/gallery` para manejo de recursos multimedia del sitio.

## [0.5.0] - 2026-03-14

### Agregado
- **Gestión de Usuarios y Roles (RBAC):** Sistema centralizado para administrar el equipo del Rancho.
- **Roles Admin/Staff:** Diferenciación de permisos; solo administradores pueden gestionar usuarios e invitaciones.
- **Invitaciones por Email:** Pipeline seguro usando Supabase Admin API para invitar nuevos colaboradores.
- **Perfiles Dinámicos:** El panel ahora reconoce y saluda al usuario logueado con su nombre real y rol.
- **Seguridad de API:** Endpoints administrativos protegidos mediante validación de sesión y rol en el servidor.

## [0.4.0] - 2026-03-14
### Agregado
- **Galería de Cabañas (Supabase Storage):** Integración nativa con Supabase Storage para subir, almacenar y eliminar archivos físicos (JPG, PNG) directamente desde el panel administrativo.
- **Carrusel Frontend:** Incorporación de un *slider horizontal* en la vista pública de cada cabaña para exhibir la galería completa.
- **Píldoras de Amenidades:** Nuevo seleccionador interactivo visual para amenidades (Wi-Fi, Jacuzzi, etc.) en el CMS.
- **Prevención de Conflictos de Fechas:** Lógicas para inhabilitar visualmente fechas bloqueadas con un widget de calendario customizado.
- **Configuración de Seguridad:** Reglas RLS insertadas en Supabase Storage (Upload Access / Public Access).

## [0.3.0] - 2026-03-13
### Agregado
- **Panel Administrativo (PMS):** Dashboard central para gestión de la propiedad.
- **Autenticación Segura:** Sistema de login protegido con Supabase Auth y Middleware de Next.js.
- **Gestión de Reservas:** Tabla interactiva capaz de cambiar estados (Pendiente, Confirmada, Cancelada).
- **Gestión de Cabañas:** Interfaz para editar precios, nombres y activar/desactivar alojamientos.
- **Seguridad:** Migración a `@supabase/ssr` para manejo avanzado de sesiones por cookies.

## [0.2.1] - 2026-03-13
### Agregado
- Integración completa con **Resend** para notificaciones por correo electrónico.
- Plantilla de correo premium diseñada con `@react-email/components`.
- Sistema de logs de depuración para la API de correos (activado durante desarrollo).

### Corregido
- Error de renderizado de componentes React en el servidor mediante la instalación de `@react-email/render`.
- Problemas de conectividad de API mediante la validación de variables de entorno en runtime.

## [0.2.0] - 2026-03-13
### Agregado
- Integración con **Supabase** para datos de cabañas y reservas.
- Carga dinámica de cabañas desde la base de datos en Home y Detalle.
- Flujo de reservación funcional: ahora se guardan los datos del cliente en la tabla `bookings`.
- Página de éxito (`/checkout/success`) con código de referencia único.
- Selector de huéspedes dividido en Adultos y Niños.
- Lógica condicional para solicitar edades de niños si aplica.
- Opción de "Otro motivo" en el formulario de viaje con campo de texto expansible.

### Cambios
- Rediseño de selectores de fecha en la vista de cabaña para una mejor UX.
- Reemplazo de todos los datos estáticos (Mocks) por consultas directas a Supabase.

---

## [v0.1.0] - 2024-03-13
### Inicial
- Estructura base del proyecto con Next.js y Tailwind CSS.
- Vistas de Landing Page, Detalle de Cabaña y Checkout (Maquetación).
- Configuración de componentes base (Navbar, Footer, Button).
