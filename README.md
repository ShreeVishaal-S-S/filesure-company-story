# A company's story

A single page that turns a company's filings (JSON) into a story a business owner can follow in about a minute. Built for the FileSure take-home project. The company and every figure are made up.

**Live page:** https://shreevishaal-s-s.github.io/filesure-company-story/

## What the page does

* Summarises the story in a few plain sentences and headline figures
* Charts revenue, and profit and loss, by financial year (April to March)
* Shows each year's filings and events
* Lists the problems found in the data and how each was handled
* Lets you try another JSON file, which is read in the browser and not uploaded
* Works on phone and laptop

## Run it locally

From the project folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` by double-clicking will not work, because the browser blocks it from reading `filings.json`.

No installation or build step is needed. It is plain HTML, CSS and JavaScript.

## Files

|File|Purpose|
|-|-|
|`index.html`|Page structure|
|`style.css`|Layout and styling|
|`data.js`|Loads, checks and cleans the filings|
|`charts.js`|Draws the SVG charts|
|`app.js`|Builds the page and handles file uploads|
|`filings.json`|The sample data|
|`test.html`|Shows the cleaned data, for checking `data.js`|

## Decisions

### S1239: likely unit typo (2023-24)

I chose to read it as crores, not lakhs (₹891 lakh revenue, ₹77 lakh profit), rather than showing ₹8.91 lakh, because the profit margin then matches the neighbouring years (about 8.6%, against 8.5% and 9.1%), and showing 8.91 lakh would break the chart. I kept the original as-filed numbers visible with a clear note, so nothing is changed silently.

### S1190: loan repayment date

It says repaid on 30 June 2019, which is before the loan was even registered (20 January 2020), and its ID fits late 2022 or 2023. I kept the original filed date, flagged it as uncertain, and placed it after the loan registration so the story still makes sense.

### 2020-21: missing accounts

Instead of estimating, or connecting the chart with a dashed line, I left an empty dashed bar slot and wrote "Accounts not found". A reader immediately sees that the filing is missing, without guessed figures.

### 2021-22: revised figures

Both S1166 and S1171 are valid filings, so I used the latest revised figures (₹412.9 lakh revenue, ₹29.8 lakh profit) for the charts, year card and growth figures, and kept the earlier S1166 numbers visible in a badge and a data note.

## Known limits

* The unit check only catches crore figures wrongly labelled as lakhs, and only when there are filed years both before and after. A typo in the first or latest year would be missed.
* Dates written with slashes are always read as day/month/year.
* When a year has several accounts filings, the one filed last is used.
* A repayment is matched to a loan only if the lender and amount are the same. Part repayments are not handled.
* Events without a readable date are left off the timeline.
* The "would normally have been filed by now" message uses the viewer's device date and a usual end-of-October deadline. It does not know about extensions.
* One company per file, up to about 2 MB or 5,000 filings.

## How it was built

I built this step by step with AI help. The chats are in the `ai-chats` folder.

