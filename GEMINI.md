# Proyecto Rancho Carmelitas - GEMINI

Guía arquitectónica viva, mapa de módulos y convenciones del proyecto Rancho Carmelitas para asistencia de IA.

- **Versión actual:** `v2.7.0` *(el historial cronológico completo de cambios vive exclusivamente en [CHANGELOG.md](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/CHANGELOG.md))*.
- **Documentación extendida:** [Portal Maestro](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/README.md) · [Runbooks Técnicos](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/tecnica/) · [Manuales PMS](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/usuario/) · [Auditoría EGM](file:///c:/Users/Petazo/Desktop/Pagina%20rancho%20Carmelitas/rancho-carmelitas-web/documentacion/auditoria-egm/).

---

## 1. Stack Tecnológico

- **Framework Web:** Next.js (App Router) + TypeScript
- **Estilos:** Tailwind CSS + Vanilla CSS (UI premium con microinteracciones)
- **Base de Datos & Auth:** Supabase (PostgreSQL + Row Level Security + Supabase Auth)
- **Pagos Online:** Mercado Pago (`@mercadopago` / webhook + sync idempotente)
- **Emails Transaccionales:** [Resend](https://resend.com/) con plantillas React Email
- **Despliegue:** [Vercel](https://vercel.com) (`ranchocarmelitas.com`)

---

## 2. Decisiones de Diseño (Stitch UI)

- **Tipografía:** Inter
- **Color Principal:** `#11d442` (Verde Rancho)
- **Bordes:** `ROUND_TWELVE` (Radios de `12px`)
- **Estética:** Premium, responsiva, moderna y con microinteracciones.

---

## 3. Convenciones de Desarrollo

- **Idioma:** Todo el código comentado, documentación, `README.md`, `CHANGELOG.md` y mensajes de commit deben redactarse en **español**.
- **Flujo de Trabajo (Ramas Git):**
  - Todo desarrollo, prueba o mejora se realiza en la rama **`test`** (o ramas temporales `feature/*` / `fix/*` nacidas desde `test`). Nunca editar ni commitear directamente en `master`.
  - **`master`** representa producción (`ranchocarmelitas.com`) y solo recibe cambios validados desde `test` vía **Pull Request** en GitHub.
  - Desarrollar y verificar tipos/build en local según solicitud del usuario.
  - Registrar cambios funcionales y versiones en `CHANGELOG.md` (no duplicar historial en este archivo).
  - Actualizar este `GEMINI.md` únicamente cuando cambie la arquitectura, reglas globales o el mapa de módulos.
- **Seguridad y Privacidad (Zero-Trust):**
  - Tablas sensibles (`bookings`, `event_quotes`, etc.) protegidas por RLS; consultas públicas vía RPCs seguras (`get_occupied_dates`, `check_dates_overlap`, `create_public_booking`, `create_public_event_quote`).
  - Endpoints administrativos y de despacho de correo protegidos con `isStaffOrAdmin()` en `src/lib/server-auth.ts`.
  - No exponer motivos internos (`cabin_closures.reason`) en vistas públicas.

---

## 4. Mapa Rápido de Módulos (`src/`)

### A. Vistas Públicas (`src/app/`)
- `/` (`page.tsx`, `layout.tsx`): Landing principal, SEO/JSON-LD, Open Graph, Hero, Galería, Equipo y Contacto.
- `/cabins/[id]/page.tsx`: Detalle de cabaña, pestañas y calendario de reserva (`BookingForm.tsx`, `CabinDetailTabs.tsx`).
- `/checkout/[id]/page.tsx` y `/checkout/success/page.tsx`: Checkout de cabañas (`CheckoutForm.tsx`) y confirmación.
- `/reserva/page.tsx` y `/reserva/[id]/page.tsx`: Consulta y seguimiento de reserva.
- `/recinto-completo/page.tsx` y `/recinto-completo/pago/page.tsx`: Arriendo exclusivo de recinto 8h y cotizador dinámico (`VenueQuoteForm.tsx`).
- `/reglamento/page.tsx` y `/privacidad/page.tsx`: Reglamento de convivencia y política de privacidad (Ley N° 19.628).
- `/login/page.tsx`: Acceso al PMS, recuperación de contraseña (PKCE + implícito).
- `src/app/robots.ts`, `src/app/sitemap.ts`, `src/app/not-found.tsx`: SEO y 404.

### B. Panel Administrativo PMS (`src/app/admin/`)
- `/admin/page.tsx` y `/admin/layout.tsx`: Dashboard operativo, calendario mensual, llegadas y navegación móvil.
- `/admin/reservas/page.tsx`: Gestión unificada de reservas (cabañas y recinto completo), pagos múltiples, check-in/out, conflictos y reporte SII (`AdminEventQuotes.tsx` para eventos).
- `/admin/cabanas/page.tsx`: CRUD de cabañas, galería, cierres temporales y housekeeping.
- `/admin/canales/page.tsx`: Canales de venta y comisiones (`plataformas`).
- `/admin/configuraciones/page.tsx` y `/admin/configuracion/page.tsx`: Parámetros globales (`settings`), reglas de reserva/anticipación y tramos tarifarios de recinto.
- `/admin/landing/page.tsx`: Gestión modular por pestañas de Hero, galerías, logo, textos y equipo.
- `/admin/usuarios/page.tsx`: RBAC (`admin`, `staff`), invitaciones y bloqueo de colaboradores.
- `/admin/auditoria/page.tsx`: Bitácora histórica en lenguaje natural (`audit_logs`).
- `/admin/desarrollo/page.tsx` e `/admin/infraestructura/page.tsx`: Roadmap/bugs con Drag & Drop e infraestructura.

### C. APIs Backend (`src/app/api/`)
- **Mercado Pago:** `mercadopago/create-preference`, `mercadopago/event-preference`, `mercadopago/webhook`, `mercadopago/sync`.
- **Correos (Resend):** `send-confirmation`, `send-payment-confirmation`, `send-cancelation`, `send-checkout-thankyou`, `send-event-quote-email`.
- **Administración:** `admin/users/route.ts`.

### D. Librerías, Middleware y Plantillas (`src/lib/`, `src/components/`)
- `src/middleware.ts`: Protección de rutas `/admin/*` y sesión SSR.
- `src/lib/booking-rules.ts`: Reglas centralizadas de mínimo de noches y días de anticipación.
- `src/lib/supabase.ts`, `src/lib/supabase-admin.ts`, `src/lib/server-auth.ts`, `src/lib/database.types.ts`: Clientes Supabase, RBAC y tipado.
- `src/lib/mercadopago.ts`, `src/lib/send-event-emails.tsx`, `src/lib/image-compress.ts`: Integraciones y utilidades.
- `src/components/emails/`: `ConfirmationTemplate.tsx`, `PaymentConfirmationTemplate.tsx`, `CancelationTemplate.tsx`, `CheckoutThankYouTemplate.tsx`, `EventQuoteTemplates.tsx`.
- `src/components/ui/`: `BookingForm.tsx`, `CheckoutForm.tsx`, `VenueQuoteForm.tsx`, `CabinCard.tsx`, `CabinDetailTabs.tsx`, `LandingNavbar.tsx`, `Logo.tsx`, `RulesModal.tsx`, `SocialSection.tsx`, `TeamSection.tsx`, `Button.tsx`.

### E. Base de Datos y Scripts
- `database/`: Esquemas SQL vigentes y carpeta `database/history/` con parches históricos.
- `supabase/` y `migration/`: Configuración Supabase y utilidades de carga histórica (`importador.js`).
- **Tablas clave:** `cabins`, `bookings`, `booking_payments`, `cabin_closures`, `event_quotes`, `event_payments`, `plataformas`, `settings`, `landing_settings`, `landing_gallery`, `profiles`, `audit_logs`, `desarrollo_ideas`.

---

## 5. Gobernanza de Diseño Responsivo y Adaptabilidad (PC, Tablet, Celular)

Cualquier desarrollo, refactorización o corrección en el código del Rancho Carmelitas debe cumplir estrictamente con estos estándares:

1. **Enfoque Adaptativo Completo:**
   - **Móvil (< 768px):** Uso vertical táctil con una sola mano, navegación simplificada, fuentes legibles sin zoom y scrollers horizontales acotados.
   - **Tablet (768px - 1024px):** Layouts en 2 columnas optimizando espacio e interacción táctil/puntero.
   - **PC / Laptops (>= 1024px):** Layouts en 3+ columnas simétricas, sin elementos sobredimensionados y con micro-animaciones hover.

2. **Evitar el Desborde Horizontal Global:**
   - Prohibido usar anchos rígidos en píxeles que excedan el viewport móvil (ej: `w-[800px]`).
   - En contenedores `flex-row` que contengan scrollers, tablas anchas o elementos `flex-shrink-0`, aplicar obligatoriamente `min-w-0` al contenedor flex principal.

3. **Uso de Clases Responsivas Nativas de Tailwind CSS:**
   - Usar prefijos responsivos en grids (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3`), flexbox (`flex-col lg:flex-row`), espaciados y tipografía.
   - Controlar la relación de aspecto de imágenes fluidas con `aspect-*` (`aspect-[4/3]`, `aspect-video`, etc.) en lugar de alturas fijas rígidas.
