import { fileURLToPath } from 'node:url';
import { exportCampusSnapshot, openCampusDatabase } from '../server/campus-db.js';

const path = name => fileURLToPath(new URL('../' + name, import.meta.url));
const file = path('.tnut-data/tnut.sqlite');
const snapshot = path('server/snapshots/tnut.sqlite');

if (process.argv[2] === 'export') {
  exportCampusSnapshot(file, snapshot);
  console.log('Đã tạo bản SQLite để commit tại', snapshot);
} else if (process.argv[2] === 'restore') {
  const db = openCampusDatabase(file);
  const backup = path(`.tnut-data/backups/tnut-${Date.now()}.sqlite`);
  try {
    db.restoreSnapshot(snapshot, backup);
    console.log('Đã nhận bố cục phiên bản', db.readEditor().revision);
    console.log('Dữ liệu trước khi khôi phục ở', backup);
  } finally { db.close(); }
} else {
  throw new Error('Dùng npm run db:snapshot hoặc npm run db:restore');
}
