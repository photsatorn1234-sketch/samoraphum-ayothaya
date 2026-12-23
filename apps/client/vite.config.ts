import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** service worker ที่เก็บไฟล์ทั้งเกมไว้ เปิดเล่นได้แม้ไม่มีเน็ต รุ่นใหม่แทนรุ่นเก่าเมื่อเปิดครั้งถัดไป */
const offline = (): Plugin => ({
  name: 'offline', apply: 'build',
  generateBundle(_o, bundle) {
    const files = ['/', ...Object.keys(bundle).filter((f) => f.startsWith('assets/') && !f.endsWith('.woff') && !/^assets\/(brain|node\.browser)-/.test(f)).map((f) => `/${f}`), ...readdirSync('public').map((f) => `/${f}`)];
    const v = createHash('sha256').update(files.join()).digest('hex').slice(0, 12);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const C='samo-${v}',F=${JSON.stringify(files)};
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('samo-')&&x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api'))return;
if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>caches.match('/',{ignoreVary:true})));else e.respondWith(caches.match(e.request,{ignoreVary:true}).then(r=>r||fetch(e.request)))});` });
  },
});
/** รูปตอนแชร์ลิงก์ต้องเป็น URL เต็ม Vercel บอกโดเมนให้ตอน build */
const shareImage = (): Plugin => ({
  name: 'share-image',
  transformIndexHtml: (h) => (process.env.VERCEL_PROJECT_PRODUCTION_URL ? h.replace('<meta property="og:type"', `<meta property="og:image" content="https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}/share.jpg" />\n    <meta name="twitter:card" content="summary_large_image" />\n    <meta property="og:type"`) : h),
});
/** มีฐานข้อมูลตอน build จึงเปิดระบบบัญชี ส่งไปแค่ว่ามีหรือไม่มี ไม่ส่งที่อยู่ฐานข้อมูล */
const accounts = (dev: boolean) => JSON.stringify(dev || !!(process.env.DATABASE_URL ?? process.env.POSTGRES_URL));
export default defineConfig(({ command }) => ({
  define: { __ACCOUNTS__: accounts(command === 'serve') },
  plugins: [react(), offline(), shareImage()],
  server: { proxy: { '/api': 'http://127.0.0.1:3001' } },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1600, rollupOptions: { output: { manualChunks: { phaser: ['phaser'], react: ['react', 'react-dom'] } } } },
}));
