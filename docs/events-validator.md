# ולידציה של הקולקשיין `events` ב־MongoDB

הקובץ [`events-validator.json`](events-validator.json) מגדיר ולידציה ברמת מסד הנתונים שתואמת למודל `server/models/Event.js`. **הוא לא מוחל אוטומטית.** אין בקוד שום מקום שמריץ אותו, ומחילים אותו ידנית.

## מה הוולידציה בודקת

| שדה | כלל |
|---|---|
| `title`, `organizerId`, `eventDate`, `startTime`, `endTime`, `status` | שדות חובה |
| `startTime`, `endTime` | פורמט `HH:MM` |
| `status` | `upcoming` / `ongoing` / `completed` / `cancelled` |
| `publicationStatus` | `draft` / `pending` / `published`. **לא חובה**, כי אירוע ישן בלי השדה נחשב מפורסם |
| `rejectionReason`, `cancellationReason` | מחרוזת, עד 500 תווים |
| `deletionRequest` | אובייקט עם `status` (`pending` / `approved` / `rejected`), `reason` ו־`requestedAt` כחובה, ו־`adminResponse` ו־`respondedAt` כרשות |
| `submittedAt`, `cancelledAt`, `createdAt`, `updatedAt` | תאריך |
| `salesLockVersion` | מספר (מונה הנעילה של המכירה) |
| `scheduleLockVersion` | מספר (מונה הנעילה של בדיקת האולם באישור פרסום) |
| `pricingTiers[]` | `areaId` (ObjectId) ו־`price` גדול מ־0 |
| `agenda[]` | `title` חובה, `description` רשות |

## תאימות למסמכים ישנים

- **`validationLevel: "moderate"`:** הוולידציה נבדקת בכל הוספה של מסמך, ובעדכון של מסמך **שכבר עומד בכללים**. מסמך ישן שלא עומד בכללים עדיין אפשר לעדכן, ולא תתקבל עליו שגיאה 121.
- **רשימת שדות החובה מצומצמת:** `description`, `hallId` ו־`pricingTiers` לא מופיעים בה, כי הם נוספו למודל בשלבים מאוחרים יותר. המודל ב־Mongoose עדיין מחייב אותם באירועים חדשים.
- **שדות נוספים מותרים** (אין `additionalProperties: false`). כך, למשל, השדה `time` הישן בסדר היום, או `__v`, לא חוסמים כתיבה.

## בדיקה שבוצעה

הקובץ נבדק מול MongoDB 8 מקומי וזמני, ולא מול Atlas:
- יצירה של כנס והמעברים הבאים עברו את הוולידציה: שליחה לאישור, דחייה, אישור, בקשת ביטול, דחיית בקשה, נעילת מכירה וביטול.
- אירוע ישן בלי `publicationStatus`, עם `agenda.time`, ניתן לעדכון.
- מסמך ישן ששעת ההתחלה שלו בפורמט `9:00` ניתן לעדכון, בזכות `moderate`.
- נדחו עם 121, כמצופה: `publicationStatus: "live"`, `status: "deleted"`, שעה `25:00`, בקשת ביטול בלי סיבה, ומחיר 0.

## איך מחילים

**לפני שמחילים:** לבדוק שאין כרגע מסמכים שייחסמו. בדרך כלל אין צורך בזה, כי `moderate` מגן על המסמכים הקיימים. כדי לראות אילו מסמכים לא עומדים בכללים:

```js
// mongosh, על מסד הנתונים של הפרויקט
const fs = require('fs')
const { validator } = JSON.parse(fs.readFileSync('docs/events-validator.json', 'utf8'))
db.events.find({ $nor: [validator] }).count()
```

### אפשרות 1: mongosh (מומלץ)

```js
// להריץ מתיקיית הפרויקט, אחרי התחברות למסד הנכון
const fs = require('fs')
db.runCommand(JSON.parse(fs.readFileSync('docs/events-validator.json', 'utf8')))
// לבדיקה:
db.getCollectionInfos({ name: 'events' })[0].options
```

### אפשרות 2: MongoDB Compass או Atlas

1. לפתוח את הקולקשיין `events` ולעבור ללשונית **Validation**.
2. להדביק **רק** את התוכן של `validator` מהקובץ (האובייקט שמתחיל ב־`{"$jsonSchema": ...}`).
3. לבחור **Validation Action: Error** ו־**Validation Level: Moderate**, ולשמור.

### ביטול הוולידציה, אם צריך

```js
db.runCommand({ collMod: 'events', validator: {}, validationLevel: 'off' })
```

## כשמשנים את המודל

כל שדה או ערך enum חדש ב־`Event.js` צריך להוסיף גם לקובץ הזה, ולהחיל אותו מחדש. אחרת כתיבות ייכשלו עם השגיאה `121 DocumentValidationFailure`.
