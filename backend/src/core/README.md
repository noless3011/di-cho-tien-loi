# backend/src/core

Phần lõi dùng chung. **Người phụ trách:** Nguyễn Quang Thịnh. Cần sửa gì trong thư mục này thì nhắn Thịnh.

## Thêm một module mới (ví dụ `foods`)

1. Tạo `src/modules/foods/routes.js`, `export default` một `express.Router()`. Router gốc tự nạp và gắn dưới `/it4788`, không cần đăng ký ở đâu khác.
2. Viết nghiệp vụ trong `service.js`. Module khác chỉ import `service.js` của bạn.
3. Tạo bảng bằng file `db/migrations/0xx_ten.sql` trong dải số của mình. File đã gộp vào main thì **không sửa nữa**, muốn đổi thì tạo file mới.
4. Dữ liệu mẫu (nếu cần): `db/seeds/0xx_ten.js` (xem `db/seeds/010_users.js`).
5. Viết test trong `test/<module>.test.js` (xem `test/auth.test.js`) và thêm request vào `docs/postman/`.

```js
// src/modules/foods/routes.js
import express from 'express';
import { handle } from '../../core/response.js';
import { requireAuth } from '../../core/middleware/auth.js';
import { imageUpload, saveImage } from '../../core/upload.js';
import * as foods from './service.js';

const router = express.Router();
router.get('/food', requireAuth, handle((req) => foods.list(req.user, req.query)));
router.post('/food', requireAuth, imageUpload, handle((req) => foods.create(req.user, req.body, saveImage(req.file))));
export default router;
```

```js
// src/modules/foods/service.js
import { query, one, insert, update, tx } from '../../core/db.js';
import { fail, ok } from '../../core/response.js';
import { str, isBlank } from '../../core/validate.js';
import { writeLog } from '../../core/logger.js';

export async function create(user, body, imageUrl) {
  if (isBlank(body.name)) fail(400, '00147');            // message tự lấy từ codes.js
  const food = await insert('foods', { name: str(body.name), image_url: imageUrl });
  await writeLog(user, 'food.create', { entityType: 'food', entityId: food.id });
  return ok('00160', { food }, undefined, 201);           // -> { code, message, data }
}
```

> **Chú ý:** gắn `requireAuth` **theo từng route**. Không viết `router.use(requireAuth)` không kèm đường dẫn,
> vì mọi module dùng chung tiền tố `/it4788`: làm vậy sẽ chặn luôn cả API đăng nhập của module khác.

## Các file

| File | Nội dung |
|---|---|
| `config.js` | Cấu hình từ `.env` (`config.port`, `config.basePath`, `config.uploadDir`, ...) |
| `db.js` | `query(sql, params)` → mảng dòng · `one()` → một dòng/null · `insert(table, obj)` · `update(table, id, obj)` · `tx(async () => ...)` giao dịch (lỗi thì rollback, mọi `query` bên trong tự dùng chung giao dịch) · `migrate()` · `seedIfEmpty()` |
| `response.js` | `fail(status, code, message?)` ném lỗi · `ok(code, data)` hoặc `ok(code, message, data, status)` · `handle(fn)` bọc handler async |
| `codes.js` | Bảng mã phản hồi sinh từ tài liệu API. Mã mới của nhóm: thêm ở cuối file (dải `005xx`) |
| `validate.js` | `isBlank`, `str`, `num`, `intId`, `parseDate`, `norm`, `isEmail`, `ymd`, `paginate(req.query)`, `pageResult(...)` |
| `middleware/auth.js` | `requireAuth` → `req.user` (dòng bảng `users`) · `requireSystemAdmin` |
| `tokens.js` | Ký/kiểm tra access token (JWT) |
| `upload.js` | `imageUpload` (middleware, trường `image`, tối đa 5MB) · `saveImage(req.file)` → `"/uploads/..."` · `removeImage(url)` |
| `logger.js` | `writeLog(user, action, { entityType, entityId, detail })` → bảng `system_logs` |
| `rateLimit.js` | `rateLimit({ max })` → 429 mã `00024` |
| `mailer.js` | `sendCodeMail(email, code, purpose)` |

## Quyền theo nhóm gia đình

`requireGroup` / `requireGroupAdmin` do **Đỗ Trung Hiếu** viết trong `src/modules/groups/` (GĐ2). Trong lúc chờ,
lấy nhóm của người dùng bằng truy vấn trực tiếp hoặc viết tạm trong module của mình rồi thay sau.

## Hook khi xóa tài khoản

Module nào cần chặn / dọn dữ liệu trước khi xóa tài khoản thì đăng ký:

```js
import { registerBeforeDelete } from '../users/service.js';
registerBeforeDelete(async (user) => { /* fail(400, '005xx', '...') để chặn */ });
```

Bảng tham chiếu `users(id)` nên khai báo `ON DELETE CASCADE` hoặc `ON DELETE SET NULL`.
