// Step 1: load and clean a filings file. No page design here, only data.
// Use: const result = Filings.load(text)  ->  { ok:false, error } or { ok:true, ... }
(function (root) {
  "use strict";

  const MAX_CHARS = 2000000;   // about 2 MB
  const MAX_FILINGS = 5000;
  const TO_LAKHS = { rupees: 1 / 100000, lakhs: 1, crores: 100 };

  const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const isNumber = v => typeof v === "number" && Number.isFinite(v);
  const round = n => Math.round(n * 100) / 100;

  // Accepts 2019-10-29 or 29/10/2019. Returns "2019-10-29", or null if not a real date.
  function parseDate(value) {
    if (typeof value !== "string") return null;
    const text = value.trim();
    let m, y, mo, d;
    if ((m = text.match(/^(\d{4})-(\d{2})-(\d{2})$/))) [, y, mo, d] = m;
    else if ((m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [, d, mo, y] = m;
    else return null;
    const date = new Date(Date.UTC(+y, mo - 1, +d));
    // Rejects dates like 31/02/2020, which JavaScript would silently roll over.
    if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== +d) return null;
    return date.toISOString().slice(0, 10);
  }

  // "2016-17" -> 2016 (the year it starts). null if badly written.
  function fyStart(label) {
    const m = typeof label === "string" && label.match(/^(\d{4})-(\d{2})$/);
    return m && (+m[1] + 1) % 100 === +m[2] ? +m[1] : null;
  }
  const fyLabel = start => `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
  // Indian financial year runs April to March.
  const fyOfDate = iso => (+iso.slice(5, 7) >= 4 ? +iso.slice(0, 4) : +iso.slice(0, 4) - 1);
  const idNumber = id => +String(id).replace(/\D/g, "");

  function load(text, options = {}) {
    const fail = error => ({ ok: false, error });

    if (typeof text !== "string" || !text.trim()) return fail("The file is empty.");
    if (text.length > MAX_CHARS) return fail("The file is too large (limit is about 2 MB).");

    let data;
    try { data = JSON.parse(text.replace(/^\uFEFF/, "")); }
    catch (e) { return fail("This is not a valid JSON file."); }

    if (!isObject(data) || !Array.isArray(data.filings)) return fail('The file needs a "filings" list.');
    if (data.filings.length === 0) return fail("The filings list is empty.");
    if (data.filings.length > MAX_FILINGS) return fail(`Too many filings (limit is ${MAX_FILINGS}).`);

    const notes = [];  // data problems, and what we did about each
    const note = (type, message, ids = []) => notes.push({ type, message, ids });

    // 1. Keep readable entries and tidy their dates.
    const cleaned = [];
    data.filings.forEach((raw, index) => {
      if (!isObject(raw) || typeof raw.form !== "string" || !raw.form.trim()) {
        note("unreadable", `Entry ${index + 1} has no form type, so it was skipped.`);
        return;
      }
      const id = typeof raw.id === "string" && raw.id ? raw.id : `entry-${index + 1}`;
      const date = parseDate(raw.filed);
      if (!date) note("bad-date", `${id} has a missing or unreadable filing date.`, [id]);
      else if (String(raw.filed).includes("/")) note("date-format", `${id} wrote its date as ${raw.filed}. We read it as day/month/year.`, [id]);
      cleaned.push({ ...raw, id, form: raw.form.trim(), date });
    });

    // 2. Remove exact copies. The date is compared after tidying.
    const seen = new Map();
    const filings = [];
    cleaned.forEach(f => {
      const { filed, ...rest } = f;
      const key = JSON.stringify(Object.keys(rest).sort().map(k => [k, rest[k]]));
      if (seen.has(key)) { note("duplicate", `${f.id} appears twice. We counted it once.`, [f.id]); return; }
      if (filings.some(other => other.id === f.id)) note("same-id", `Two different filings share the ID ${f.id}. Both were kept.`, [f.id]);
      seen.set(key, f);
      filings.push(f);
    });

    // 3. Accounts: convert to lakhs and group by year.
    const byYear = new Map();
    filings.filter(f => f.form === "Accounts").forEach(f => {
      const start = fyStart(f.financial_year);
      if (start === null) { note("bad-year", `${f.id} has no valid financial year, so its figures were left out.`, [f.id]); return; }
      const unit = typeof f.unit === "string" ? f.unit.toLowerCase() : "";
      const factor = Object.prototype.hasOwnProperty.call(TO_LAKHS, unit) ? TO_LAKHS[unit] : null;
      if (factor === null) note("bad-unit", `${f.id} has a missing or unknown money unit, so its figures were left out.`, [f.id]);
      const convert = v => (factor !== null && isNumber(v) && Math.abs(v * factor) < 1e12 ? round(v * factor) : null);
      const record = { id: f.id, filed: f.date, unit, revenue: convert(f.revenue), profit: convert(f.profit) };
      if (factor !== null && (record.revenue === null || record.profit === null))
        note("missing-figure", `${f.id} is missing revenue or profit.`, [f.id]);
      if (!byYear.has(start)) byYear.set(start, []);
      byYear.get(start).push(record);
    });

    // 4. Two filings for one year: the latest filed one wins, older ones are remembered.
    const accounts = new Map();
    byYear.forEach((list, start) => {
      list.sort((a, b) => (a.filed || "").localeCompare(b.filed || "") || idNumber(a.id) - idNumber(b.id));
      const latest = list[list.length - 1];
      const earlier = list.slice(0, -1);
      accounts.set(start, { ...latest, earlier, flags: earlier.length ? ["revised"] : [] });
      if (earlier.length) note("revised", `${fyLabel(start)} was filed more than once. We use the latest figures and keep the earlier ones visible.`, list.map(r => r.id));
    });

    // 5. Likely unit typo: "lakhs" figure far below BOTH neighbours, which fits if read as crores.
    const order = [...accounts.keys()].sort((a, b) => a - b);
    const filedRevenue = order.map(y => accounts.get(y).revenue);
    order.forEach((start, i) => {
      const a = accounts.get(start);
      const before = filedRevenue[i - 1], after = filedRevenue[i + 1], now = filedRevenue[i];
      if (a.unit !== "lakhs" || !(before > 0 && after > 0 && now > 0)) return;
      const low = Math.min(before, after), high = Math.max(before, after);
      if (now * 20 < low && now * 100 >= low / 2 && now * 100 <= high * 2) {
        a.asFiled = { revenue: a.revenue, profit: a.profit };
        a.revenue = round(a.revenue * 100);
        if (a.profit !== null) a.profit = round(a.profit * 100);
        a.flags.push("unit-corrected");
        note("unit-typo", `Likely unit typo in ${fyLabel(start)}: filed as lakhs, interpreted as crores.`, [a.id]);
      }
    });

    // 6. Everything else becomes a timeline event.
    const events = filings
      .filter(f => f.form !== "Accounts" && f.form !== "Annual return")
      .map(f => ({
        id: f.id, form: f.form, date: f.date, sortDate: f.date, dateUncertain: false,
        year: f.date ? fyOfDate(f.date) : null,
        name: f.name, lender: f.lender, amount: f.amount_inr, raised: f.raised_inr,
        shares: f.shares, capital: f.capital_inr,
        directors: Array.isArray(f.directors) ? f.directors : undefined
      }));

    // 7. A loan repaid before it was registered: flag it, keep the date, show it after the loan.
    const sameLoan = (a, b) => a.lender === b.lender && a.amount === b.amount;
    events.filter(e => e.form === "Loan repaid" && e.date).forEach(repaid => {
      const loans = events.filter(e => e.form === "Loan registered" && e.date && sameLoan(e, repaid));
      if (!loans.length || loans.some(l => l.date <= repaid.date)) return;
      const loan = loans.sort((a, b) => a.date.localeCompare(b.date))[0];
      repaid.dateUncertain = true;
      repaid.sortDate = loan.date;
      repaid.year = loan.year;
      repaid.placeAfter = loan.id;
      const dated = filings.filter(f => f.date && f.id !== repaid.id).sort((a, b) => idNumber(a.id) - idNumber(b.id));
      const prev = dated.filter(f => idNumber(f.id) < idNumber(repaid.id)).pop();
      const next = dated.find(f => idNumber(f.id) > idNumber(repaid.id));
      repaid.hint = prev && next ? `Its ID sits between filings dated ${prev.date} and ${next.date}.` : "";
      note("date-order", `${repaid.id} says the loan was repaid on ${repaid.date}, before it was registered on ${loan.date}. Likely a data-entry error. ${repaid.hint}`.trim(), [repaid.id, loan.id]);
    });
    events.sort((a, b) =>
      (a.sortDate || "9999").localeCompare(b.sortDate || "9999") ||
      (a.placeAfter ? 1 : 0) - (b.placeAfter ? 1 : 0) ||
      idNumber(a.id) - idNumber(b.id));

    // 8. Build one row per financial year, including years with nothing filed.
    const known = [...order];
    filings.forEach(f => { const y = fyStart(f.financial_year); if (y !== null) known.push(y); });
    events.forEach(e => { if (e.year !== null) known.push(e.year); });
    if (!known.length) return fail("No usable filings were found (no readable years or dates).");

    const first = Math.min(...known), last = Math.max(...known);
    if (first < 1900 || last > 2200) return fail("The years in this file are not realistic.");

    const incorporated = events.find(e => e.form === "Incorporation" && e.date);
    const returns = new Map(filings
      .filter(f => f.form === "Annual return" && fyStart(f.financial_year) !== null)
      .map(f => [fyStart(f.financial_year), { id: f.id, shareholders: f.shareholders }]));
    const latestAccounts = order.length ? order[order.length - 1] : null;

    const years = [];
    for (let y = first; y <= last; y++) {
      years.push({
        label: fyLabel(y),
        accounts: accounts.get(y) || null,
        annualReturn: returns.get(y) || null,
        events: events.filter(e => e.year === y),
        partYear: !!incorporated && incorporated.year === y && incorporated.date.slice(5) !== "04-01"
      });
    }

    const part = years.find(y => y.partYear);
    if (part) note("part-year", `${part.label} is a part year: the company started on ${incorporated.date}.`, [incorporated.id]);

    if (latestAccounts === null) {
      note("no-accounts", "No usable accounts were found, so there are no revenue or profit figures.");
    } else {
      const gaps = [], noReturn = [];
      for (let y = order[0]; y <= latestAccounts; y++) {
        if (!accounts.has(y)) gaps.push(fyLabel(y));
        if (!returns.has(y)) noReturn.push(fyLabel(y));
      }
      if (gaps.length) note("missing-accounts", `No accounts found for ${gaps.join(", ")}.`);
      if (noReturn.length) note("missing-returns", `No annual return found for ${noReturn.join(", ")}.`);

      let coverage = `The figures only go up to FY ${fyLabel(latestAccounts)}.`;
      const today = options.today || new Date().toISOString().slice(0, 10);
      // Accounts for the year ending March are normally due by about the end of October.
      if (today > `${latestAccounts + 2}-10-31`) coverage += ` Accounts for ${fyLabel(latestAccounts + 1)} would normally have been filed by now.`;
      note("coverage", coverage);
    }

    const company = typeof data.company === "string" && data.company.trim() ? data.company.trim() : "Unnamed company";
    return { ok: true, company, disclaimer: typeof data.note === "string" ? data.note : "", years, notes };
  }

  root.Filings = { load, parseDate };
  if (typeof module !== "undefined") module.exports = root.Filings;
})(typeof window !== "undefined" ? window : globalThis);
