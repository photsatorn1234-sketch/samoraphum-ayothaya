import type { Command, PlayerView } from 'shared';
import type { BrainConfig, BrainStatus } from './brain-config.ts';
/** นาฬิกาที่โฮสต์ส่งมา: เวลาเกม ณ เวลาจริง realAt และเดินต่อด้วยอัตรา rate (นาทีเกมต่อมิลลิวินาทีจริง) */
export type Clock = { gameTime: number; realAt: number; rate: number };
export type Ack = { ok: boolean; error?: string };
export type Host = {
  kind: 'solo' | 'online';
  send: (c: Command) => Promise<Ack>;
  setRate?: (rate: number) => void;
  setBrain?: (c?: BrainConfig) => void;
  /** เสร็จเมื่อเซฟครั้งสุดท้ายลงเครื่องแล้ว */
  close: () => void | Promise<void>;
};
export type HostEvents = { onView: (v: PlayerView, c: Clock) => void; onClock: (c: Clock) => void; onStatus: (s: string | undefined) => void; onBrain?: (s: BrainStatus) => void };
/** ความเร็วโหมดเล่นคนเดียว: เวลาจริงต่อหนึ่งวันในเกม */
export const SPEEDS = [
  { label: 'พัก', rate: 0, hint: 'หยุดเวลา' },
  { label: 'ช้า', rate: 1440 / 240000, hint: '1 วันในเกม = 4 นาที' },
  { label: 'ปกติ', rate: 1440 / 90000, hint: '1 วันในเกม = 1 นาทีครึ่ง' },
  { label: 'เร็ว', rate: 1440 / 25000, hint: '1 วันในเกม = 25 วินาที' },
];
