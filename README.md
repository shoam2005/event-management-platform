# event-management-platform

## הערה: פרויקט לימודי

המערכת מיועדת להדגמה לימודית ואינה מערכת תשלומים אמיתית:

- התשלום עובר בעמוד ה-sandbox של Grow. **אימות התשלום וההחזר הכספי מדומים** (`server/services/growService.js`), ולא מועבר כסף אמיתי.
- סטטוס `refunded` של תשלום מציין החזר מדומה בלבד.
- בסביבת ייצור (`NODE_ENV=production`) האימות המדומה חסום, ולכן אי אפשר להשלים בה רכישה.

פרטים על תהליך הרכישה וההגנות: [`docs/INTEGRATION_NOTES.md`](docs/INTEGRATION_NOTES.md).
