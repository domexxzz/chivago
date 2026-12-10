/**
 * Local-only sample stays for the Novotel operator walkthrough.
 *
 * These rows are clearly marked DEMO, are never run by migrations or server
 * startup, and therefore cannot appear in production by accident.
 * Run with: pnpm --filter @chivago/api demo:accommodation-stays
 */

import { cancelReservation, createReservation } from './accommodation-service.ts';
import { openDb } from './db-node.ts';
import { islandDateKey } from '@chivago/core';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Demo accommodation stays cannot be seeded in production.');
}

const OPERATOR_ID = 'op-novotel-koh-sichang';
const DEMO_NOTE = '[DEMO] ข้อมูลตัวอย่างสำหรับหน้าสมุดผู้เข้าพักรายวัน';
const DAY = 86_400_000;
const shift = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

const db = openDb();
const property = db.prepare(`SELECT id FROM accommodation_properties
  WHERE operator_id=? AND status<>'archived' ORDER BY updated_at DESC LIMIT 1`).get(OPERATOR_ID) as { id: string } | undefined;
if (!property) throw new Error('Novotel accommodation property was not found.');

const rooms = db.prepare(`SELECT id,name FROM accommodation_room_types
  WHERE property_id=? AND active=1 AND room_count_verified=1 ORDER BY created_at,id`).all(property.id) as unknown as Array<{ id: string; name: string }>;
if (rooms.length < 4) throw new Error('Four verified Novotel room types are required before seeding sample stays.');

const today = islandDateKey(new Date());
const examples = [
  { guestName:'คุณอนงค์ แซ่ลิ้ม',guestPhone:'081-234-5678',roomTypeId:rooms[0]!.id,roomNumber:'D-204',checkInDate:shift(today,-1),checkOutDate:shift(today,2),adults:2,children:1 },
  { guestName:'Daniel Wong',guestPhone:'089-456-1122',roomTypeId:rooms[1]!.id,roomNumber:'P-102',checkInDate:today,checkOutDate:shift(today,2),adults:2,children:0 },
  { guestName:'Li Wei',guestPhone:'086-778-3041',roomTypeId:rooms[2]!.id,roomNumber:'V-01',checkInDate:today,checkOutDate:shift(today,3),adults:2,children:0 },
  { guestName:'Anna Müller',guestPhone:'082-904-5510',roomTypeId:rooms[3]!.id,roomNumber:'FV-02',checkInDate:shift(today,1),checkOutDate:shift(today,4),adults:3,children:2 },
] as const;

for (const example of examples) {
  const exists = db.prepare(`SELECT 1 FROM accommodation_reservations
    WHERE property_id=? AND guest_name=? AND check_in_date=? AND note=?`).get(
    property.id, example.guestName, example.checkInDate, DEMO_NOTE,
  );
  if (exists) continue;
  createReservation(db, OPERATOR_ID, property.id, { ...example, rooms:1, note:DEMO_NOTE });
}

const cancelledName = 'Ploy K.';
const cancelled = db.prepare(`SELECT id,status FROM accommodation_reservations
  WHERE property_id=? AND guest_name=? AND note=?`).get(property.id,cancelledName,DEMO_NOTE) as { id:string;status:string } | undefined;
if (!cancelled) {
  const made = createReservation(db,OPERATOR_ID,property.id,{
    guestName:cancelledName,guestPhone:'095-113-8820',roomTypeId:rooms[0]!.id,roomNumber:'D-207',
    checkInDate:today,checkOutDate:shift(today,1),rooms:1,adults:1,children:0,note:DEMO_NOTE,
  });
  cancelReservation(db,OPERATOR_ID,made.id);
}

console.log(`[chivago] seeded ${examples.length} confirmed sample stays and one cancelled stay for ${today}`);
