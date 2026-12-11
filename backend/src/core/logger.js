// Nhật ký hệ thống (bảng system_logs). Module nào cũng có thể ghi; trang quản trị đọc qua GET admin/logs.
import { insert } from './db.js';

/**
 * Ghi một dòng nhật ký. Không bao giờ làm hỏng thao tác chính (lỗi ghi log chỉ in ra console).
 *   await writeLog(req.user, 'fridge.create', { entityType: 'fridge_item', entityId: item.id, detail: { foodName } })
 */
export async function writeLog(user, action, { entityType = null, entityId = null, detail = {} } = {}) {
  try {
    await insert('system_logs', {
      user_id: user?.id ?? null,
      action,
      entity_type: entityType,
      entity_id: entityId,
      detail: JSON.stringify(detail ?? {}),
    });
  } catch (e) {
    console.error('writeLog failed:', e.message);
  }
}
