// Router gốc: tự nạp src/modules/<tên>/routes.js (export default một express.Router()) và gắn dưới /it4788.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';

const modulesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'modules');

export async function loadModules() {
  const root = express.Router();
  const loaded = [];
  for (const name of fs.readdirSync(modulesDir).sort()) {
    const file = path.join(modulesDir, name, 'routes.js');
    if (!fs.existsSync(file)) continue;
    const mod = await import(pathToFileURL(file).href);
    if (!mod.default) throw new Error(`modules/${name}/routes.js phải "export default" một express.Router()`);
    root.use(mod.default);
    loaded.push(name);
  }
  return { router: root, loaded };
}
