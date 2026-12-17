# เชื่อม Instagram เพื่อลงสตอรี่จากแอป

เขียน 17 ธ.ค. 2569 · ทำตามลำดับจากบนลงล่าง ทำบนคอมพิวเตอร์ง่ายกว่ามือถือ

**ทำไมต้องมี** เว็บส่งไฟล์เข้าหน้าแชร์ของโทรศัพท์ได้ แต่หลังจากนั้น Instagram เป็นคนเลือกว่า
จะให้ทำอะไรต่อ บน iPhone มันให้แค่โพสต์กับแชต ไม่มีสตอรี่ ทางเดียวที่ลงสตอรี่จาก ChivarGo ได้จริง
คือ API ของ Meta ที่โพสต์แทนบัญชีซึ่งเจ้าของกดเชื่อมไว้

**ได้อะไร** เจ้าของบัญชีเปิดคลิปของตัวเอง กดแชร์ กด "ลงสตอรี่เลย" แล้วคลิปขึ้นสตอรี่ ไม่ต้องเปิด Instagram

**ยังไม่ได้อะไร** ผู้ใช้ทั่วไปยังเชื่อมไม่ได้ Meta ให้ใช้ก่อนได้เฉพาะบัญชีที่ทีมเพิ่มไว้ในหน้าแอป
บัญชีของคนอื่นต้องผ่าน App Review และยืนยันตัวตนธุรกิจก่อน ดูข้อ 6

> **คู่มือในอินเทอร์เน็ตส่วนใหญ่ใช้ไม่ได้แล้ว** แอป Meta ที่สร้างตั้งแต่ปลายเดือนตุลาคม 2569
> ใช้ "API setup with Instagram login" ไม่ได้ ได้แต่ **"API setup with Unified login"**
> โค้ดของเราทำมาสำหรับแบบใหม่นี้แบบเดียว

---

## 1 — เตรียมบัญชี

**บัญชี Instagram**

- ต้องเป็น **บัญชีมืออาชีพ แบบธุรกิจ (Business)** และตั้งเป็น **สาธารณะ**
- เปลี่ยนได้ในแอป Instagram: การตั้งค่า → ประเภทบัญชีและเครื่องมือ → เปลี่ยนเป็นบัญชีมืออาชีพ → ธุรกิจ
- ต้องรู้รหัสผ่าน เพราะหน้าล็อกอินเปิดในเบราว์เซอร์ ไม่ได้เปิดในแอป
- ไม่ต้องมีเพจ Facebook

**พอร์ตโฟลิโอธุรกิจ (Business portfolio)** ต้องมี ถ้าไม่มี Meta จะซ่อนหน้าตั้งค่าที่ต้องใช้

- สร้างฟรีที่ [business.facebook.com](https://business.facebook.com/)
- เพิ่มบัญชี Instagram ข้างบนเข้าไปในพอร์ตโฟลิโอเดียวกัน

## 2 — สร้างแอปในหน้า Meta

เปิด [developers.facebook.com/apps](https://developers.facebook.com/apps) แล้วกดสร้างแอป

1. ชื่อแอป `ChivarGo` และอีเมลที่ติดต่อได้
2. หน้า **เพิ่มกรณีการใช้งาน** กดตัวกรอง **การจัดการเนื้อหา** ทางซ้าย แล้วติ๊กข้อที่ชื่อประมาณ
   **จัดการข้อความและเนื้อหาบน Instagram** (Manage messaging & content on Instagram)
   ถ้าหาไม่เจอให้ดูใน "ทั้งหมด" ข้อที่อยู่ใต้ "อื่นๆ" ไม่ใช่ข้อที่ต้องใช้
3. หน้าธุรกิจ **ต้องเลือกพอร์ตโฟลิโอจากข้อ 1** อย่าข้าม
4. อ่านข้อกำหนด แล้วกดสร้างแอป

## 3 — ตั้งค่าในแอปนั้น

ไปที่ **Use cases** → **Manage messaging & content on Instagram** → **Customize** →
แท็บ **API setup with Unified login**

**3.1 Configure your app**

1. กด **Create new configuration**
2. ในหน้าตัวอย่าง กด **Edit permissions** ให้เหลือสามข้อนี้ แล้วเอาข้ออื่นออก

   | สิทธิ์ | ใช้ทำอะไร |
   | --- | --- |
   | `instagram_basic` | อ่านชื่อบัญชี Meta บังคับให้มี |
   | `instagram_content_publish` | ลงสตอรี่ |
   | `instagram_manage_messages` | Meta บังคับให้มี โค้ดของเราไม่ได้ใช้ |

3. ดูในหน้าตัวอย่างว่าโทเค็นตั้งเป็น **ไม่หมดอายุ (Never)**
4. กด **Use this configuration**
5. ช่อง **Redirect URL** ใส่บรรทัดนี้ให้ตรงทุกตัวอักษร แล้วกด Save

   ```
   https://chivargo.com/auth/instagram/callback
   ```

6. ดูใน **Login URL** ที่ขึ้นมา คัดลอกตัวเลขหลัง `config_id=` เก็บไว้ใช้ข้อ 4

**3.2 Generate access tokens**

1. กด **Add account** เพื่อเชิญบัญชี Instagram จากข้อ 1 เป็น **Instagram Tester**
2. เปิด instagram.com ด้วยบัญชีนั้น ไปที่ **Settings → Website permissions → Apps and websites →
   Tester Invites** แล้วกดรับ
3. **ไม่ต้องกด Generate token และไม่ต้องคัดลอกโทเค็น** ระบบของเราขอเอง

**3.3 ข้าม Configure webhooks**

**3.4 App settings → Basic** ใส่สองช่องนี้แล้ว Save

| ช่อง | ค่า |
| --- | --- |
| Privacy Policy URL | `https://chivargo.com/privacy` |
| User data deletion เลือกแบบ *Data deletion instructions URL* | `https://chivargo.com/privacy#instagram` |

## 4 — ใส่ค่าลงเซิร์ฟเวอร์

ต้องใช้สามค่า **App ID กับ App secret ให้เอาจาก App settings → Basic** เท่านั้น
ถ้าเห็นค่าที่ชื่อ *Instagram app ID* หรือ *Instagram app secret* อย่าใช้ เป็นของระบบเก่า

> **ห้ามส่ง app secret ในแชต ในอีเมล หรือใน PR** ใครมีค่านี้ปลอมเป็นแอปเราได้
> วางตรงหน้าต่างที่คำสั่งถามเท่านั้น

รันทีละคำสั่ง แต่ละคำสั่งจะรอให้วางค่าแล้วกด Enter

App ID

```powershell
cd E:\d-rescue\Chivago\apps\api; npx wrangler secret put CHIVAGO_META_APP_ID
```

App secret

```powershell
cd E:\d-rescue\Chivago\apps\api; npx wrangler secret put CHIVAGO_META_APP_SECRET
```

ตัวเลข `config_id` จากข้อ 3.1

```powershell
cd E:\d-rescue\Chivago\apps\api; npx wrangler secret put CHIVAGO_META_CONFIG_ID
```

ถ้าโค้ดชุดนี้ขึ้นเว็บแล้ว ตั้งค่าเสร็จมีผลเลย ไม่ต้องดีพลอยใหม่

## 5 — เชื่อมบัญชี แล้วลองจริง

1. เปิด `https://chivargo.com/?connect=instagram` ใน Chrome หรือ Safari แล้วล็อกอิน ChivarGo
   **ด้วยบัญชีที่ใช้ลงคลิป** อย่าเปิดจากในแอป LINE เพราะตอนกลับมาอาจเป็นคนละเบราว์เซอร์
2. กด **เชื่อม Instagram** จะไปหน้าของ Meta แล้วทำตามนี้
   - ล็อกอินด้วย Instagram หรือ Facebook ก็ได้
   - เลือกพอร์ตโฟลิโอจากข้อ 1
   - เลือกบัญชี Instagram **บัญชีเดียว**
   - ถ้าถามเรื่องบัญชีโฆษณา ให้ข้าม
   - กดอนุญาต
3. กลับมาที่หน้าตั้งค่าของ ChivarGo ต้องเห็นชื่อบัญชี
4. เปิดคลิปของตัวเอง กดแชร์ กด **ลงสตอรี่เลย** รูปขึ้นเกือบทันที คลิปใช้เวลาราวหนึ่งถึงสองนาที
   ปิดหน้าไปก่อนได้
5. เปิด Instagram ดูสตอรี่ว่าขึ้นจริงและมีเสียง

เชื่อมครั้งเดียวใช้ได้ไปเรื่อยๆ จนกว่าจะกดยกเลิกการเชื่อม ลบบัญชี ChivarGo หรือเปลี่ยน app secret

### ถ้าไม่ผ่าน

| เห็นอะไร | แปลว่า | ทำอะไร |
| --- | --- | --- |
| ไม่มีแท็บ *API setup with Unified login* | แอปยังไม่ได้ผูกพอร์ตโฟลิโอ | ผูกใน App settings → Basic |
| *ยังไม่ได้เปิดใช้การเชื่อม Instagram* | เซิร์ฟเวอร์ยังไม่มีค่าครบสามตัว | ทำข้อ 4 ให้ครบ |
| หน้า Meta ขึ้นว่าโหลด URL ไม่ได้ หรือ redirect ไม่ตรง | ช่อง Redirect URL ไม่ตรงทุกตัวอักษร | คัดลอกจากข้อ 3.1 ใส่ใหม่ |
| หน้า Meta ไม่มีปุ่มล็อกอินด้วย Instagram | configuration เป็นแบบที่ใช้กับ Instagram ไม่ได้ | ต้องมีป้าย *Instagram Login Compatible* ถ้าไม่มีให้สร้างใหม่ตามข้อ 3.1 |
| หน้า Meta ไม่มีบัญชี Instagram ให้เลือก | เป็นบัญชีส่วนตัว หรืออยู่พอร์ตโฟลิโออื่น | ดูข้อ 1 |
| *หน้าของ Meta ไม่ได้ส่งบัญชี Instagram กลับมา* ทั้งที่เลือกแล้ว | อาการที่คนอื่นเจอกับแอปใหม่ | ดูกล่องข้างล่าง |
| *เลือกบัญชี Instagram มาหลายบัญชี* | ระบบไม่เดาว่าจะลงบัญชีไหน | เชื่อมใหม่ เลือกบัญชีเดียว |
| *ต้องทำให้เสร็จในเบราว์เซอร์เดียวกันภายใน 15 นาที* | กลับมาคนละเบราว์เซอร์ หรือทิ้งไว้นาน | เปิดลิงก์ใหม่ในคอมพิวเตอร์ |
| *เชื่อม Instagram ไม่สำเร็จ* | Meta ไม่รับค่าที่เราส่ง มักเป็น app secret ผิดตัว | ใส่ค่าจาก App settings → Basic ใหม่ |
| *สตอรี่ต้องยาว 3 ถึง 60 วินาที* | คลิปสั้นหรือยาวไป หรือไฟล์เสีย | ใช้คลิปอื่น |
| *Instagram ไม่ได้ยืนยันว่าขึ้นแล้วหรือยัง* | ส่งคำสั่งลงสตอรี่ไปแล้ว แต่คำตอบหายกลางทาง | เปิด Instagram ดูก่อน ถ้ายังไม่ขึ้นค่อยกดส่งอีกครั้ง |
| *ยังไม่ให้สิทธิ์โพสต์* | configuration ไม่มี `instagram_content_publish` หรือบัญชีย้ายพอร์ตโฟลิโอ | ดูข้อ 3.1 แล้วยกเลิกการเชื่อมและเชื่อมใหม่ |

> **ถ้าเลือกบัญชีแล้ว แต่แอปบอกว่าไม่ได้บัญชีกลับมา** เอกสารของ Meta บอกว่าสามสิทธิ์ในข้อ 3.1 พอแล้ว
> แต่มีนักพัฒนารายงานว่าต้องเพิ่ม `business_management` ด้วย
> ([รายงานต้นทาง](https://github.com/diwenne/openreply/issues/104)) วิธีทำคือเพิ่มผลิตภัณฑ์
> **Facebook Login for Business** ในแอป → **Configurations** → **Edit** อันเดิม → เพิ่มสิทธิ์นี้ →
> กลับไปเชื่อมใหม่ `config_id` ยังเป็นเลขเดิม
>
> ลองแบบไม่มีก่อน เพราะสิทธิ์นี้กว้างมาก ให้แอปจัดการทั้งพอร์ตโฟลิโอได้

เหตุผลเต็มจาก Meta อยู่ใน log ของ Worker บรรทัดที่ขึ้นต้นว่า `[instagram]` ไม่มีโทเค็นในนั้น

## 6 — ถ้าจะเปิดให้ทุกคน

ต้องทำสามอย่าง

1. ขอ **Advanced Access** ผ่าน **App Review** ให้ครบทุกสิทธิ์ใน configuration
2. ทำ **Business Verification**
3. เปลี่ยนแอปเป็น **Live**

Meta จะขอวิดีโอหน้าจอที่แสดงการเชื่อมและการลงสตอรี่จริง ดังนั้นทำข้อ 1 ถึง 5 ให้ผ่านก่อน
แล้วอัดหน้าจอไว้ใช้ได้เลย

`instagram_manage_messages` เป็นจุดที่ต้องเตรียมคำตอบ เพราะ Meta บังคับให้มี แต่เราไม่ได้ใช้

ก่อนผ่านรีวิว แอปตั้งใจไม่โชว์ปุ่มเชื่อมให้คนทั่วไป เพราะกดแล้ว Meta จะปฏิเสธ
ทางเข้ามีลิงก์ในข้อ 5 อย่างเดียว (`apps/mobile/src/api/instagram.ts`)

---

## สำหรับคนดูแลโค้ด

| เรื่อง | ไฟล์ |
| --- | --- |
| ขั้นตอนเชื่อม ลายเซ็น และการเข้ารหัสโทเค็น | `apps/api/src/instagram-auth.ts` |
| คำสั่งที่ส่งถึง Meta และความหมายของ error | `apps/api/src/instagram-api.ts` |
| บัญชีที่เชื่อม และการลบ | `apps/api/src/instagram-account.ts` |
| ลำดับการลงสตอรี่ และกฎว่าห้ามลงซ้ำ | `apps/api/src/instagram-story.ts` |
| Meta จำลองสำหรับเทสต์ | `apps/api/src/fake-instagram.ts` |

- โทเค็นเข้ารหัสด้วยกุญแจที่ได้จาก app secret **เปลี่ยน app secret เมื่อไหร่ ทุกบัญชีต้องเชื่อมใหม่**
- โทเค็นเป็นของ system user ในพอร์ตโฟลิโอ ไม่ใช่ของบัญชี Instagram `/me` จึงไม่ใช่บัญชีที่จะโพสต์
  ต้องถามจาก `/me/assigned_instagram_accounts`
- ไม่มีโค้ดต่ออายุโทเค็น เพราะค่าเริ่มต้นไม่หมดอายุ ถ้าใครตั้ง configuration ให้หมดอายุ
  แอปจะบอกให้เชื่อมใหม่เมื่อถึงวัน
- ถอนแอปออกจากฝั่ง Meta แล้ว เราโพสต์ไม่ได้อีก แต่แถวในฐานข้อมูลยังอยู่จนกว่าเจ้าของจะกดยกเลิกการเชื่อม
  หรือกดลงสตอรี่ครั้งถัดไปแล้ว Meta ปฏิเสธ หน้า `/privacy` เขียนไว้ตามนี้
- สตอรี่ที่ขึ้นแล้วลบจากฝั่งเราไม่ได้ ต้องลบใน Instagram
- **ยังไม่ได้ยืนยันกับ Meta จริง** ทุกอย่างทดสอบกับ Meta จำลองตามเอกสาร จุดที่ต้องดูตอนลองครั้งแรก
  คือรายชื่อบัญชีกลับมาครบไหมโดยไม่มี `business_management`

เอกสารของ Meta ที่ใช้:
[Unified Login: เริ่มต้น](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started) ·
[หน้าที่ผู้ใช้จะเห็น](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/business-onboarding) ·
[แก้ปัญหา](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/eligibility-and-troubleshooting) ·
[แอปใหม่ใช้แบบเก่าไม่ได้](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/migration-guide) ·
[แลกรหัสเป็นโทเค็น](https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow) ·
[Content Publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing) ·
[App Review](https://developers.facebook.com/documentation/instagram-platform/app-review)
