# דרישות אינטגרציה: מחזור חיי אירוע ותהליך הרכישה

המסמך מתעד את נקודות המגע בין תהליך הפרסום, הביטול והמחיקה לבין תהליך בחירת המושבים, הנעילות והרכישה. הקבצים של תהליך הרכישה שייכים לחברת הצוות שאחראית עליו. בענף `feature/organizer-dashboard` הם **לא שונו**: `holdController.js`, `holdRoutes.js`, `seatController.js`, `seatRoutes.js`, `ticketController.js` והמודלים `Order`, `Ticket`, `Payment` ו־`SeatReservation`.

## רקע: מצבי אירוע

| שדה | ערכים | משמעות |
|---|---|---|
| `publicationStatus` | `draft` / `pending` / `published` | טיוטה / ממתין לאישור מנהל / פורסם |
| `status` | `upcoming` / `ongoing` / `completed` / `cancelled` | שלב האירוע. `cancelled` = בוטל |
| `deletionRequest.status` | `pending` / `approved` / `rejected` | בקשת מחיקה או ביטול של המפיק |

אירוע ישן **ללא** השדה `publicationStatus` נחשב מפורסם (`PUBLISHED_FILTER` ב־`server/models/Event.js`).

**מצב המכירה** מחושב ב־`getSalesStatus(event)` בקובץ `server/utils/eventLifecycle.js`. הפונקציה `isEventOpenForSales(event)` מחזירה `true` רק כשהמצב הוא `open`.

| `salesStatus` | מתי |
|---|---|
| `open` | האירוע מפורסם (או ישן), `status === 'upcoming'`, שעת ההתחלה לא הגיעה, ואין בקשת ביטול פתוחה |
| `paused` | כמו `open`, אבל יש בקשת ביטול פתוחה (`deletionRequest.status === 'pending'`). אם המנהל דוחה את הבקשה, המכירה חוזרת ל־`open` |
| `cancelled` | `status === 'cancelled'` |
| `closed` | כל מצב אחר: טיוטה, ממתין לאישור, הסתיים או שכבר התחיל |

השדה `salesStatus` מוחזר מ־`GET /api/events` ומ־`GET /api/events/:id`, וגם ברשימות של המפיק והמנהל. בנתיבים הציבוריים לא מוחזרים השדות הפנימיים `deletionRequest`, `rejectionReason`, `submittedAt` ו־`cancellationReason`.

**זמנים:** כל החישובים של תאריך ושעה נעשים לפי **Asia/Jerusalem**, כולל מעבר לשעון קיץ ולשעון חורף, ולא לפי אזור הזמן של השרת. `eventDate` נשמר כחצות UTC של התאריך שנבחר בטופס, והשעות (`startTime` ו־`endTime`) הן שעון ישראל. הבדיקות עברו כשהשרת רץ באזורי הזמן UTC, America/New_York ו־Asia/Tokyo.

## 1. שריון מושבים באירוע שאינו פתוח למכירה: **נחסם**

- **מה נעשה:** `server/middleware/eventSalesGuard.js` (`requireEventOpenForSales`) מחובר ב־`server.js` **לפני** `holdRoutes`:
  ```js
  app.post('/api/holds', verifyToken, requireEventOpenForSales)
  app.use('/api/holds', holdRoutes)
  ```
  הוא בודק את `eventId` מגוף הבקשה ומחזיר:
  - `409` עם `salesStatus: 'paused'`, כשיש בקשת ביטול פתוחה.
  - `409 Event is not open for sales` עם `salesStatus`, בכל מצב אחר שאינו `open`.
  - `404`, לאירוע שלא קיים.

  מזהה חסר או לא תקין ממשיך הלאה, ו־`createHold` מחזיר עליו 400 כמו קודם.
- **הארכת נעילה קיימת** עוברת גם היא דרך `POST /api/holds`, ולכן גם היא נחסמת כשהמכירה מושהית. נעילות שכבר קיימות פגות תוך 10 דקות.
- **בממשק:** בדף פרטי האירוע (`EventDetailsPage`), כשהאירוע אינו פתוח למכירה, מוצגת הודעה במקום הקישור "לבחירת מושבים". דף המושבים עצמו (`EventSeatingPage`) לא שונה. אם לקוח נכנס אליו ישירות, השרת מחזיר 409 בניסיון שריון, וכדאי שהדף יציג למשתמש את ההודעה.
- **ללא שינוי:** שחרור נעילה (`DELETE /api/holds`) תמיד מותר.
- **פער שנותר (לתיאום):** הבדיקה ב־middleware רצה **לפני** הטרנזקציה של `createHold`. ביטול או בקשת ביטול שמגיעים באותו רגע ממש עלולים לאפשר נעילה אחת.

### למה קריאה נוספת בתוך הטרנזקציה לא מספיקה (נבדק בפועל)

ב־MongoDB, טרנזקציה עובדת על snapshot. התנגשות (`WriteConflict`) קורית רק כששתי פעולות **כותבות** לאותו מסמך. טרנזקציה שרק **קוראת** את מסמך האירוע לא מתנגשת בביטול שמעדכן אותו. לכן התרחיש הבא אפשרי:

1. השריון קורא את האירוע בתוך הטרנזקציה. האירוע פתוח.
2. המנהל מבטל את האירוע, והביטול נשמר.
3. השריון מוסיף את הנעילה, וה־commit **מצליח**. נוצרה נעילה על אירוע מבוטל.

ההצעה הקודמת במסמך הזה (`findById` בתוך הטרנזקציה) **לא מונעת את זה**. זה נבדק מול MongoDB 8 מקומי, עם replica set וטרנזקציות אמיתיות.

### הפתרון: כתיבה מותנית למסמך האירוע (`lockEventForSales`)

הפונקציה `lockEventForSales(eventId, session)` בקובץ `server/utils/eventLifecycle.js` כבר קיימת, אבל עוד לא מחוברת. היא מבצעת `findOneAndUpdate` עם כל התנאים של "פתוח למכירה", ומגדילה את `salesLockVersion`. זו **כתיבה** למסמך האירוע, ולכן כל פעולה שמשנה אותו (ביטול, בקשת ביטול, מחיקה) מתנגשת בה:
- **ביטול שמגיע אחרי הנעילה ממתין** עד שהטרנזקציה של השריון מסתיימת, ורק אז מתבצע. השריון קרה לפני הביטול, ושם ייגמר תוקפו.
- **ביטול שנשמר לפני הנעילה גורם ל־`WriteConflict`.** `withTransaction` מריץ את הטרנזקציה מחדש, ובניסיון השני הנעילה מחזירה `null`, והשריון נדחה.
- **בדיקת עומס:** 80 סבבים, בכל אחד שני שריונים וביטול או השהיה במקביל. 89 שריונים הצליחו, 71 נדחו, ואף שריון לא הצליח אחרי ביטול.

**השינוי המוצע ב־`createHold`** (בתיאום). להשתמש ב־`session.withTransaction` הקיים, ולהוסיף בתחילתו:
```js
import { lockEventForSales } from '../utils/eventLifecycle.js'
// ...
await session.withTransaction(async () => {
  const event = await lockEventForSales(eventId, session)
  if (!event) {
    const error = new Error('Event is not open for sales')
    error.status = 409
    throw error
  }
  // ... הקוד הקיים: Seat.find, SeatReservation ...
})
```
- גם נתיב הרכישה העתידי צריך לקרוא ל־`lockEventForSales` בתוך הטרנזקציה שלו.
- **מחיר הפתרון:** שריונים מקבילים **לאותו אירוע** מתנגשים זה בזה על המונה. `withTransaction` מריץ אותם מחדש אוטומטית, והם יוצאים בתור. זה סביר בהיקף של הפרויקט.
- ה־middleware נשאר כבדיקה מהירה ראשונה, עם הודעה ברורה ללקוח.

## 2. נתיבי הזמינות חושפים אירועים שלא פורסמו (פתוח)

- **נתיבים:**
  - `GET /api/events/:id/availability` (`getEventAvailability` ב־`eventController.js`).
  - `GET /api/seats/:id/availability` (`seatController.js`).
- **הבעיה:** מפת המושבים ומצבי הנעילה, כולל `heldByCustomerId`, מוחזרים לכל אירוע, כולל טיוטות ואירועים שממתינים לאישור. **לא ניתן לשריין** בהם (סעיף 1), אבל המידע חשוף לצפייה.
- **הצעה:** להחזיר 404 לאירוע שאינו מפורסם, ולהחזיר רק "האם הנעילה שלי" במקום מזהי לקוחות.

## 3. תהליך הרכישה (הזמנה, תשלום וכרטיס): דרישה לפני ההגשה

- כרגע אין נתיב שיוצר הזמנה או תשלום. **כשהוא ייכתב**, הוא חייב לקרוא ל־`lockEventForSales` בתוך הטרנזקציה, לפני יצירת ההזמנה, כי המנהל יכול לבטל את האירוע בין השריון לתשלום. בדיקה של `isEventOpenForSales` בלבד, כקריאה, לא מספיקה (סעיף 1). אם זה נוח, אפשר לחבר את `requireEventOpenForSales` גם לנתיב הזה, כל עוד `eventId` נשלח בגוף הבקשה.
- **אין החזרים כספיים אוטומטיים.** ביטול אירוע לא נוגע בהזמנות, בכרטיסים או בתשלומים.

## 4. ביטול ומחיקה: מה קורה לנתוני הרכישה

| פעולה | אירוע | מושבים (`Seat`) | נעילות (`SeatReservation`) | הזמנות, כרטיסים ותשלומים |
|---|---|---|---|---|
| מפיק מוחק טיוטה | נמחק | נמחקים | לא נוגעים | אם קיימים: **המחיקה נחסמת** (409) |
| מנהל מאשר בקשה על אירוע שממתין לאישור | נמחק | נמחקים | לא נוגעים | אם קיימים: **ביטול במקום מחיקה** |
| מנהל מאשר בקשה על אירוע מפורסם | `cancelled` | נשארים | לא נוגעים | נשארים |
| מנהל מבטל ישירות | `cancelled` | נשארים | לא נוגעים | נשארים |

הבדיקה אם קיימות הזמנות או כרטיסים היא **קריאה בלבד** (`Order.exists`, `Ticket.exists`). היא רצה בתוך טרנזקציית המחיקה.

**השלכות של נעילות שנשארות אחרי מחיקה פיזית:**
- למודל `SeatReservation` יש אינדקס TTL על `expiresAt`. נעילה פגה אחרי 10 דקות לכל היותר, ומונגו מנקה אותה בבדיקה הבאה שלו (בערך כל דקה).
- עד שהיא נמחקת, הנעילה מצביעה על אירוע ומושבים שכבר לא קיימים:
  - `POST /api/holds` מחזיר 404 (סעיף 1).
  - `getEventAvailability` מחזיר 404, כי האירוע לא נמצא.
  - `DELETE /api/holds` ממשיך לעבוד.
  - לא תיתכן התנגשות באינדקס הייחודי `(eventId, seatId)`, כי לאירוע חדש יש מזהים חדשים.
- בפועל, לטיוטות ולאירועים שממתינים לאישור לא אמורות להיות נעילות בכלל, כי השריון בהם נחסם.
- **החלטה לתיאום:** אם מעדיפים ניקוי מיידי, אפשר להוסיף `SeatReservation.deleteMany({ eventId })` לטרנזקציית המחיקה. לא הוספתי את זה בלי הסכמה, כי זה האוסף של תהליך הרכישה.

## 5. פערים פתוחים: לסגור בשלב האינטגרציה

| # | פער | מצב היום | מה נדרש | באחריות |
|---|---|---|---|---|
| א | **שריון שמקביל לביטול:** הבדיקה ב־middleware רצה לפני הטרנזקציה של `createHold` | ביטול, או בקשת ביטול, באותו רגע ממש עלול לאפשר נעילה אחת, שפגה תוך 10 דקות | לקרוא ל־`lockEventForSales` בתחילת הטרנזקציה של `createHold`. **קריאה בלבד לא מספיקה** (סעיף 1). הפונקציה כבר מוכנה ונבדקה | תהליך הרכישה, בתיאום |
| ב | **חשיפת מפת הזמינות:** `GET /api/events/:id/availability` ו־`GET /api/seats/:id/availability` | מחזירים מפה, נעילות ו־`heldByCustomerId` לכל אירוע, כולל טיוטות | להחזיר 404 לאירוע שלא פורסם, ולהחליף את `heldByCustomerId` בשדה "הנעילה שלי" | תהליך הרכישה, בתיאום |
| ג | **חסימת רכישה:** עדיין אין נתיב להזמנה או לתשלום | אין מה לחסום כרגע | הנתיב החדש חייב לקרוא ל־`lockEventForSales` בתוך הטרנזקציה, לפני יצירת ההזמנה | תהליך הרכישה |
| ד | **דף המושבים בכניסה ישירה** | השרת חוסם, אבל הדף לא מסביר למשתמש למה | להציג את `salesStatus` או את הודעת השרת | תהליך הרכישה |

## 6. ולידציה ברמת מסד הנתונים (MongoDB validator)

**עדכון (שלב 8ב):** ההגדרה המלאה נמצאת עכשיו ב־[`events-validator.json`](events-validator.json), והוראות ההחלה הידנית ב־[`events-validator.md`](events-validator.md). הקובץ נבדק מול MongoDB מקומי וזמני.

לפני שלב 8ב, בקוד הפרויקט **לא הייתה** הגדרה של ולידציה ברמת MongoDB: אין `$jsonSchema`, אין `collMod` ואין `createCollection` עם `validator`. כל הוולידציה נעשית ב־Mongoose, בקבצים `server/models/*.js`. הוולידציה שקיימת על הקולקשיין `events` הוגדרה ידנית, מחוץ לקוד, ב־Atlas או ב־Compass.

אם משאירים אותה, היא צריכה לאפשר את כל מה שהמודל כותב. אחרת כתיבות ייכשלו עם השגיאה `121 DocumentValidationFailure`:
- `publicationStatus`: `draft`, `pending`, `published`.
- `status`: `upcoming`, `ongoing`, `completed`, `cancelled`.
- שדות חדשים, אם הוולידציה מגבילה שדות נוספים (`additionalProperties: false`):
  - `rejectionReason` (string), `submittedAt` (date).
  - `deletionRequest`: אובייקט עם `status` (`pending` / `approved` / `rejected`), `reason` (string), `requestedAt` (date), `adminResponse` (string) ו־`respondedAt` (date).
  - `cancellationReason` (string), `cancelledAt` (date).
  - `salesLockVersion` (number): מונה הנעילה מסעיף 1.

**המלצה:** לשמור בקוד את ההגדרה המדויקת של הוולידציה (למשל ב־`docs/` או בסקריפט ייעודי), כדי שתתעדכן יחד עם המודל.

## שינויים בענף הזה שעשויים להשפיע על הצוות

- `PATCH /api/events/:id/publish` **הוסר**. מפיק שולח לאישור דרך `PATCH /api/events/:id/submit`, והמנהל מאשר דרך `PATCH /api/admin/events/:id/approve`.
- `GET /api/events/:id` מחזיר 404 לטיוטות ולאירועים שממתינים לאישור.
- `POST /api/events` ו־`PUT /api/events/:id` פתוחים למפיק בלבד. `PUT` מותר רק על טיוטה של המפיק עצמו.
- נתיבים חדשים:
  - `DELETE /api/events/:id`: מחיקת טיוטה של המפיק.
  - `POST /api/events/:id/deletion-request`: בקשת מחיקה או ביטול של המפיק.
  - `PATCH /api/admin/events/:id/deletion/approve`, `.../deletion/reject` ו־`.../cancel`.
- `POST /api/holds` נחסם לאירועים שאינם פתוחים למכירה, כולל השהיה כשיש בקשת ביטול (סעיף 1).
- `GET /api/events` ו־`GET /api/events/:id` מחזירים את `salesStatus`, בלי השדות הפנימיים. הקטלוג מציג אירועים מהתאריך של היום בישראל והלאה.
- למודל `Event` נוספו `rejectionReason`, `submittedAt`, `deletionRequest`, `cancellationReason` ו־`cancelledAt`, ול־`publicationStatus` נוסף הערך `pending`. אלה תוספות בלבד.
