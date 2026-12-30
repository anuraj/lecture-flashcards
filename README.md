# Lecture Flashcards

Turn lecture PDFs into flashcards in your browser. It is a static site: no server, account, API key or build step.

## Features

- A landing page (`index.html`) that leads to the app (`app.html`), styled with [Bootstrap](https://getbootstrap.com/) 5.3.9 and [Bootstrap Icons](https://icons.getbootstrap.com/) 1.13.2 (both kept in `vendor/`, MIT licence)
- Choose or drop a PDF, or paste text
- Edit, add and delete cards
- Review with flip, "study again", shuffle and keyboard shortcuts
- Export CSV (front, back; no header row) for Anki or a spreadsheet
- Save a deck to a JSON file and open it again
- Light and dark themes (follows your system unless you choose one) and a layout that fits phones

## Privacy

The PDF is read on your device and is never uploaded. [PDF.js](https://mozilla.github.io/pdf.js/) (version 6.5.438) and its font data are downloaded from the jsDelivr CDN, so jsDelivr sees a normal web request but no lecture content. You need a connection to load it.

The deck is stored in the browser's `localStorage`. All sites on the same domain share an origin, so other pages on `anuraj.dev` could read it. Use **Delete all** on a shared computer.

## How cards are made

Fixed rules, not AI:

| In the lecture | Card |
|---|---|
| `Term: definition` or `Term - definition` | Define: Term |
| "X is defined as / refers to / means / denotes …" | Define: X |
| "… is called / known as X" | Define: X |
| "X is a / an / the …" | What is X? |
| `Q:` line followed by `A:` line | The question and answer |
| Heading followed by 2 to 8 bullets | What are the key points? |

Headers and footers repeated across pages are ignored. A deck is limited to 300 generated cards.

## Limitations

- **Scanned or image-only PDFs do not work.** There is no OCR. The app says when pages have no readable text.
- Bullets drawn as graphics rather than text are not detected.
- Columns, tables, equations and unusual layouts may be read incorrectly.
- The rules are designed for English and will miss some ideas or make odd cards. Check them before studying.
- Password-protected PDFs are not supported. Limits are 50 MB and 500 pages.

## Publish on GitHub Pages

1. Get these files onto the `main` branch.
2. In the repository, open **Settings > Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Select `main` and `/ (root)`, then **Save**.
5. After a minute or two the site is live. This repository's site is at <https://anuraj.dev/lecture-flashcards/>.

## Develop

Serve the folder over HTTP (opening `index.html` directly does not work):

```sh
python -m http.server 8000
```

Run the tests with Node.js 22 or later:

```sh
npm test
```
