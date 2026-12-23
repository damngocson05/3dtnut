import { openCampusDatabase } from './campus-db.js';

function send(res, status, result) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(result));
}

function localClient(req) {
  const { host, origin, forwarded } = req.headers;
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
    /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host) &&
    !forwarded && !req.headers['x-forwarded-for'] &&
    (!origin || origin === 'http://' + host || origin === 'https://' + host);
}

async function readBody(req, limit) {
  const chunks = [];
  let bytes = 0;
  for await (const part of req) {
    bytes += part.length;
    if (bytes > limit) throw Object.assign(new Error('Payload too large'), { status: 413 });
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}

async function parseUpload(req) {
  const type = req.headers['content-type'] ?? '';
  if (!type.startsWith('multipart/form-data;')) throw new TypeError();
  const body = await readBody(req, 49 * 1024 * 1024);
  const data = await new Response(body, { headers: { 'Content-Type': type } }).formData();
  const metadata = JSON.parse(data.get('record'));
  const files = data.getAll('photo');
  if (!Array.isArray(metadata.captions) || metadata.captions.length !== files.length || files.length > 6) throw new TypeError();
  const photos = await Promise.all(files.map(async (file, i) => ({
    caption: metadata.captions[i], mime: file.type, content: new Uint8Array(await file.arrayBuffer())
  })));
  return { ...metadata, photos };
}

async function sendBuilding(res, record) {
  if (!record) return send(res, 200, null);
  const { photos, ...metadata } = record;
  const form = new FormData();
  form.set('record', JSON.stringify({ ...metadata, captions: photos.map(p => p.caption) }));
  for (const photo of photos) form.append('photo', new Blob([photo.content], { type: photo.mime }), 'image');
  const encoded = new Response(form);
  res.writeHead(200, { 'Content-Type': encoded.headers.get('Content-Type') });
  for await (const chunk of encoded.body) res.write(chunk);
  res.end();
}

export function campusApi(database) {
  return async (req, res, next) => {
    const path = req.url.split('?')[0];
    if (!path.startsWith('/api/campus/')) return next();
    res.setHeader('Cache-Control', 'no-store');
    if (path === '/api/campus/layout' && req.method === 'GET' &&
        req.headers.host?.split(':')[0].toLowerCase() === 'tnut.damngocson.id.vn') {
      try {
        const { revision, settings } = database.readEditor();
        if (!settings) return send(res, 503, { error: 'layout_unavailable' });
        const { roadDraft, ...layout } = settings;
        return send(res, 200, { revision, settings: layout });
      } catch {
        return send(res, 500, { error: 'layout_unavailable' });
      }
    }
    if (!localClient(req)) return send(res, 403, { error: 'local_only' });
    const building = /^\/api\/campus\/buildings\/([\w-]{1,128})$/.exec(path);
    if (!building && path !== '/api/campus/editor') return send(res, 404, { error: 'unknown_route' });
    try {
      if (req.method === 'GET') {
        if (building) return await sendBuilding(res, database.readBuilding(building[1]));
        return send(res, 200, database.readEditor());
      }
      if (req.method !== 'PUT') return send(res, 405, { error: 'method' });
      if (building) return send(res, 200, database.writeBuilding(building[1], await parseUpload(req)));
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') return send(res, 415, { error: 'content_type' });
      const data = JSON.parse((await readBody(req, 4 * 1024 * 1024)).toString('utf8'));
      return send(res, 200, database.writeEditor(data));
    } catch (error) {
      const status = error.status ?? (error instanceof SyntaxError || error instanceof TypeError ? 400 : 500);
      if (status === 500) console.error('Campus database error', error);
      if (!res.headersSent) send(res, status, { error: status === 409 ? 'stale_revision' : 'request_failed' });
      else res.destroy();
    }
  };
}

export function campusPlugin(file, snapshot) {
  function attach(server) {
    const db = openCampusDatabase(file, snapshot);
    server.middlewares.use(campusApi(db));
    server.httpServer?.once('close', () => db.close());
  }
  return { name: 'tnut-campus-sqlite', configureServer: attach, configurePreviewServer: attach };
}
