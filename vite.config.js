import { defineConfig } from 'vite';
import { compactMap } from './src/mapGeometry.js';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { campusPlugin } from './server/campus-api.js';

// The tunnel and the local editor share port 5173. Only publish built files.
const campusPublic = {
  name: 'tnut-public-build',
  configureServer(server) {
    const types = { js: 'text/javascript', css: 'text/css', jpg: 'image/jpeg', glb: 'model/gltf-binary',
      png: 'image/png', webp: 'image/webp', html: 'text/html; charset=utf-8' };
    server.middlewares.use(async (req, res, next) => {
      if (req.headers.host?.split(':')[0].toLowerCase() !== 'tnut.damngocson.id.vn') return next();
      const path = req.url.split('?')[0];
      if (path.startsWith('/api/campus/')) return next();
      const file = path === '/' ? '/index.html' : path;
      if (!['GET','HEAD'].includes(req.method) ||
          (file !== '/index.html' && !/^\/assets\/[\w.-]+\.(js|css|jpg|png|webp|glb)$/.test(file))) {
        res.writeHead(404).end();
        return;
      }
      try {
        const data = await readFile(new URL('./dist' + file, import.meta.url));
        res.writeHead(200, {
          'Content-Type': types[file.split('.').pop()],
          'Content-Length': data.length,
          'Cache-Control': file === '/index.html' ? 'no-cache' : 'public, max-age=31536000, immutable'
        });
        res.end(req.method === 'HEAD' ? undefined : data);
      } catch (error) {
        res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
      }
    });
  }
};

export default defineConfig({
  plugins: [campusPublic, campusPlugin(
    fileURLToPath(new URL('./.tnut-data/tnut.sqlite', import.meta.url)),
    fileURLToPath(new URL('./server/snapshots/tnut.sqlite', import.meta.url))
  ), {
    name: 'compact-campus-map',
    enforce: 'pre',
    transform(source, id) {
      if (id.replaceAll('\\', '/').endsWith('/src/data/tnut_map.json')) {
        return { code: JSON.stringify(compactMap(JSON.parse(source))), map: null };
      }
    }
  }],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.tnut-data/**', '**/*.sqlite*'] },
    watch: { ignored: ['**/.tnut-data/**', '**/server/snapshots/**'] },
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: [
      'tnut.damngocson.id.vn',
      '.damngocson.id.vn',
      'localhost',
      '127.0.0.1'
    ]
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: [
      'tnut.damngocson.id.vn',
      '.damngocson.id.vn',
      'localhost',
      '127.0.0.1'
    ]
  }
});
