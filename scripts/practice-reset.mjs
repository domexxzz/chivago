/**
 * Start the practice server again, between two rounds of a rehearsal.
 *
 *   node scripts/practice-reset.mjs
 *
 * Reads the key from CHIVAGO_PRACTICE_KEY and never prints it. The live server
 * is refused before the key is sent (lib/practice-server.mjs) and has no reset
 * to call.
 */
import { mustBePractice, practiceAddress, practiceKey, resetPractice, run } from './lib/practice-server.mjs';

await run(async () => {
  const address = practiceAddress();
  const key = practiceKey();
  await mustBePractice(address);
  const done = await resetPractice(address, key);
  console.log(`[practice] ล้างแล้ว ${address}`);
  console.log(`  ร้าน: ${done.shopName}`);
  console.log(`  ยังล็อกอินอยู่: มือถือ ${done.phones} เครื่อง หน้าทีมงาน ${done.consoles} หน้าต่าง`);
  console.log(`  ลบรูปซ้อม: ${done.photos} รูป`);
});
