# กรมอุตุฯ มีสอง credential ไม่ใช่ตัวเดียว

เขียน 14 ธ.ค. 2569 · หลังจากไล่หาว่าทำไมหน้า Home ขึ้นว่า
*"ยังไม่สามารถอ่านประกาศเตือนจากกรมอุตุนิยมวิทยา"* ทั้งที่อากาศอ่านได้ปกติ

คำตอบคือ **ยังไม่เคยตั้ง credential ของ API ตัวที่ออกประกาศเตือนเลย** ไม่ใช่
token หมดอายุ และไม่ใช่ฝั่งกรมอุตุฯ ล่ม

---

## 1 — สองตัว คนละ API คนละงาน

| ชื่อ env | API | ให้อะไร | ตั้งบน production แล้วหรือยัง |
|---|---|---|---|
| `TMD_NWP_TOKEN` | `data.tmd.go.th/nwpapi/v1/...` | พยากรณ์รายชั่วโมงไว้ cross-check | **ตั้งแล้ว** |
| `TMD_API_UID` + `TMD_API_KEY` | `data.tmd.go.th/api/WeatherWarningNews/v2/` และ API สถานีตรวจอากาศ | ประกาศเตือน + ค่าตรวจวัดจากสถานี | **ยังไม่ตั้ง** |

ทั้งสองออกจากบัญชี data.tmd.go.th เดียวกัน แต่เป็นคนละ credential และคนละ API
`TMD_NWP_TOKEN` เป็น JWT ส่วนอีกคู่เป็น uid กับ ukey ที่ส่งไปใน query string

**การมี `TMD_NWP_TOKEN` ไม่ได้ช่วยให้ประกาศเตือนทำงาน** และนี่คือจุดที่เข้าใจผิดกันมา

## 2 — ลูกโซ่ที่ทำให้ขึ้นว่าอ่านไม่ได้

```
TMD_API_UID / TMD_API_KEY ว่าง
 → tmdObservationUrl() คืน null              tmd-weather.ts:160
 → askStation = false                        weather.ts:326
 → station = null
 → alerts = station?.warnings ?? null         weather.ts:342
 → officialAlertStatus = 'unavailable'        weather.ts:343
 → การ์ดบน Home แสดง words.alertsUnavailable  SeaAndSky.tsx:238
```

`tmdObservationUrl()` (บรรทัด 160) กับ `tmdWarningUrl()` (บรรทัด 166) เริ่มด้วยบรรทัดเดียวกัน

```ts
if (!config.uid?.trim() || !config.apiKey?.trim()) return null;
```

ขาดตัวใดตัวหนึ่งก็ดับทั้งคู่

## 3 — ข้อความสองอันที่ต่างกัน และอย่าสับสน

| ข้อความ | แปลว่า |
|---|---|
| *ไม่พบประกาศเตือนที่กำลังใช้งาน* (`alertsNone`) | อ่าน API ได้ แต่ตอนนี้ไม่มีประกาศ — **ปกติ** |
| *ยังไม่สามารถอ่านประกาศเตือน* (`alertsUnavailable`) | อ่านไม่ได้เลย — **มีอะไรผิด** |

ถ้าเห็นอันแรกแปลว่าทุกอย่างทำงาน อย่าไปไล่แก้

## 4 — สิ่งที่ดับไปด้วยโดยไม่มีใครสังเกต

```ts
// weather.ts:104
const STATION_AREAS: ReadonlySet<AreaKey> = new Set<AreaKey>(['koh-sichang']);
```

เกาะสีชังเป็นพื้นที่เดียวที่มีสถานีตรวจอากาศผูกไว้ ดังนั้น credential คู่นี้ไม่ได้
ปิดแค่ประกาศเตือน แต่ปิด**ค่าตรวจวัดจากสถานีจริงบนเกาะ**ไปด้วย

ตอนนี้การ์ดอากาศบนสีชังจึงเป็นตัวเลขจาก Open-Meteo ล้วน ไม่มีค่าจากสถานีไทย
มาเทียบ ทั้งที่โค้ดเตรียมรองรับไว้ครบแล้ว ตรวจจากของจริงได้

```json
{"ok":true,"provenance":"live","provider":"open-meteo","tempC":27.7,
 "officialAlertStatus":"unavailable","officialAlerts":[]}
```

`ok:true` กับ `provenance:"live"` ทำให้ดูเหมือนทุกอย่างปกติ ต้องดู
`officialAlertStatus` กับ `provider` ถึงจะเห็นว่าอะไรหายไป

> **เพิ่มเมื่อ 14 ธ.ค. 2569 — ค่าสถานีมีสาเหตุที่สอง ไม่ใช่แค่ credential**
> `TMD_OBSERVATION_API` ชี้ไปที่ `Weather3HoursBySynop/**V2**/` ซึ่งกรมอุตุฯ ไม่ได้ให้บริการ
> เซิร์ฟเวอร์ตอบ **302 กลับไปหน้าแรก** ไม่ใช่ error ค่าสถานีจึงไม่มีทางมาถึงแม้ตั้ง credential ครบ
> ตารางบนหน้า `data.tmd.go.th/api/index1.php` ระบุว่า `Weather3HoursBySynop` เป็น
> **version 1.00** ส่วน `WeatherWarningNews` เป็น **2.00** — สองตัวนี้คนละเวอร์ชันกัน
> แก้เป็น `v1` แล้ว ทดสอบกับเซิร์ฟเวอร์จริง 14 ธ.ค. 2569 ได้ 200 พร้อม 64 สถานี
> และมี **WMO 48460 ของเกาะสีชัง** อยู่ในนั้น
>
> **ประกาศเตือน (`WeatherWarningNews/v2/`) ไม่ได้ผิด** ดับเพราะ credential อย่างเดียว

## 5 — วิธีตั้ง

`wrangler` ถามค่าแบบ interactive ค่าจึงไม่ตกไปอยู่ใน history หรือในแชต

```powershell
cd E:\d-rescue\Chivago\apps\api; npx wrangler secret put TMD_API_UID
```

```powershell
cd E:\d-rescue\Chivago\apps\api; npx wrangler secret put TMD_API_KEY
```

**เจ้าของเป็นคนตั้งเอง** อย่าวางค่าลงในแชต ไฟล์ หรือ commit และอย่าใส่ลง
`wrangler.jsonc` เพราะไฟล์นั้นอยู่ใน repo สาธารณะ

ไม่ต้อง deploy ใหม่ — secret มีผลกับ Worker ที่รันอยู่เลย

## 6 — วิธีตรวจว่าติดแล้ว

รอให้ cache หมดอายุก่อน

| cache | อายุ |
|---|---|
| `WEATHER_TTL_MS` | 5 นาที |
| `TMD_TTL_MS` (ประกาศเตือน) | 30 นาที |
| `TMD_STATION_TTL_MS` (สถานี) | 15 นาที |

cron รันทุกชั่วโมงนาทีที่ 7 (`"crons": ["7 * * * *"]`)

```powershell
curl.exe -s "https://www.chivargo.com/areas/koh-sichang/weather"
```

ถ้า `officialAlertStatus` เปลี่ยนจาก `"unavailable"` เป็น `"none"` หรือ
`"active"` คือติดแล้ว ถ้าเป็น `"active"` ให้ดู `officialAlerts` ว่ามีประกาศอะไร

ถ้ายังเป็น `"unavailable"` หลังผ่าน 30 นาทีแล้ว แปลว่า credential ผิดหรือหมดอายุ
ไม่ใช่เรื่องยังไม่ตั้ง — คนละปัญหากัน

## 7 — ชื่อ env ทั้งหมดในหมวด TMD

ตัวที่เหลือมีค่า default ในโค้ดอยู่แล้ว ไม่ต้องตั้งถ้าไม่ได้จะเปลี่ยนพฤติกรรม

```
TMD_API_KEY  TMD_API_UID  TMD_NWP_TOKEN
TMD_HOURLY_API  TMD_OBSERVATION_API  TMD_WARNING_API
TMD_TTL_MS  TMD_STATION_TTL_MS  TMD_OBSERVATION_MAX_AGE_MS
TMD_TIMEOUT_MS  TMD_RETRY_AFTER_MS  TMD_BODY_BYTES
TMD_TEMP_TOLERANCE_C  TMD_WIND_TOLERANCE_KN
```

`wrangler secret list` บอกได้ว่าตั้งอะไรไว้บ้าง **โดยไม่แสดงค่า** ใช้คำสั่งนี้
ตรวจได้เสมอและปลอดภัย

---

ดูเพิ่ม: [71-moving-the-data-to-cloudflare.md](71-moving-the-data-to-cloudflare.md)
§ เรื่องการจัดการ secret บน Workers
