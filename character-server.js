import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const ASSET_DIR = path.join(here, "public", "assets", "parts");
const OUT_DIR = path.join(here, "data", "renders");
const MANIFEST_PATH = path.join(here, "public", "assets", "manifest.json");
const readManifest = () => JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));

function safeName(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 40);
}
function xmlEscape(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&apos;"
  })[c]);
}
function assetSvg(category, assetId, color) {
  const manifest = readManifest();
  const asset = manifest.parts.find(x => x.category === category);
  const option = asset?.options.find(x => x.id === assetId);
  if (!asset || !option) throw new Error(`Unknown asset: ${category}/${assetId}`);
  const file = path.join(ASSET_DIR, asset.file);
  let svg = fs.readFileSync(file, "utf8");
  if (color && asset.colorable) svg = svg.replaceAll("currentColor", xmlEscape(color));
  return svg;
}
function makeSvg(parts) {
  const manifest = readManifest();
  const ordered = [...manifest.parts].sort((a,b) => a.z - b.z);
  const fragments = [];
  for (const meta of ordered) {
    const chosen = parts?.[meta.category];
    if (!chosen) continue;
    const id = typeof chosen === "string" ? chosen : chosen.id;
    const color = typeof chosen === "object" ? chosen.color : null;
    const svg = assetSvg(meta.category, id, color);
    const inner = svg.replace(/^.*?<svg[^>]*>/s, "").replace(/<\/svg>\s*$/s, "");
    fragments.push(inner);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${fragments.join("")}</svg>`;
}
function validateParts(parts) {
  const manifest = readManifest();
  if (!parts || typeof parts !== "object" || Array.isArray(parts)) throw new Error("Некорректные детали персонажа.");
  const allowed = new Map(manifest.parts.map(p => [p.category, new Set(p.options.map(o => o.id))]));
  for (const [category, chosen] of Object.entries(parts)) {
    if (!allowed.has(category)) throw new Error(`Неизвестная категория: ${category}`);
    const id = typeof chosen === "string" ? chosen : chosen?.id;
    if (!allowed.get(category).has(id)) throw new Error(`Недопустимый элемент: ${id}`);
    if (chosen && typeof chosen === "object" && chosen.color && !/^#[0-9a-fA-F]{6}$/.test(chosen.color))
      throw new Error("Некорректный цвет.");
  }
  return parts;
}
function apiError(res, error) {
  const message = error?.message || "Внутренняя ошибка.";
  res.status(400).json({ error: message });
}

export function registerCharacterRoutes({ app, db, auth, ensureUser, now, botToken, botUsername }) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_characters (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL,
      parts_json TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_studio_characters_user ON studio_characters(user_id);
    CREATE TABLE IF NOT EXISTS studio_render_jobs (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, character_id TEXT NOT NULL,
      status TEXT NOT NULL, file_name TEXT, error TEXT, created_at INTEGER NOT NULL, finished_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS studio_packs (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, character_id TEXT NOT NULL,
      title TEXT NOT NULL, short_name TEXT NOT NULL, sticker_count INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);

  app.get("/api/studio/catalog", auth, (_req,res) => res.json(readManifest()));

  app.get("/api/studio/characters", auth, (req,res) => {
    ensureUser(req.user);
    const rows = db.prepare("SELECT id,name,created_at,updated_at FROM studio_characters WHERE user_id=? ORDER BY updated_at DESC")
      .all(req.user.id);
    res.json({ characters: rows });
  });

  app.post("/api/studio/characters", auth, (req,res) => {
    try {
      ensureUser(req.user);
      const name = String(req.body?.name || "Мой персонаж").trim().slice(0,48);
      const parts = validateParts(req.body?.parts || readManifest().defaults);
      const id = crypto.randomUUID();
      const timestamp = now();
      db.prepare(`INSERT INTO studio_characters(id,user_id,name,parts_json,created_at,updated_at)
        VALUES(?,?,?,?,?,?)`).run(id, req.user.id, name || "Мой персонаж", JSON.stringify(parts), timestamp, timestamp);
      res.status(201).json({ id, name, parts, created_at: timestamp, updated_at: timestamp });
    } catch (e) { apiError(res,e); }
  });

  app.get("/api/studio/characters/:id", auth, (req,res) => {
    const row = db.prepare("SELECT * FROM studio_characters WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
    if (!row) return res.status(404).json({error:"Персонаж не найден."});
    res.json({ id:row.id, name:row.name, parts:JSON.parse(row.parts_json), created_at:row.created_at, updated_at:row.updated_at });
  });

  app.put("/api/studio/characters/:id", auth, (req,res) => {
    try {
      const row = db.prepare("SELECT * FROM studio_characters WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
      if (!row) return res.status(404).json({error:"Персонаж не найден."});
      const parts = validateParts(req.body?.parts);
      const name = String(req.body?.name || row.name).trim().slice(0,48) || row.name;
      db.prepare("UPDATE studio_characters SET name=?,parts_json=?,updated_at=? WHERE id=? AND user_id=?")
        .run(name, JSON.stringify(parts), now(), row.id, req.user.id);
      res.json({ id:row.id, name, parts, updated_at:now() });
    } catch (e) { apiError(res,e); }
  });

  app.delete("/api/studio/characters/:id", auth, (req,res) => {
    const result = db.prepare("DELETE FROM studio_characters WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({error:"Персонаж не найден."});
    res.json({ok:true});
  });

  app.post("/api/studio/characters/:id/render", auth, async (req,res) => {
    const row = db.prepare("SELECT * FROM studio_characters WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
    if (!row) return res.status(404).json({error:"Персонаж не найден."});
    const jobId = crypto.randomUUID();
    const fileName = `${safeName(req.user.id)}-${jobId}.webp`;
    db.prepare(`INSERT INTO studio_render_jobs(id,user_id,character_id,status,created_at)
      VALUES(?,?,?,'processing',?)`).run(jobId, req.user.id, row.id, now());
    try {
      const svg = makeSvg(JSON.parse(row.parts_json));
      await sharp(Buffer.from(svg)).resize(512,512,{fit:"contain"}).webp({quality:92, effort:5})
        .toFile(path.join(OUT_DIR,fileName));
      db.prepare("UPDATE studio_render_jobs SET status='done',file_name=?,finished_at=? WHERE id=?")
        .run(fileName, now(), jobId);
      res.json({ job_id:jobId, status:"done", url:`/api/studio/renders/${jobId}` });
    } catch (e) {
      db.prepare("UPDATE studio_render_jobs SET status='failed',error=?,finished_at=? WHERE id=?")
        .run(String(e.message || e).slice(0,500), now(), jobId);
      res.status(500).json({error:"Не удалось создать WebP. Проверьте набор графических элементов."});
    }
  });

  app.get("/api/studio/renders/:jobId", auth, (req,res) => {
    const job = db.prepare("SELECT * FROM studio_render_jobs WHERE id=? AND user_id=?").get(req.params.jobId, req.user.id);
    if (!job || job.status !== "done" || !job.file_name) return res.status(404).json({error:"Рендер не найден или ещё не готов."});
    const file = path.join(OUT_DIR, path.basename(job.file_name));
    if (!fs.existsSync(file)) return res.status(404).json({error:"Файл рендера отсутствует."});
    res.type("image/webp").sendFile(file);
  });

  // Publishes one generated static sticker. Bot must be able to create sticker sets.
  app.post("/api/studio/characters/:id/publish", auth, async (req,res) => {
    try {
      if (!botToken || !botUsername) return res.status(503).json({error:"Настрой BOT_TOKEN и BOT_USERNAME."});
      const row = db.prepare("SELECT * FROM studio_characters WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
      if (!row) return res.status(404).json({error:"Персонаж не найден."});
      const svg = makeSvg(JSON.parse(row.parts_json));
      const webp = await sharp(Buffer.from(svg)).resize(512,512,{fit:"contain"}).webp({quality:92}).toBuffer();
      const userId = Number(req.user.id);
      if (!Number.isSafeInteger(userId)) return res.status(400).json({error:"Telegram ID не подходит для публикации."});
      const title = String(req.body?.title || row.name).trim().slice(0,64) || row.name;
      const shortName = `studio_${req.user.id}_${Date.now()}_by_${safeName(botUsername)}`;
      const form = new FormData();
      form.append("user_id", String(userId));
      form.append("name", shortName);
      form.append("title", title);
      form.append("stickers", JSON.stringify([{sticker:"attach://sticker0",format:"static",emoji_list:["✨"]}]));
      form.append("sticker0", new Blob([webp], {type:"image/webp"}), "sticker.webp");
      const response = await fetch(`https://api.telegram.org/bot${botToken}/createNewStickerSet`, {method:"POST",body:form});
      const data = await response.json();
      if (!data.ok) throw new Error(data.description || "Telegram не принял стикер.");
      db.prepare(`INSERT INTO studio_packs(id,user_id,character_id,title,short_name,sticker_count,created_at)
        VALUES(?,?,?,?,?,1,?)`).run(crypto.randomUUID(), req.user.id, row.id, title, shortName, now());
      res.json({ok:true, sticker_url:`https://t.me/addstickers/${shortName}`});
    } catch (e) { apiError(res,e); }
  });

  app.get("/api/studio/packs", auth, (req,res) => {
    const packs = db.prepare("SELECT id,character_id,title,short_name,sticker_count,created_at FROM studio_packs WHERE user_id=? ORDER BY created_at DESC")
      .all(req.user.id).map(p=>({...p,url:`https://t.me/addstickers/${p.short_name}`}));
    res.json({packs});
  });
}
