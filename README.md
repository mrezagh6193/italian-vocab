# Google Sheet Live PWA

This is the free version: no FastAPI server, no SQLite hosting.

## How to connect your Google Sheet

1. Convert your Excel file to a native Google Sheet.
2. In Google Sheets, go to File > Share > Publish to web.
3. Choose the vocabulary sheet/tab.
4. Choose CSV.
5. Enable automatic republishing if Google shows that option.
6. Copy the CSV link.
7. Open `app.js`.
8. Replace:

```js
const SHEET_CSV_URL = "PASTE_YOUR_PUBLISHED_CSV_URL_HERE";
```

with your published CSV link.

## Expected columns

The app expects your Google Sheet to have these headers:

- ID number
- Italian lemma
- English meaning
- Part of speech
- CEFR estimate
- Italian example sentence
- English translation of example sentence
- Source category
- Original notes

You can change the column names in `app.js` inside the `COLS` object.

## Local test

Because browser security can block some local file behavior, use a tiny local server:

```cmd
python -m http.server 8080
```

Then open:

```text
http://127.0.0.1:8080
```

## Deploy free

Use GitHub Pages or Cloudflare Pages.

## Important privacy warning

Publishing a Google Sheet to the web makes the published data publicly readable.
Only put vocabulary-learning data there, not private personal information.
