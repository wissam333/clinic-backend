// sync-backend/server.js
import dotenv from "dotenv";
dotenv.config();

import express from "express";
import pg from "pg";
import cors from "cors";
import rateLimit from "express-rate-limit";

const { Pool } = pg;
const app = express();

const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT ?? "5432"),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  ssl: { rejectUnauthorized: false },
});

// ── Clinic Supabase DDL (run manually or via seed endpoint) ───────────────
const CLINIC_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS patients (
  id                 TEXT    PRIMARY KEY,
  name               TEXT    NOT NULL,
  phone              TEXT,
  sex                TEXT,
  age                INTEGER,
  date_of_birth      TEXT,
  medical_history    TEXT,
  surgical_history   TEXT,
  chronic_meds       TEXT,
  address            TEXT,
  notes              TEXT,
  total_visits       INTEGER DEFAULT 0,
  first_visit        TEXT,
  last_visit         TEXT,
  family_group       TEXT,
  version            INTEGER NOT NULL DEFAULT 1,
  created_at         TEXT    DEFAULT (now()),
  updated_at         TEXT    DEFAULT (now()),
  _deleted           INTEGER DEFAULT 0,
  synced_at          TEXT
);

CREATE TABLE IF NOT EXISTS visits (
  id                 TEXT    PRIMARY KEY,
  patient_id         TEXT    NOT NULL,
  appointment_id     TEXT,
  visit_date         TEXT    DEFAULT (now()),
  chief_complaint    TEXT,
  clinical_exam      TEXT,
  differential_diags TEXT,
  diagnosis          TEXT,
  treatment_plan     TEXT,
  session_number     INTEGER,
  total_sessions     INTEGER,
  status             TEXT    NOT NULL DEFAULT 'active',
  notes              TEXT,
  created_by         TEXT,
  version            INTEGER NOT NULL DEFAULT 1,
  created_at         TEXT    DEFAULT (now()),
  updated_at         TEXT    DEFAULT (now()),
  _deleted           INTEGER DEFAULT 0,
  synced_at          TEXT
);

CREATE TABLE IF NOT EXISTS visit_images (
  id          TEXT    PRIMARY KEY,
  visit_id    TEXT    NOT NULL,
  image_url   TEXT    NOT NULL,
  caption     TEXT,
  type        TEXT    DEFAULT 'photo',
  created_at  TEXT    DEFAULT (now()),
  version     INTEGER NOT NULL DEFAULT 1,
  _deleted    INTEGER DEFAULT 0,
  synced_at   TEXT
);

CREATE TABLE IF NOT EXISTS prescriptions (
  id              TEXT    PRIMARY KEY,
  visit_id        TEXT    NOT NULL,
  medication_name TEXT    NOT NULL,
  dosage          TEXT,
  frequency       TEXT,
  duration        TEXT,
  notes           TEXT,
  version         INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT    DEFAULT (now()),
  updated_at      TEXT    DEFAULT (now()),
  _deleted        INTEGER DEFAULT 0,
  synced_at       TEXT
);

CREATE TABLE IF NOT EXISTS procedures (
  id              TEXT    PRIMARY KEY,
  visit_id        TEXT    NOT NULL,
  procedure_name  TEXT    NOT NULL,
  body_area       TEXT,
  notes           TEXT,
  fee             REAL    DEFAULT 0,
  version         INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT    DEFAULT (now()),
  updated_at      TEXT    DEFAULT (now()),
  _deleted        INTEGER DEFAULT 0,
  synced_at       TEXT
);

CREATE TABLE IF NOT EXISTS procedure_consumables (
  id              TEXT    PRIMARY KEY,
  visit_id        TEXT    NOT NULL,
  procedure_name  TEXT    NOT NULL,
  inventory_id    TEXT    NOT NULL,
  quantity_used   REAL    NOT NULL,
  notes           TEXT,
  created_at      TEXT    DEFAULT (now()),
  version         INTEGER NOT NULL DEFAULT 1,
  _deleted        INTEGER DEFAULT 0,
  synced_at       TEXT
);

CREATE TABLE IF NOT EXISTS lab_results (
  id          TEXT    PRIMARY KEY,
  visit_id    TEXT    NOT NULL,
  patient_id  TEXT    NOT NULL,
  test_name   TEXT    NOT NULL,
  test_date   TEXT,
  result      TEXT,
  notes       TEXT,
  image_url   TEXT,
  status      TEXT    DEFAULT 'ordered',
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    DEFAULT (now()),
  updated_at  TEXT    DEFAULT (now()),
  _deleted    INTEGER DEFAULT 0,
  synced_at   TEXT
);

CREATE TABLE IF NOT EXISTS referrals (
  id            TEXT    PRIMARY KEY,
  visit_id      TEXT    NOT NULL,
  patient_id    TEXT    NOT NULL,
  referred_to   TEXT    NOT NULL,
  reason        TEXT,
  notes         TEXT,
  referral_date TEXT    DEFAULT (now()),
  status        TEXT    DEFAULT 'sent',
  version       INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT    DEFAULT (now()),
  updated_at    TEXT    DEFAULT (now()),
  _deleted      INTEGER DEFAULT 0,
  synced_at     TEXT
);

CREATE TABLE IF NOT EXISTS appointments (
  id               TEXT    PRIMARY KEY,
  patient_id       TEXT    NOT NULL,
  appointment_date TEXT    NOT NULL,
  status           TEXT    NOT NULL DEFAULT 'scheduled',
  type             TEXT    DEFAULT 'regular',
  notes            TEXT,
  created_by       TEXT,
  version          INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT    DEFAULT (now()),
  updated_at       TEXT    DEFAULT (now()),
  _deleted         INTEGER DEFAULT 0,
  synced_at        TEXT
);

CREATE TABLE IF NOT EXISTS billing (
  id          TEXT    PRIMARY KEY,
  visit_id    TEXT    NOT NULL,
  patient_id  TEXT    NOT NULL,
  total_fees  REAL    NOT NULL DEFAULT 0,
  paid_amount REAL    DEFAULT 0,
  status      TEXT    NOT NULL DEFAULT 'pending',
  paid_at     TEXT,
  notes       TEXT,
  created_by  TEXT,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    DEFAULT (now()),
  updated_at  TEXT    DEFAULT (now()),
  _deleted    INTEGER DEFAULT 0,
  synced_at   TEXT
);

CREATE TABLE IF NOT EXISTS billing_items (
  id           TEXT    PRIMARY KEY,
  billing_id   TEXT    NOT NULL,
  item_type    TEXT    NOT NULL,
  description  TEXT    NOT NULL,
  amount       REAL    NOT NULL,
  reference_id TEXT,
  version      INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT    DEFAULT (now()),
  _deleted     INTEGER DEFAULT 0,
  synced_at    TEXT
);

CREATE TABLE IF NOT EXISTS inventory (
  id                  TEXT    PRIMARY KEY,
  name                TEXT    NOT NULL,
  category            TEXT,
  quantity            REAL    NOT NULL DEFAULT 0,
  unit                TEXT    DEFAULT 'piece',
  min_quantity        REAL    DEFAULT 0,
  buy_price           REAL    DEFAULT 0,
  sell_price          REAL    DEFAULT 0,
  supplier            TEXT,
  notes               TEXT,
  track_for_procedures INTEGER DEFAULT 1,
  version             INTEGER NOT NULL DEFAULT 1,
  created_at          TEXT    DEFAULT (now()),
  updated_at          TEXT    DEFAULT (now()),
  _deleted            INTEGER DEFAULT 0,
  synced_at           TEXT
);

CREATE TABLE IF NOT EXISTS inventory_transactions (
  id              TEXT    PRIMARY KEY,
  inventory_id    TEXT    NOT NULL,
  type            TEXT    NOT NULL,
  quantity        REAL    NOT NULL,
  reference_type  TEXT,
  reference_id    TEXT,
  notes           TEXT,
  created_at      TEXT    DEFAULT (now()),
  version         INTEGER NOT NULL DEFAULT 1,
  _deleted        INTEGER DEFAULT 0,
  synced_at       TEXT
);

CREATE TABLE IF NOT EXISTS roles (
  id          TEXT    PRIMARY KEY,
  name        TEXT    NOT NULL,
  permissions TEXT    NOT NULL DEFAULT '{}',
  is_system   INTEGER DEFAULT 0,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    DEFAULT (now()),
  updated_at  TEXT    DEFAULT (now()),
  _deleted    INTEGER DEFAULT 0,
  synced_at   TEXT
);

CREATE TABLE IF NOT EXISTS staff (
  id          TEXT    PRIMARY KEY,
  full_name   TEXT    NOT NULL,
  username    TEXT,
  password    TEXT,
  pin         TEXT,
  role_id     TEXT,
  role        TEXT,
  phone       TEXT,
  email       TEXT,
  is_active   INTEGER DEFAULT 1,
  last_login  TEXT,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    DEFAULT (now()),
  updated_at  TEXT    DEFAULT (now()),
  _deleted    INTEGER DEFAULT 0,
  synced_at   TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT,
  version    INTEGER NOT NULL DEFAULT 1,
  _deleted   INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (now()),
  updated_at TEXT DEFAULT (now()),
  synced_at  TEXT
);
`;

const CLINIC_SCHEMA_STATEMENTS = CLINIC_SCHEMA_SQL
  .split(';')
  .map(s => s.trim())
  .filter(s => s.length > 0)
  .map(s => s + ';');

const ensureClinicTables = async (client) => {
  for (const sql of CLINIC_SCHEMA_STATEMENTS) {
    try {
      await client.query(sql);
    } catch (err) {
      console.error(`Schema init warning: ${err.message}`);
    }
  }
};
ensureClinicTables(pool);

// ── Client IP + geo helper ─────────────────────────────────────────────────
// Simple in-memory IP geo cache (1 hour TTL)
const geoCache = new Map();
const GEO_TTL = 3600000;

const getClientInfo = async (req) => {
  const ip =
    (req.headers["x-forwarded-for"] ?? "").split(",")[0]?.trim() ||
    req.socket.remoteAddress ||
    null;
  let city = null, country = null, lat = null, lon = null;
  if (ip) {
    const cleanIp = ip.replace(/^::ffff:/, "");
    const cached = geoCache.get(cleanIp);
    if (cached && Date.now() - cached.ts < GEO_TTL) {
      return { ip: cleanIp, ...cached.data };
    }
    try {
      const res = await fetch(
        `http://ip-api.com/json/${cleanIp}?fields=status,lat,lon,city,country`,
        { signal: AbortSignal.timeout(3000) },
      );
      const data = await res.json();
      if (data.status === "success") {
        city = data.city ?? null;
        country = data.country ?? null;
        lat = data.lat ?? null;
        lon = data.lon ?? null;
        geoCache.set(cleanIp, { ts: Date.now(), data: { city, country, lat, lon } });
      }
    } catch {
      // IP geo failed silently — coords stay null
    }
  }
  return { ip, city, country, lat, lon };
};

app.use(
  cors({
    // origin: "https://your-production-domain.com", // uncomment to restrict
    origin: "*",
    allowedHeaders: ["Content-Type", "Authorization", "x-admin-secret"],
  }),
);
app.use(express.json({ limit: "10mb" }));

// ── Rate limiter for license endpoints ──────────────────────────────────────────
const licenseLimiter = rateLimit({
  windowMs: 60 * 1000,       // 1 minute window
  max: 10,                   // 10 requests per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: "Too many requests. Try again later." },
});

// ── Auth middleware ───────────────────────────────────────────────────────────
// /health, /license/*, /admin/* all skip Bearer auth
app.use(async (req, res, next) => {
  if (
    req.path === "/health" ||
    req.path.startsWith("/license") ||
    req.path.startsWith("/admin")
  )
    return next();

  const auth = req.headers["authorization"] ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return res.status(401).json({ ok: false, error: "Unauthorized" });

  try {
    const { rows } = await pool.query(
      `SELECT key, is_active, expires_at FROM licenses WHERE key = $1`,
      [token],
    );
    const lic = rows[0];
    if (!lic || !lic.is_active)
      return res.status(401).json({ ok: false, error: "Unauthorized" });
    if (lic.expires_at && new Date(lic.expires_at) < new Date())
      return res.status(401).json({ ok: false, error: "License expired" });
    req.licenseKey = token;
    next();
  } catch (err) {
    console.error("Auth error:", err.message);
    return res.status(500).json({ ok: false, error: "Auth check failed" });
  }
});

// ── Health ────────────────────────────────────────────────────────────────────
app.get("/health", (_req, res) =>
  res.json({ ok: true, ts: new Date().toISOString() }),
);

// ── LICENSE ENDPOINTS ─────────────────────────────────────────────────────────

// ── ACTIVATE ─────────────────────────────────────────────────────────────────
app.post("/license/activate", licenseLimiter, async (req, res) => {
  const { key, machine_id, platform, label, device_model, os_version, app_version, lat, lon } = req.body;
  if (!key || !machine_id || !platform)
    return res.status(400).json({ ok: false, error: "Missing key, machine_id or platform" });
  let ci = await getClientInfo(req);
  if (lat != null && lon != null) { ci.lat = lat; ci.lon = lon; }

  try {
    const { rows: licRows } = await pool.query(
      `SELECT * FROM licenses WHERE key = $1`, [key],
    );
    const lic = licRows[0];
    if (!lic) return res.status(404).json({ ok: false, error: "Invalid license key" });
    if (!lic.is_active) return res.status(403).json({ ok: false, error: "License deactivated" });
    if (lic.expires_at && new Date(lic.expires_at) < new Date())
      return res.status(403).json({ ok: false, error: "License expired" });

    const { rows: existing } = await pool.query(
      `SELECT * FROM license_devices WHERE license_key = $1 AND machine_id = $2`,
      [key, machine_id],
    );

    if (existing.length > 0) {
      await pool.query(
        `UPDATE license_devices SET last_seen_at = NOW(), platform = $1,
            device_model = COALESCE($2, device_model),
            os_version   = COALESCE($3, os_version),
            app_version  = COALESCE($4, app_version),
            last_ip      = $5,
            last_city    = COALESCE($6, last_city),
            last_country = COALESCE($7, last_country),
            last_lat     = COALESCE($8, last_lat),
            last_lon     = COALESCE($9, last_lon)
         WHERE license_key = $10 AND machine_id = $11`,
        [platform, device_model ?? null, os_version ?? null, app_version ?? null,
         ci.ip, ci.city, ci.country, ci.lat, ci.lon, key, machine_id],
      );
      return res.json({
        ok: true,
        expires_at: lic.expires_at,
        sync_enabled: lic.sync_enabled ?? false,
        ...(lic.sync_enabled && lic.supabase_url
          ? { supabase_url: lic.supabase_url, supabase_key: lic.supabase_key }
          : {}),
        already_registered: true,
      });
    }

    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*) as n FROM license_devices WHERE license_key = $1`, [key],
    );
    const usedSlots = parseInt(countRows[0].n);
    const maxDevices = lic.max_devices ?? 2;
    if (usedSlots >= maxDevices)
      return res.status(403).json({
        ok: false,
        error: `All ${maxDevices} device slots are used. Contact support to add more slots or deactivate an existing device.`,
        reason: "slots_full", used: usedSlots, max: maxDevices,
      });

    await pool.query(
      `INSERT INTO license_devices
         (license_key, machine_id, platform, label, device_model, os_version, app_version, last_ip, last_city, last_country, last_lat, last_lon)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (license_key, machine_id) DO UPDATE SET
         last_seen_at = NOW(),
         platform     = COALESCE($3,  license_devices.platform),
         device_model = COALESCE($5,  license_devices.device_model),
         os_version   = COALESCE($6,  license_devices.os_version),
         app_version  = COALESCE($7,  license_devices.app_version),
         last_ip      = $8,
         last_city    = COALESCE($9,  license_devices.last_city),
         last_country = COALESCE($10, license_devices.last_country),
         last_lat     = COALESCE($11, license_devices.last_lat),
         last_lon     = COALESCE($12, license_devices.last_lon)`,
      [key, machine_id, platform, label ?? null,
       device_model ?? null, os_version ?? null, app_version ?? null,
       ci.ip, ci.city, ci.country, ci.lat, ci.lon],
    );

    return res.json({
      ok: true,
      expires_at: lic.expires_at,
      sync_enabled: lic.sync_enabled ?? false,
      ...(lic.sync_enabled && lic.supabase_url
        ? { supabase_url: lic.supabase_url, supabase_key: lic.supabase_key }
        : {}),
    });
  } catch (err) {
    console.error("/license/activate:", err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ── VERIFY ───────────────────────────────────────────────────────────────────
app.post("/license/verify", licenseLimiter, async (req, res) => {
  const { key, machine_id, platform, device_model, os_version, app_version, lat, lon } = req.body;
  if (!key || !machine_id || !platform)
    return res.status(400).json({ ok: false, error: "Missing fields" });

  let ci = await getClientInfo(req);
  if (lat != null && lon != null) { ci.lat = lat; ci.lon = lon; }

  try {
    const { rows: licRows } = await pool.query(
      `SELECT * FROM licenses WHERE key = $1`, [key],
    );
    const lic = licRows[0];
    if (!lic) return res.status(404).json({ ok: false, error: "Invalid license key" });
    if (!lic.is_active) return res.status(403).json({ ok: false, error: "License deactivated" });
    if (lic.expires_at && new Date(lic.expires_at) < new Date())
      return res.status(403).json({ ok: false, error: "License expired" });

    const { rows: deviceRows } = await pool.query(
      `SELECT * FROM license_devices WHERE license_key = $1 AND machine_id = $2`,
      [key, machine_id],
    );
    if (deviceRows.length === 0)
      return res.status(403).json({ ok: false, error: "This device is not activated. Please enter your license key.", reason: "not_activated" });

    await pool.query(
      `UPDATE license_devices SET last_seen_at = NOW(),
          platform     = COALESCE($3,  license_devices.platform),
          device_model = COALESCE($4,  license_devices.device_model),
          os_version   = COALESCE($5,  license_devices.os_version),
          app_version  = COALESCE($6,  license_devices.app_version),
          last_ip      = $7,
          last_city    = COALESCE($8,  license_devices.last_city),
          last_country = COALESCE($9,  license_devices.last_country),
          last_lat     = COALESCE($10, license_devices.last_lat),
          last_lon     = COALESCE($11, license_devices.last_lon)
       WHERE license_key = $1 AND machine_id = $2`,
      [key, machine_id, platform ?? null,
       device_model ?? null, os_version ?? null, app_version ?? null,
       ci.ip, ci.city, ci.country, ci.lat, ci.lon],
    );
    await pool.query(`UPDATE licenses SET last_verified_at = NOW() WHERE key = $1`, [key]);

    return res.json({
      ok: true,
      expires_at: lic.expires_at,
      sync_enabled: lic.sync_enabled ?? false,
      ...(lic.sync_enabled && lic.supabase_url
        ? { supabase_url: lic.supabase_url, supabase_key: lic.supabase_key }
        : {}),
    });
  } catch (err) {
    console.error("/license/verify:", err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/license/deactivate", licenseLimiter, async (req, res) => {
  const { key, machine_id } = req.body;
  if (!key || !machine_id)
    return res
      .status(400)
      .json({ ok: false, error: "Missing key or machine_id" });

  try {
    const { rows: licRows } = await pool.query(
      `SELECT key FROM licenses WHERE key = $1`,
      [key],
    );
    if (!licRows[0])
      return res.status(404).json({ ok: false, error: "Invalid key" });

    await pool.query(
      `DELETE FROM license_devices WHERE license_key = $1 AND machine_id = $2`,
      [key, machine_id],
    );
    return res.json({ ok: true });
  } catch (err) {
    console.error("/license/deactivate:", err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ── ADMIN ROUTES ──────────────────────────────────────────────────────────────
const ADMIN_SECRET = process.env.ADMIN_SECRET ?? "change-me-in-env";

const adminAuth = (req, res, next) => {
  const secret = req.headers["x-admin-secret"] ?? "";
  if (secret !== ADMIN_SECRET)
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  next();
};

// List all licenses with device counts and location data
app.get("/admin/licenses", adminAuth, async (_req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT l.*, COUNT(d.id) as used_slots,
        COALESCE(
          jsonb_agg(
            jsonb_build_object(
              'machine_id', d.machine_id,
              'platform', d.platform,
              'label', d.label,
              'device_model', d.device_model,
              'os_version', d.os_version,
              'app_version', d.app_version,
              'last_lat', d.last_lat,
              'last_lon', d.last_lon,
              'last_city', d.last_city,
              'last_country', d.last_country,
              'activated_at', d.activated_at,
              'last_seen_at', d.last_seen_at
            )
          ) FILTER (WHERE d.id IS NOT NULL),
          '[]'::jsonb
        ) as devices
      FROM licenses l
      LEFT JOIN license_devices d ON d.license_key = l.key
      GROUP BY l.key
      ORDER BY l.created_at DESC
    `);
    res.json({ ok: true, data: rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Get one license with its devices
app.get("/admin/licenses/:key", adminAuth, async (req, res) => {
  try {
    const { rows: licRows } = await pool.query(
      `SELECT * FROM licenses WHERE key = $1`,
      [req.params.key],
    );
    if (!licRows[0])
      return res.status(404).json({ ok: false, error: "Not found" });

    const { rows: devices } = await pool.query(
      `SELECT * FROM license_devices WHERE license_key = $1 ORDER BY activated_at`,
      [req.params.key],
    );
    res.json({ ok: true, data: { ...licRows[0], devices } });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Create a new license key
app.post("/admin/licenses", adminAuth, async (req, res) => {
  try {
    const {
      key,
      max_devices = 2,
      expires_at = null,
      sync_enabled = false,
      supabase_url = null,
      supabase_key = null,
    } = req.body;

    if (!key?.trim())
      return res.status(400).json({ ok: false, error: "key is required" });
    if (sync_enabled && (!supabase_url || !supabase_key))
      return res.status(400).json({
        ok: false,
        error: "supabase_url and supabase_key required when sync_enabled=true",
      });

    await pool.query(
      `INSERT INTO licenses (key, max_devices, expires_at, is_active, sync_enabled, supabase_url, supabase_key)
       VALUES ($1, $2, $3, TRUE, $4, $5, $6)`,
      [
        key.trim(),
        max_devices,
        expires_at,
        sync_enabled,
        supabase_url,
        supabase_key,
      ],
    );
    res.json({ ok: true, key: key.trim(), max_devices });
  } catch (err) {
    if (err.code === "23505")
      return res.status(409).json({ ok: false, error: "Key already exists" });
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Update a license
app.patch("/admin/licenses/:key", adminAuth, async (req, res) => {
  try {
    // FIX: all 6 fields now properly destructured
    const {
      max_devices,
      is_active,
      expires_at,
      sync_enabled,
      supabase_url,
      supabase_key,
    } = req.body;
    const updates = [];
    const vals = [];
    let i = 1;

    if (max_devices !== undefined) {
      updates.push(`max_devices  = $${i++}`);
      vals.push(max_devices);
    }
    if (is_active !== undefined) {
      updates.push(`is_active    = $${i++}`);
      vals.push(is_active);
    }
    if (expires_at !== undefined) {
      updates.push(`expires_at   = $${i++}`);
      vals.push(expires_at);
    }
    if (sync_enabled !== undefined) {
      updates.push(`sync_enabled = $${i++}`);
      vals.push(sync_enabled);
    }
    if (supabase_url !== undefined) {
      updates.push(`supabase_url = $${i++}`);
      vals.push(supabase_url);
    }
    if (supabase_key !== undefined) {
      updates.push(`supabase_key = $${i++}`);
      vals.push(supabase_key);
    }

    if (updates.length === 0)
      return res.status(400).json({ ok: false, error: "Nothing to update" });

    vals.push(req.params.key);
    await pool.query(
      `UPDATE licenses SET ${updates.join(", ")} WHERE key = $${i}`,
      vals,
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Locate a device by IP (trigger IP geolocation for a device that has last_ip but no coords)
app.post("/admin/devices/:machine_id/locate", adminAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT last_ip FROM license_devices WHERE machine_id = $1`,
      [req.params.machine_id],
    );
    if (!rows[0] || !rows[0].last_ip)
      return res.status(400).json({ ok: false, error: "Device has no IP address" });

    const ip = rows[0].last_ip.replace(/^::ffff:/, "");
    const geoRes = await fetch(
      `http://ip-api.com/json/${ip}?fields=status,lat,lon,city,country`,
      { signal: AbortSignal.timeout(5000) },
    );
    const data = await geoRes.json();
    if (data.status !== "success")
      return res.status(400).json({ ok: false, error: "IP geolocation failed" });

    await pool.query(
      `UPDATE license_devices SET
        last_city    = COALESCE($1, last_city),
        last_country = COALESCE($2, last_country),
        last_lat     = COALESCE($3, last_lat),
        last_lon     = COALESCE($4, last_lon)
       WHERE machine_id = $5`,
      [data.city, data.country, data.lat, data.lon, req.params.machine_id],
    );

    res.json({ ok: true, lat: data.lat, lon: data.lon, city: data.city, country: data.country });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Revoke a specific device slot
app.delete(
  "/admin/licenses/:key/devices/:machine_id",
  adminAuth,
  async (req, res) => {
    try {
      await pool.query(
        `DELETE FROM license_devices WHERE license_key = $1 AND machine_id = $2`,
        [req.params.key, req.params.machine_id],
      );
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  },
);

// Revoke ALL devices for a license
app.delete("/admin/licenses/:key/devices", adminAuth, async (req, res) => {
  try {
    await pool.query(`DELETE FROM license_devices WHERE license_key = $1`, [
      req.params.key,
    ]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ── Seed a customer's Supabase project ────────────────────────────────────────
// Creates all clinic tables, seeds default roles + admin staff.
// Safe to call again — uses IF NOT EXISTS + Prefer: resolution=merge-duplicates.
app.post("/admin/seed-supabase/:key", adminAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT supabase_url, supabase_key, sync_enabled FROM licenses WHERE key = $1`,
      [req.params.key],
    );
    const lic = rows[0];
    if (!lic)
      return res.status(404).json({ ok: false, error: "License not found" });
    if (!lic.sync_enabled || !lic.supabase_url || !lic.supabase_key)
      return res
        .status(400)
        .json({ ok: false, error: "License has no Supabase config" });

    const base = `${lic.supabase_url}/rest/v1`;
    const headers = {
      "Content-Type": "application/json",
      apikey: lic.supabase_key,
      Authorization: `Bearer ${lic.supabase_key}`,
      Prefer: "resolution=merge-duplicates,return=minimal",
    };

    // ── Create clinic tables via direct Supabase DB connection ─────────────
    const projectRef = lic.supabase_url.match(/https?:\/\/([^.]+)\.supabase\.co/)?.[1];
    let tablesCreated = false;
    if (projectRef) {
      try {
        const supabasePool = new Pool({
          host: `db.${projectRef}.supabase.co`,
          port: 6543,
          database: "postgres",
          user: "postgres",
          password: process.env.SUPABASE_DB_PASS ?? lic.supabase_key,
          ssl: { rejectUnauthorized: false },
          connectionTimeoutMillis: 10000,
        });
        await ensureClinicTables(supabasePool);
        await supabasePool.end();
        tablesCreated = true;
      } catch (dbErr) {
        console.warn("Direct DB connection failed, trying Management API...");
      }
    }

    // Fallback: try Supabase Management API
    if (!tablesCreated && projectRef) {
      try {
        const sqlPayload = CLINIC_SCHEMA_STATEMENTS.map(s => ({ query: s }));
        for (const stmt of sqlPayload) {
          await fetch(
            `https://api.supabase.com/v1/projects/${projectRef}/database/query`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${lic.supabase_key}`,
              },
              body: JSON.stringify(stmt),
            },
          );
        }
        tablesCreated = true;
      } catch (mgmtErr) {
        console.warn(
          "Could not auto-create tables. Run the CLINIC_SCHEMA_SQL manually in Supabase SQL editor.",
        );
      }
    }

    // ── Build clinic permissions ───────────────────────────────────────────
    const ALL_PERMISSIONS = {
      patients: ["view", "add", "edit", "delete"],
      visits: ["view", "add", "edit", "delete"],
      appointments: ["view", "add", "edit", "delete"],
      billing: ["view", "add", "edit", "delete"],
      prescriptions: ["view", "add", "edit", "delete"],
      lab_results: ["view", "add", "edit", "delete"],
      referrals: ["view", "add", "edit", "delete"],
      inventory: ["view", "add", "edit", "delete"],
      procedures: ["view", "add", "edit", "delete"],
      reports: ["view"],
      settings: ["view", "edit"],
      staff: ["view", "add", "edit", "delete"],
    };

    const buildPermissions = (defaultValue) => {
      const out = {};
      for (const [mod, actions] of Object.entries(ALL_PERMISSIONS)) {
        for (const action of actions) {
          out[`${mod}.${action}`] = defaultValue;
        }
      }
      return out;
    };

    const ADMIN_ROLE_ID = "role-0001-0000-0000-000000000001";
    const DOCTOR_ROLE_ID = "role-0002-0000-0000-000000000002";
    const RECEPTIONIST_ROLE_ID = "role-0003-0000-0000-000000000003";
    const ADMIN_STAFF_ID = "staff-0001-0000-0000-000000000001";

    const ADMIN_PERMISSIONS = buildPermissions(true);

    const DEFAULT_PERMISSIONS = buildPermissions(false);

    const DOCTOR_PERMISSIONS = {
      ...DEFAULT_PERMISSIONS,
      "patients.view": true, "patients.add": true, "patients.edit": true,
      "visits.view": true, "visits.add": true, "visits.edit": true,
      "appointments.view": true, "appointments.add": true,
      "billing.view": true,
      "prescriptions.view": true, "prescriptions.add": true, "prescriptions.edit": true,
      "lab_results.view": true, "lab_results.add": true, "lab_results.edit": true,
      "referrals.view": true, "referrals.add": true,
      "procedures.view": true, "procedures.add": true, "procedures.edit": true,
      "inventory.view": true,
      "reports.view": true,
    };

    const RECEPTIONIST_PERMISSIONS = {
      ...DEFAULT_PERMISSIONS,
      "patients.view": true, "patients.add": true, "patients.edit": true,
      "appointments.view": true, "appointments.add": true, "appointments.edit": true,
      "billing.view": true, "billing.add": true,
    };

    const rolesRes = await fetch(`${base}/roles`, {
      method: "POST",
      headers,
      body: JSON.stringify([
        { id: ADMIN_ROLE_ID, name: "Administrator", is_system: true, version: 1, permissions: ADMIN_PERMISSIONS },
        { id: DOCTOR_ROLE_ID, name: "Doctor", is_system: false, version: 1, permissions: DOCTOR_PERMISSIONS },
        { id: RECEPTIONIST_ROLE_ID, name: "Receptionist", is_system: false, version: 1, permissions: RECEPTIONIST_PERMISSIONS },
      ]),
    });
    if (!rolesRes.ok) {
      const err = await rolesRes.json().catch(() => ({}));
      throw new Error(`Roles seed failed: ${JSON.stringify(err)}`);
    }

    const staffRes = await fetch(`${base}/staff`, {
      method: "POST",
      headers,
      body: JSON.stringify([
        {
          id: ADMIN_STAFF_ID,
          full_name: "Admin",
          username: "admin",
          password: "admin",
          role_id: ADMIN_ROLE_ID,
          role: "Administrator",
          is_active: true,
          version: 1,
        },
      ]),
    });
    if (!staffRes.ok) {
      const err = await staffRes.json().catch(() => ({}));
      throw new Error(`Staff seed failed: ${JSON.stringify(err)}`);
    }

    res.json({
      ok: true,
      message: "Seeded successfully",
      tables_created: tablesCreated,
    });
  } catch (err) {
    console.error("/admin/seed-supabase:", err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

const PORT = parseInt(process.env.PORT ?? "3001");
app.listen(PORT, () =>
  console.log(`✅ License server running on port ${PORT}`),
);
