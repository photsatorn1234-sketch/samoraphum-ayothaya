import { createApp } from './app.ts';
const origins = (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173').split(',').map((s) => s.trim());
const s = await createApp({ dataDir: process.env.DATA_DIR ?? './data', origins });
await s.app.listen({ port: Number(process.env.PORT ?? 3001), host: '0.0.0.0' });
console.log(`เซิร์ฟเวอร์พร้อมที่พอร์ต ${process.env.PORT ?? 3001} รับจาก ${origins.join(', ')}`);
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, () => void s.close().then(() => process.exit(0)));
