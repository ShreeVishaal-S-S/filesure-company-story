// Step 2: draw the page from the cleaned data made by data.js.
// All text goes in with textContent, so a file cannot inject HTML.
(function () {
  "use strict";
  const $ = id => document.getElementById(id);

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  // ---------- formatting ----------
  const number = n => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  // Input is in lakhs. 100 lakh = 1 crore.
  const money = lakhs => {
    if (typeof lakhs !== "number" || !Number.isFinite(lakhs)) return "Not given";
    const a = Math.abs(lakhs);
    return (lakhs < 0 ? "−" : "") + (a >= 100 ? `₹${number(a / 100)} crore` : `₹${number(a)} lakh`);
  };
  const rupees = n => (typeof n === "number" && Number.isFinite(n) ? money(n / 100000) : "");
  const date = iso => iso
    ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    : "date unknown";
  const list = items => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

  // Keeps very long text from a file from flooding the page.
  const clip = (value, max = 200) => {
    const text = String(value);
    return text.length > max ? `${text.slice(0, max)}…` : text;
  };

  // ---------- summary ----------
  const month = iso => date(iso).replace(/^\d+ /, "");

  function peopleAndLoans(events) {
    const out = [];
    const of = form => events.filter(e => e.form === form);

    const loans = of("Loan registered"), repaid = of("Loan repaid");
    if (loans.length === 1) {
      const loan = loans[0];
      const amount = rupees(loan.amount);
      const back = repaid.find(r => r.lender === loan.lender && r.amount === loan.amount);
      let text = `A${amount ? ` ${amount}` : ""} loan was registered${loan.date ? ` in ${month(loan.date)}` : ""}`;
      if (!back) text += "; no repayment filing was found.";
      else if (back.dateUncertain) text += `. It is filed as repaid, but that date (${date(back.date)}) is uncertain.`;
      else text += ` and filed as repaid${back.date ? ` in ${month(back.date)}` : ""}.`;
      out.push(text);
    } else if (loans.length) {
      out.push(`${loans.length} loans were registered and ${repaid.length} repayments filed.`);
    }

    const left = of("Director left"), joined = of("Director joined");
    if (left.length === 1 && joined.length === 1 && left[0].date && left[0].date === joined[0].date && left[0].name && joined[0].name) {
      out.push(`In ${month(left[0].date)}, ${clip(left[0].name, 80)} left and ${clip(joined[0].name, 80)} joined as director on the same date.`);
    } else if (left.length || joined.length) {
      out.push(`Director changes: ${joined.length} joined and ${left.length} left.`);
    }
    return out.join(" ");
  }

  function renderSummary(result) {
    const withAccounts = result.years.filter(y => y.accounts);
    const first = withAccounts.find(y => y.accounts.revenue !== null);
    const latest = withAccounts[withAccounts.length - 1];
    const sentences = [];

    const born = result.years.flatMap(y => y.events).find(e => e.form === "Incorporation");
    if (born) sentences.push(`The company started on ${date(born.date)}.`);

    const lastRevenue = [...withAccounts].reverse().find(y => y.accounts.revenue !== null);
    if (first && lastRevenue && first !== lastRevenue) {
      const a = first.accounts.revenue, b = lastRevenue.accounts.revenue;
      const verb = b > a ? "grew" : b < a ? "fell" : "stayed the same";
      const change = a === b ? `at ${money(a)}` : `from ${money(a)} to ${money(b)}`;
      sentences.push(`Yearly revenue ${verb} ${change} between FY ${first.label} and FY ${lastRevenue.label}.`);
    }

    const losses = withAccounts.filter(y => y.accounts.profit < 0).map(y => y.label);
    if (losses.length > 4) sentences.push(`It made a loss in ${losses.length} of the ${withAccounts.length} years with accounts.`);
    else if (losses.length) sentences.push(`It made a loss in ${list(losses)}.`);
    else if (withAccounts.some(y => y.accounts.profit !== null)) sentences.push("None of the filed profit figures shows a loss.");

    if (!sentences.length) sentences.push("There are not enough figures in this file to summarise.");
    const people = peopleAndLoans(result.years.flatMap(y => y.events));
    $("summary").replaceChildren(el("p", sentences.join(" ")), ...(people ? [el("p", people)] : []));

    const stat = (label, value) => {
      const box = el("div");
      box.append(el("dt", label), el("dd", value));
      return box;
    };
    const notesStat = count => {
      const box = stat("Data notes", "");
      const link = el("a", `${count} · see list ↓`);
      link.href = "#notes";
      box.className = "linked";
      box.lastChild.append(link);
      return box;
    };
    const profit = latest ? latest.accounts.profit : null;
    $("stats").replaceChildren(
      stat(latest ? `Revenue, FY ${latest.label}` : "Revenue", money(latest ? latest.accounts.revenue : null)),
      stat(latest ? `${profit < 0 ? "Loss" : "Profit"}, FY ${latest.label}` : "Profit", money(profit === null ? null : Math.abs(profit))),
      notesStat(result.notes.length)
    );
  }

  // ---------- events ----------
  function eventText(e) {
    const amount = rupees(e.amount);
    const person = clip(e.name || "name not given", 80);
    switch (e.form) {
      case "Incorporation": {
        const directors = e.directors && e.directors.length ? ` Directors: ${clip(list(e.directors))}.` : "";
        const capital = rupees(e.capital) ? ` Starting capital: ${rupees(e.capital)}.` : "";
        return `Company started.${directors}${capital}`;
      }
      case "Share allotment": return `New shares issued${rupees(e.raised) ? `, raising ${rupees(e.raised)}` : ""}.`;
      case "Loan registered": return `Loan${amount ? ` of ${amount}` : ""} registered${e.lender ? ` with ${clip(e.lender, 80)}` : ""}.`;
      case "Loan repaid": return `Loan${amount ? ` of ${amount}` : ""} repaid${e.lender ? ` to ${clip(e.lender, 80)}` : ""}.`;
      case "Director joined": return `Director joined: ${person}.`;
      case "Director left": return `Director left: ${person}.`;
      default: return `${clip(e.form, 80)} filed.`;
    }
  }

  function renderEvent(e) {
    const item = el("li");
    item.append(el("div", eventText(e)));
    item.append(el("div", `Filed ${date(e.date)}`, "small"));
    if (e.dateUncertain) {
      const hint = (e.hint || "").replace(/\d{4}-\d{2}-\d{2}/g, date);
      item.append(el("div", `Date uncertain: the filed date is before the loan was registered. ${hint}`, "badge"));
    }
    return item;
  }

  // ---------- one card per year ----------
  function figure(label, value, className) {
    const box = el("div");
    box.append(el("dt", label), el("dd", value, className));
    return box;
  }

  function renderYear(year, previous, notes) {
    const a = year.accounts;
    const card = el("li", undefined, a ? "year" : "year missing");
    const start = +year.label.slice(0, 4);
    card.append(el("h3", `FY ${year.label}`), el("p", `April ${start} to March ${start + 1}`, "small"));
    if (year.partYear) card.append(el("p", "Part year: the company started during this year.", "badge"));

    if (!a) {
      card.append(el("p", "Accounts not found. We do not estimate the missing figures."));
    } else {
      const figures = el("dl", undefined, "figures");
      figures.append(
        figure("Revenue", money(a.revenue)),
        figure(a.profit < 0 ? "Loss" : "Profit", money(a.profit === null ? null : Math.abs(a.profit)), a.profit === null ? "" : a.profit < 0 ? "bad" : "good")
      );
      card.append(figures);

      // Compare only with a full previous year that has figures.
      const before = previous && !previous.partYear && previous.accounts ? previous.accounts.revenue : null;
      if (before > 0 && a.revenue !== null) {
        const pct = Math.round((a.revenue - before) / before * 100);
        const text = pct === 0 ? "Revenue about the same as" : `Revenue ${pct > 0 ? "up" : "down"} ${number(Math.abs(pct))}% on`;
        card.append(el("p", `${text} FY ${previous.label}.`, "small"));
      }

      if (a.flags.includes("unit-corrected")) {
        card.append(el("p", `Likely unit typo: filed as lakhs, interpreted as crores. As filed: revenue ${money(a.asFiled.revenue)}, profit ${money(a.asFiled.profit)}.`, "badge"));
      }
      a.earlier.forEach(old => {
        card.append(el("p", `Revised figures shown. Earlier filing (${date(old.filed)}): revenue ${money(old.revenue)}, profit ${money(old.profit)}.`, "badge"));
      });
      // Other problems with this filing, such as duplicates.
      notes.filter(n => ["duplicate", "same-id", "bad-unit", "missing-figure", "bad-date"].includes(n.type) && n.ids.includes(a.id))
        .forEach(n => card.append(el("p", clip(n.message), "badge")));
    }

    if (year.events.length) {
      const events = el("ul", undefined, "events");
      events.append(...year.events.map(renderEvent));
      card.append(events);
    }

    const ret = year.annualReturn;
    const holders = ret && typeof ret.shareholders === "number" ? `: ${number(ret.shareholders)} shareholders` : "";
    card.append(el("p", ret ? `Annual return filed${holders}.` : "No annual return found.", "small"));
    return card;
  }

  // ---------- data quality notes ----------
  // Title for each kind of problem, and what we did if the message does not say.
  const NOTE_KINDS = {
    "unit-typo": ["Likely unit typo", "Figures multiplied by 100. The filed values are shown on the year card."],
    "date-order": ["Dates out of order", "We kept the filed date and listed the repayment after the loan."],
    "missing-accounts": ["Missing accounts", "Shown as a gap. Nothing is estimated."],
    "revised": ["Revised accounts"],
    "duplicate": ["Duplicate filing"],
    "coverage": ["How recent this is", "Stated at the top of the page."],
    "missing-returns": ["Missing annual returns", "Marked on each year card."],
    "part-year": ["Part year", "No growth percentage is calculated from this year."],
    "date-format": ["Different date format"],
    "same-id": ["Repeated ID"],
    "bad-date": ["Unreadable date", "Dated events without a readable date are left off the timeline."],
    "bad-unit": ["Unknown money unit"],
    "bad-year": ["Unreadable financial year"],
    "missing-figure": ["Missing figure"],
    "unreadable": ["Unreadable entry"],
    "no-accounts": ["No accounts"]
  };
  const MAX_NOTES = 100;

  function renderNotes(notes) {
    const order = Object.keys(NOTE_KINDS);
    const sorted = [...notes].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
    const items = sorted.slice(0, MAX_NOTES).map(n => {
      const [title, action] = NOTE_KINDS[n.type] || ["Note"];
      const item = el("li");
      item.append(el("h3", title), el("p", clip(n.message.replace(/\d{4}-\d{2}-\d{2}/g, date), 400)));
      if (action) item.append(el("p", action));
      if (n.ids.length) item.append(el("p", `Filing ${n.ids.length > 1 ? "IDs" : "ID"}: ${clip([...new Set(n.ids)].join(", "))}`, "small"));
      return item;
    });
    if (notes.length > MAX_NOTES) items.push(el("li", `${number(notes.length - MAX_NOTES)} more notes are not shown.`));
    $("note-list").replaceChildren(...items);
  }

  // ---------- whole page ----------
  function draw(result) {
    const company = clip(result.company, 120);
    $("company").textContent = company;
    document.title = `${company}: company story`;
    const coverage = result.notes.find(n => n.type === "coverage" || n.type === "no-accounts");
    $("coverage").textContent = coverage ? coverage.message : "";
    renderSummary(result);
    Charts.draw($("revenue-chart"), result.years, "revenue", "Revenue");
    Charts.draw($("profit-chart"), result.years, "profit", "Profit and loss");
    Charts.notes($("chart-notes"), result.years);
    $("years").replaceChildren(...result.years.map((y, i) => renderYear(y, result.years[i - 1], result.notes)));
    renderNotes(result.notes);
    $("disclaimer").textContent = clip(result.disclaimer, 400);
    $("status").hidden = true;
    $("page").hidden = false;
  }

  let shown = null;   // the last result that displayed correctly
  let sample = null;  // text of filings.json

  // Returns an error message, or "" on success. A bad file leaves the current page as it is.
  function show(text) {
    const result = Filings.load(text);
    if (!result.ok) return result.error;
    try {
      draw(result);
    } catch (e) {
      if (shown) draw(shown); else $("page").hidden = true;
      return "Something in this file could not be displayed.";
    }
    shown = result;
    return "";
  }

  function showStatus(message) {
    $("status").hidden = false;
    $("status").className = "error";
    $("status").textContent = message;
  }

  function say(message, isError) {
    $("upload-message").textContent = message;
    $("upload-message").className = isError ? "bad" : "good";
  }

  function tryText(text, name) {
    const error = show(text);
    if (error) return say(`${error} The page has not changed.`, true);
    say(`Now showing ${name}.`, false);
    $("company").scrollIntoView();
  }

  $("file").addEventListener("change", event => {
    const file = event.target.files[0];
    event.target.value = "";  // lets the same file be chosen again
    if (!file) return;
    if (file.size > 2000000) return say("The file is too large (limit is about 2 MB). The page has not changed.", true);
    file.text().then(text => tryText(text, clip(file.name, 60)), () => say("The file could not be read.", true));
  });
  $("check").addEventListener("click", () => tryText($("paste").value, "your pasted text"));
  $("sample").addEventListener("click", () => {
    if (sample === null) return say("The sample could not be loaded.", true);
    $("paste").value = "";
    tryText(sample, "the sample");
  });

  fetch("filings.json")
    .then(response => {
      if (!response.ok) throw new Error();
      return response.text();
    })
    .then(text => {
      sample = text;
      if (shown) return;  // the reader already opened their own file
      const error = show(text);
      if (error) showStatus(error);
    })
    .catch(() => { if (!shown) showStatus("Could not load filings.json. Open this page through a web server, and check the file is beside index.html."); });
})();
