# Listing text

## Name

Cynetrax

## Short description

Turn repeated items on any web page into a clean CSV or Excel file.

This is the description in the extension itself (`wxt.config.ts`), so change both together.

## Full description

Click one item in a list, and Cynetrax finds the rest. It then goes through the pages for you and gives you a clean spreadsheet.

How it works

1. Open the page with the list, such as products, quotes, listings or a table.
2. Click one item. Click its price, date or author to add more columns.
3. Check how the list continues: a Next button, page numbers, Load more or endless scrolling. Cynetrax suggests the best guess.
4. Start the run and watch the rows come in.
5. Export to Excel or CSV, or copy the rows.

What you get

- Real numbers and dates, not just text.
- Duplicates left out.
- The page each row came from.
- Limits you set yourself, and a wait between pages.
- Runs you can pause and carry on later.
- Recipes, to run the same extraction again.

Private

Everything happens in your browser. There is no account, no server and no tracking. Cynetrax only reads the sites you allow, one at a time.

Good to know

- Keep the panel and the tab open during a run. Closing either one pauses it, and your rows are kept.
- Cynetrax does not get past sign-in walls or security checks. When one appears, it pauses so you can complete it yourself.
- Some lists cannot be read, such as text drawn as an image.
- Follow each site's terms, and your local privacy law when you collect names or email addresses.

## Answers for the store forms

| Question | Answer |
| --- | --- |
| Single purpose | Extract repeated items from web pages the user chooses into a spreadsheet file. |
| `activeTab` | To know which page the user opened Cynetrax on. |
| `scripting` | To add the item picker to that page and read the items picked. |
| `storage`, `unlimitedStorage` | To keep rows, recipes and past extractions on the user's device. Long lists can pass the normal limit. |
| Site access (optional, `*://*/*`) | Asked for one site at a time, when the user presses "Allow access to this site". Nothing is granted at install. |
| Remote code | None. All code is in the package. |
| Data collected | None. |

## Still needed before publishing

- A public web address for the privacy policy (`docs/PRIVACY.md`).
- A support email or web address.
- A permanent Firefox ID in `wxt.config.ts`, in place of `cynetrax@cynetrax.local`.
- A check of the name and logo against existing trademarks.
