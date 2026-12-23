import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/.vercel/**', '**/dist/**', '**/node_modules/**', 'packages/shared/src/maps/**'] },
  ...tseslint.configs.recommended,
  {
    // กฎเกมต้องเป็นฟังก์ชันบริสุทธิ์: ห้ามอ่านนาฬิกาเครื่องหรือสุ่มนอก rng ที่ seed ได้
    files: ['packages/shared/src/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'ใช้ Rng ใน state' },
        { object: 'Date', property: 'now', message: 'รับเวลาเป็นพารามิเตอร์' },
      ],
    },
  },
);
