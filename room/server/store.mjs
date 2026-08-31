/* Persistence.

   A JSON file, written atomically, held in memory between writes. That is the
   right size for a prototype that has to survive a restart and be readable by
   the person taking it over — you can open the file and see the room. It is
   not the right size for production: swap this module for Postgres and nothing
   above it changes, because everything else goes through the accessors here.

   The one thing that would be wrong to keep is the write strategy — every
   mutation rewrites the whole file. Fine for three people in a room; not fine
   for three hundred. */

import fs from 'node:fs';
import path from 'node:path';

const DATA = process.env.DATA_FILE
  || path.join(process.cwd(), 'data', 'rooms.json');

const empty = () => ({ rooms: {}, audit: [] });

let db = empty();
let writeTimer = null;

export function load() {
  try {
    db = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    for (const key of ['rooms', 'audit']) db[key] = db[key] || empty()[key];
  } catch {
    db = empty();
  }
  return db;
}

/* Debounced so a burst of cards during a round is one write, not twenty, and
   atomic so a crash mid-write cannot leave a half-file behind. */
export function save() {
  if (writeTimer) return;
  writeTimer = setTimeout(() => {
    writeTimer = null;
    try {
      fs.mkdirSync(path.dirname(DATA), { recursive: true });
      const tmp = DATA + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
      fs.renameSync(tmp, DATA);
    } catch (err) {
      console.error('[store] write failed:', err.message);
    }
  }, 250);
}

export function flush() {
  if (writeTimer) { clearTimeout(writeTimer); writeTimer = null; }
  try {
    fs.mkdirSync(path.dirname(DATA), { recursive: true });
    fs.writeFileSync(DATA, JSON.stringify(db, null, 2));
  } catch (err) {
    console.error('[store] flush failed:', err.message);
  }
}

export const rooms = () => db.rooms;
export const room = (id) => db.rooms[id] || null;
export const putRoom = (r) => { db.rooms[r.id] = r; save(); return r; };

/* Every moderation act is recorded, including the automatic ones. A verdict
   that nobody can trace back is not a verdict, it is a rumour with a badge. */
export function audit(entry) {
  db.audit.push({ at: new Date().toISOString(), ...entry });
  if (db.audit.length > 5000) db.audit = db.audit.slice(-5000);
  save();
}
export const auditLog = (roomId) =>
  db.audit.filter((e) => !roomId || e.roomId === roomId);

export function id(prefix) {
  return prefix + '_' + Math.random().toString(36).slice(2, 10)
    + Date.now().toString(36).slice(-4);
}
