import express from 'express';
import { requireProfile } from '../middleware/auth.js';
import { notFound } from '../utils/errors.js';

export async function loadMap(q, ctx, { forAdmin = false } = {}) {
  const [areas, features, assigns, years] = await Promise.all([
    q.query('SELECT * FROM map_areas ORDER BY sort_order'),
    q.query('SELECT id, area_id, feature_key, title, description, active FROM area_features ORDER BY id'),
    q.query(
      `SELECT ra.id, ra.area_id, ra.class_id, c.name AS class_name, ra.school_year_id
         FROM room_assignments ra JOIN classes c ON c.id = ra.class_id
         JOIN school_years sy ON sy.id = ra.school_year_id AND sy.is_current`),
    q.query('SELECT id, label FROM school_years WHERE is_current'),
  ]);
  const featByArea = new Map();
  for (const f of features.rows) {
    if (!forAdmin && !f.active) continue;
    if (!featByArea.has(f.area_id)) featByArea.set(f.area_id, []);
    featByArea.get(f.area_id).push({ id: f.id, key: f.feature_key, title: f.title, description: f.description, active: f.active });
  }
  const classByArea = new Map(assigns.rows.map((a) => [a.area_id, { id: a.class_id, name: a.class_name, assignmentId: a.id }]));
  return {
    schoolYear: years.rows[0] ?? null,
    canvas: ctx.content.map.canvas,
    decor: ctx.content.map.decor,
    note: ctx.content.map.note,
    areas: areas.rows
      .filter((a) => forAdmin || a.active)
      .map((a) => ({
        id: a.id, name: a.name, shortLabel: a.short_label, kind: a.kind, building: a.building,
        floorLabel: a.floor_label, floorStatus: a.floor_status,
        x: a.x, y: a.y, w: a.w, h: a.h, description: a.description,
        active: a.active,
        ...(forAdmin ? { needsReview: a.needs_review, reviewNote: a.review_note, positionStatus: a.position_status } : {}),
        features: featByArea.get(a.id) ?? [],
        class: classByArea.get(a.id) ?? null,
      })),
  };
}

export function mapRoutes(ctx) {
  const r = express.Router();
  const { db } = ctx;

  r.get('/map', requireProfile, async (_req, res) => {
    res.json(await loadMap(db, ctx));
  });

  r.get('/map/areas/:id', requireProfile, async (req, res) => {
    const map = await loadMap(db, ctx);
    const area = map.areas.find((a) => a.id === req.params.id);
    if (!area) throw notFound('Không tìm thấy khu vực này.');
    let classInfo = null;
    if (area.class) {
      const { rows } = await db.query('SELECT COUNT(*) AS n FROM profiles WHERE class_id = $1', [area.class.id]);
      classInfo = { ...area.class, memberCount: rows[0].n, isMine: area.class.id === req.profile.class_id };
    }
    res.json({ area: { ...area, class: classInfo }, schoolYear: map.schoolYear });
  });

  return r;
}
