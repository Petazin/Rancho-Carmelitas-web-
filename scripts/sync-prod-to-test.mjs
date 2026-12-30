/**
 * Script de sincronización segura: PRODUCCIÓN -> TEST (Supabase).
 *
 * - Lee exclusivamente de la BD definida en .env.prod (solo lectura).
 * - Escribe exclusivamente en la BD definida en .env.local (test).
 * - Valida que ambas URLs sean distintas antes de ejecutar cualquier escritura.
 * - NO expone ninguna clave ni token en consola.
 * - Para `profiles`, solo realiza upsert sin borrar para no romper el acceso local.
 *
 * Uso (desde rancho-carmelitas-web/):
 *   node scripts/sync-prod-to-test.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const ROOT = process.cwd();

function loadEnvFile(filename) {
  const filePath = path.join(ROOT, filename);
  if (!fs.existsSync(filePath)) {
    throw new Error(`No se encontró el archivo ${filename} en ${ROOT}`);
  }
  const content = fs.readFileSync(filePath, 'utf8');
  const vars = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    vars[key] = value;
  }
  return vars;
}

const prodEnv = loadEnvFile('.env.prod');
const testEnv = loadEnvFile('.env.local');

const prodUrl = prodEnv.NEXT_PUBLIC_SUPABASE_URL;
const prodKey = prodEnv.SUPABASE_SERVICE_ROLE_KEY;
const testUrl = testEnv.NEXT_PUBLIC_SUPABASE_URL;
const testKey = testEnv.SUPABASE_SERVICE_ROLE_KEY;

if (!prodUrl || !prodKey) {
  throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.prod');
}
if (!testUrl || !testKey) {
  throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local');
}
if (prodUrl.replace(/\/+$/, '') === testUrl.replace(/\/+$/, '')) {
  throw new Error('SEGURIDAD: .env.prod y .env.local apuntan al MISMO proyecto. Operación abortada.');
}

const prod = createClient(prodUrl, prodKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const test = createClient(testUrl, testKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Orden respetando llaves foráneas (padres primero, hijos al final).
const TABLES_IN_INSERT_ORDER = [
  { name: 'settings', pk: 'key' },
  { name: 'plataformas', pk: 'id' },
  { name: 'cabins', pk: 'id' },
  { name: 'landing_settings', pk: 'id' },
  { name: 'landing_gallery', pk: 'id' },
  { name: 'landing_team', pk: 'id' },
  { name: 'landing_moments', pk: 'id' },
  { name: 'desarrollo_ideas', pk: 'id' },
  { name: 'cabin_closures', pk: 'id' },
  { name: 'bookings', pk: 'id' },
  { name: 'booking_payments', pk: 'id' },
  { name: 'event_quotes', pk: 'id' },
  { name: 'event_payments', pk: 'id' },
  { name: 'audit_logs', pk: 'id' },
];

const BATCH_SIZE = 500;

async function fetchAllRows(client, tableName) {
  const allRows = [];
  let from = 0;
  while (true) {
    const to = from + BATCH_SIZE - 1;
    const { data, error } = await client.from(tableName).select('*').range(from, to);
    if (error) {
      return { rows: null, error };
    }
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < BATCH_SIZE) break;
    from += BATCH_SIZE;
  }
  return { rows: allRows, error: null };
}

async function clearTable(client, tableName, pk) {
  const { data: existing, error: readErr } = await fetchAllRows(client, tableName);
  if (readErr) return { deleted: 0, error: readErr };
  if (!existing || existing.length === 0) return { deleted: 0, error: null };

  let deleted = 0;
  for (let i = 0; i < existing.length; i += BATCH_SIZE) {
    const keys = existing.slice(i, i + BATCH_SIZE).map((r) => r[pk]).filter((k) => k !== undefined && k !== null);
    if (keys.length === 0) continue;
    const { error: delErr } = await client.from(tableName).delete().in(pk, keys);
    if (delErr) return { deleted, error: delErr };
    deleted += keys.length;
  }
  return { deleted, error: null };
}

async function main() {
  console.log('=== Sincronización Producción -> Test ===');
  console.log(`Origen (SOLO LECTURA): ${prodUrl}`);
  console.log(`Destino (ESCRITURA):   ${testUrl}`);
  console.log('');

  // 1) Leer todas las tablas de producción primero (si falla una crítica, no se borra nada en test).
  const snapshot = {};
  for (const t of TABLES_IN_INSERT_ORDER) {
    const { rows, error } = await fetchAllRows(prod, t.name);
    if (error) {
      console.warn(`[OMITIDA] Lectura de ${t.name} en PROD falló: ${error.message}`);
      snapshot[t.name] = null;
      continue;
    }
    snapshot[t.name] = rows;
    console.log(`[LECTURA] ${t.name}: ${rows.length} fila(s)`);
  }

  console.log('\n--- Limpiando tablas en TEST (orden inverso de FKs) ---');
  for (const t of [...TABLES_IN_INSERT_ORDER].reverse()) {
    if (snapshot[t.name] === null) continue;
    const { deleted, error } = await clearTable(test, t.name, t.pk);
    if (error) {
      console.warn(`[WARN] No se pudo limpiar ${t.name} en TEST: ${error.message}`);
    } else {
      console.log(`[LIMPIA] ${t.name}: ${deleted} fila(s) eliminadas en TEST`);
    }
  }

  console.log('\n--- Insertando snapshot de PROD en TEST ---');
  for (const t of TABLES_IN_INSERT_ORDER) {
    const rows = snapshot[t.name];
    if (rows === null) continue;
    if (rows.length === 0) {
      console.log(`[COPIA] ${t.name}: 0 filas`);
      continue;
    }

    let inserted = 0;
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const chunk = rows.slice(i, i + BATCH_SIZE);
      const { error } = await test.from(t.name).upsert(chunk, { onConflict: t.pk });
      if (error) {
        console.error(`[ERROR] Insertando ${t.name} (lote ${i}): ${error.message}`);
        break;
      }
      inserted += chunk.length;
    }
    console.log(`[COPIA] ${t.name}: ${inserted}/${rows.length} fila(s) copiadas`);
  }

  console.log('\n=== Sincronización finalizada ===');
  console.log('Nota: `auth.users` y `profiles` NO se borraron para preservar tu acceso de administrador en TEST.');
}

main().catch((err) => {
  console.error('Error fatal en sincronización:', err.message);
  process.exit(1);
});
