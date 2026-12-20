# ApexDemo Exchange

פלטפורמת **בורסה דמו (מניות + אופציות)** עם הפרדה מלאה בין **סביבה מקורית (`live`)** לבין **סביבת נסיונות (`sandbox`)**, ובנויה בארכיטקטורת **Broker Adapter** כדי שבוטים ומודלים יוכלו לרוץ היום על אתר יבש — ובהמשך להתחבר לברוקרים אמיתיים (`Alpaca Paper`, `IBKR`, או ברוקר חי) **בלי לשנות שורת קוד אחת באסטרטגיה**.

---

## ארכיטקטורה

```text
Bot Strategy Models (EMA Cross / Mean Reversion / ML / Hedging)
                         │
                         ▼
          StrategyRunner (Risk Limits & Sandbox Default)
                         │
                         ▼
           BrokerAdapter (Unified Interface)
            ├── MockExchangeAdapter   ← היום: בדיקה יבשה (Live / Sandbox מבודדים)
            ├── AlpacaPaperAdapter    ← שלב ביניים: נתוני שוק ו-Paper Trading אמיתי
            └── LiveBrokerAdapter     ← בעתיד: חיבור לפלטפורמה אמיתית
```

## מה יש בריפו

- **`index.html`** — אתר ה-ApexDemo המלא (עברית RTL):
  - בורר סביבה עליון: **מקורי (`live`)** מול **נסיונות (`sandbox`)** עם מפתחות `localStorage` נפרדים ואישור דו-שלבי לפני ביצוע במקורי.
  - גרפי נרות/קו/שטח אינטראקטיביים (`EMA 9`, `EMA 21`, `Bollinger Bands`, נפח, `RSI 14`, זום ו-Pan).
  - שרשרת אופציות חיה עם תמחור **Black-Scholes-Merton**, `IV Skew`, Greeks (`Δ/Γ/Θ/ν`) וגרף **Payoff** לפקיעה.
  - ספר פקודות (**Order Book**), זרם עסקאות (**Tape**), תיק וביצועים (`Equity Curve`, `Win Rate`, `Max Drawdown`).
  - לשונית **`API לבוט`** + כפתור **`בדיקת דיוק מספרים`** (`Equity`, `Put-Call Parity`, `Isolation`).
- **`src/core/`** — מנוע `blackScholes.js` ואינדיקטורים טכניים (`indicators.js`).
- **`src/adapters/`** — חוזה `BrokerAdapter`, מימוש `MockExchangeAdapter` ו-Scaffold מוכן ל-`AlpacaPaperAdapter` (ללא מפתחות בקוד!).
- **`src/bot/`** — `StrategyRunner` + שני מודלי דוגמה (`emaCrossModel`, `meanReversionModel`) + סקריפט הרצה יבשה (`demoCli.js`).
- **`tests/exchange.test.js`** — בדיקות אוטומטיות למתמטיקה, אינדיקטורים, בידוד `live`/`sandbox`, ו-Deep Clone.

## הרצה מהירה

```bash
# הרצת בדיקות (ללא תלויות חיצוניות)
npm test

# הרצת סימולציה יבשה של שני מודלים בסביבת sandbox בלבד
npm run demo-bot

# פתיחת אתר הבורסה הדמו מקומית
npm run serve
# ולאחר מכן פתח http://localhost:8080
```

## אבטחה וכללי עבודה

- לעולם לא שומרים מפתחות API או סודות בריפו (`src/config/trading.config.json` ו-`.env` נמצאים ב-`.gitignore`).
- ברירת המחדל בכל הבוטים היא `env: "sandbox"`.
- מידע ותמחור בעתיד מבוססים על **כלים, גיוון מודלים ובקרת סיכון** — ללא הבטחת תשואה.
