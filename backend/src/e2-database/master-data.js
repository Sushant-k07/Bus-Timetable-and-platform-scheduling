// master-data.js (E2): operator-managed master data (handbook 4.20: "manage
// master data"): buses, drivers, platforms, stops and routes with their stops.
// Nothing is deleted: resources are retired by status (MAINTENANCE,
// INACTIVE, CLOSED), so old trips and bookings keep valid references.

import { pool, withTransaction } from './pool.js';
import { mapDbError } from './errors.js';

// The simple tables: their key column and the columns the operator may set.
export const MASTER_TABLES = {
  buses: { key: 'bus_id', fields: ['registration_no', 'bus_type', 'capacity', 'status'] },
  drivers: { key: 'driver_id', fields: ['name', 'employee_no', 'status'] },
  platforms: { key: 'platform_id', fields: ['platform_code', 'status'] },
  stops: { key: 'stop_id', fields: ['name', 'city'] },
};

// tableInfo: looks up a table by name; throws for any other name so a
// table name from a URL can never reach the SQL text unchecked.
function tableInfo(table) {
  const info = MASTER_TABLES[table];
  if (!info) throw new Error(`Not a master-data table: ${table}`);
  return info;
}

// asResult: turns a known database error into { ok: false, error, detail }.
async function asResult(work) {
  try {
    return await work();
  } catch (err) {
    const mapped = mapDbError(err);
    if (mapped) return { ok: false, ...mapped };
    throw err;
  }
}

// listRows: all rows of a master table, by id.
export async function listRows(table) {
  const { key, fields } = tableInfo(table);
  const { rows } = await pool.query(`SELECT ${[key, ...fields].join(', ')} FROM ${table} ORDER BY ${key}`);
  return rows;
}

// createRow: inserts a row from the allowed fields present in `data`.
// Returns { ok: true, row } or { ok: false, error } (e.g. DUPLICATE, INVALID_VALUE).
export async function createRow(table, data) {
  const { key, fields } = tableInfo(table);
  const used = fields.filter((f) => data[f] !== undefined);
  return asResult(async () => {
    const { rows } = await pool.query(
      `INSERT INTO ${table} (${used.join(', ')}) VALUES (${used.map((_, i) => `$${i + 1}`).join(', ')})
       RETURNING ${[key, ...fields].join(', ')}`,
      used.map((f) => data[f]),
    );
    return { ok: true, row: rows[0] };
  });
}

// updateRow: changes the allowed fields present in `data`.
// Returns { ok: true, row }, { ok: false, error: 'NOT_FOUND' } or a mapped error.
export async function updateRow(table, id, data) {
  const { key, fields } = tableInfo(table);
  const used = fields.filter((f) => data[f] !== undefined);
  if (used.length === 0) return { ok: false, error: 'NO_CHANGES' };
  return asResult(async () => {
    const { rows } = await pool.query(
      `UPDATE ${table} SET ${used.map((f, i) => `${f} = $${i + 2}`).join(', ')}
        WHERE ${key} = $1 RETURNING ${[key, ...fields].join(', ')}`,
      [id, ...used.map((f) => data[f])],
    );
    return rows[0] ? { ok: true, row: rows[0] } : { ok: false, error: 'NOT_FOUND' };
  });
}

// listRoutes: routes with their ordered stops.
export async function listRoutes() {
  const { rows } = await pool.query(
    `SELECT r.route_id, r.name, r.source_stop_id, r.destination_stop_id, r.distance_km, r.base_fare,
            COALESCE(json_agg(json_build_object('stop_order', rs.stop_order, 'stop_id', rs.stop_id,
                                                'stop_name', s.name, 'sched_offset_min', rs.sched_offset_min)
                              ORDER BY rs.stop_order) FILTER (WHERE rs.stop_id IS NOT NULL), '[]') AS stops
       FROM routes r
       LEFT JOIN route_stops rs ON rs.route_id = r.route_id
       LEFT JOIN stops s        ON s.stop_id = rs.stop_id
      GROUP BY r.route_id
      ORDER BY r.route_id`,
  );
  return rows;
}

// saveRoute: creates (route_id null) or updates a route and, if `stops` is
// given, replaces its stop list, all in one transaction.
// stops: [{ stop_id, sched_offset_min }] in travel order; the first must be
// the source stop and the last the destination stop, offsets must grow.
// Returns { ok: true, route_id } or { ok: false, error, detail }.
export async function saveRoute(route_id, { name, source_stop_id, destination_stop_id, distance_km, base_fare, stops }) {
  if (stops) {
    const bad = stops.length < 2
      || stops[0].stop_id !== source_stop_id
      || stops.at(-1).stop_id !== destination_stop_id
      || stops[0].sched_offset_min !== 0
      || stops.some((s, i) => i > 0 && s.sched_offset_min <= stops[i - 1].sched_offset_min);
    if (bad) {
      return { ok: false, error: 'INVALID_VALUE', detail: 'Stops must run from source (offset 0) to destination with increasing offsets' };
    }
  }
  return asResult(() => withTransaction(async (client) => {
    let id = route_id;
    if (id == null) {
      const { rows } = await client.query(
        `INSERT INTO routes (name, source_stop_id, destination_stop_id, distance_km, base_fare)
         VALUES ($1, $2, $3, $4, $5) RETURNING route_id`,
        [name, source_stop_id, destination_stop_id, distance_km ?? null, base_fare],
      );
      id = rows[0].route_id;
    } else {
      const { rowCount } = await client.query(
        `UPDATE routes SET name = COALESCE($2, name), source_stop_id = COALESCE($3, source_stop_id),
                destination_stop_id = COALESCE($4, destination_stop_id),
                distance_km = COALESCE($5, distance_km), base_fare = COALESCE($6, base_fare)
          WHERE route_id = $1`,
        [id, name ?? null, source_stop_id ?? null, destination_stop_id ?? null, distance_km ?? null, base_fare ?? null],
      );
      if (rowCount === 0) return { ok: false, error: 'NOT_FOUND' };
    }
    if (stops) {
      await client.query('DELETE FROM route_stops WHERE route_id = $1', [id]);
      for (const [i, s] of stops.entries()) {
        await client.query(
          'INSERT INTO route_stops (route_id, stop_order, stop_id, sched_offset_min) VALUES ($1, $2, $3, $4)',
          [id, i + 1, s.stop_id, s.sched_offset_min],
        );
      }
    }
    return { ok: true, route_id: id };
  }));
}
