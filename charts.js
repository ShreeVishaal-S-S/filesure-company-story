// Step 3: bar charts drawn as SVG. Values arrive in lakhs.
(function (root) {
  "use strict";

  function svg(tag, attrs, text) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Draws one chart for "revenue" or "profit" into a <figure>.
  function draw(figure, years, key, title) {
    const values = years.map(y => (y.accounts ? y.accounts[key] : null));
    const known = values.filter(v => v !== null);
    const heading = document.createElement("h3");
    if (!known.length) {
      heading.textContent = title;
      const empty = document.createElement("p");
      empty.textContent = "No figures to chart.";
      figure.replaceChildren(heading, empty);
      return;
    }

    const top = Math.max(0, ...known), bottom = Math.min(0, ...known);
    const crore = Math.max(top, -bottom) >= 500;
    const unit = crore ? "crore" : "lakh";
    const show = v => (v < 0 ? "−" : "") +
      (Math.abs(v) / (crore ? 100 : 1)).toLocaleString("en-IN", { maximumFractionDigits: crore ? 2 : 1 });
    heading.textContent = `${title} (in ₹ ${unit})`;

    const slot = Math.max(36, 340 / years.length);
    const width = slot * years.length;
    const plotTop = 20, plotHeight = 150;
    const plotBottom = plotTop + plotHeight;
    const height = plotBottom + (bottom < 0 ? 40 : 24);
    const range = top - bottom || 1;
    const y = v => plotTop + (top - v) / range * plotHeight;
    const zero = y(0);

    const chart = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img" });
    // Very long histories scroll sideways instead of shrinking until unreadable.
    if (width > 340) chart.style.minWidth = `${width}px`;
    chart.setAttribute("aria-label", `${title} in ${unit} rupees. ` + years.map((item, i) =>
      `${item.label}: ${values[i] === null ? "not available" : show(values[i])}`).join("; "));

    years.forEach((item, i) => {
      const x = i * slot, middle = x + slot / 2, barWidth = Math.min(slot * 0.68, 48);
      const value = values[i];
      const flags = item.accounts ? item.accounts.flags : [];
      const corrected = flags.includes("unit-corrected");

      if (value === null) {
        chart.append(svg("rect", { x: middle - barWidth / 2, y: plotTop, width: barWidth, height: plotHeight, rx: 3, class: "gap" }));
        const cy = plotTop + plotHeight / 2;
        chart.append(svg("text", { x: middle, y: cy, class: "gap-text", "text-anchor": "middle", transform: `rotate(-90 ${middle} ${cy})` }, "Missing"));
      } else {
        const barTop = Math.min(y(value), zero);
        const barHeight = Math.max(Math.abs(y(value) - zero), value === 0 ? 0 : 2);
        chart.append(svg("rect", { x: middle - barWidth / 2, y: barTop, width: barWidth, height: barHeight,
          class: `bar ${value < 0 ? "loss" : key}${corrected ? " corrected" : ""}` }));
        const labelY = value < 0 ? barTop + barHeight + 12 : barTop - 5;
        chart.append(svg("text", { x: middle, y: labelY, class: "value", "text-anchor": "middle" },
          show(value) + (corrected ? "*" : "")));
      }
      const mark = (corrected ? "*" : "") + (item.partYear ? "†" : "");
      chart.append(svg("text", { x: middle, y: height - 6, class: "year-label", "text-anchor": "middle" },
        item.label.slice(2) + mark));
    });
    chart.append(svg("line", { x1: 0, x2: width, y1: zero, y2: zero, class: "axis" }));

    const scroll = document.createElement("div");
    scroll.className = "scroll";
    scroll.append(chart);

    figure.replaceChildren(heading, scroll);
  }

  // One shared explanation for both charts.
  function notes(box, years) {
    const lines = [];
    const add = (text, className) => {
      const p = document.createElement("p");
      p.className = className;
      p.textContent = text;
      lines.push(p);
    };
    const labels = test => years.filter(test).map(item => item.label).join(", ");

    const corrected = labels(y => y.accounts && y.accounts.flags.includes("unit-corrected"));
    if (corrected) add(`* ${corrected}: likely unit typo. Filed as lakhs, interpreted as crores.`, "badge");
    const missing = labels(y => !y.accounts || y.accounts.revenue === null || y.accounts.profit === null);
    if (missing) add(`Dashed slot: figure not available (${missing}).`, "small");
    const part = labels(y => y.partYear);
    if (part) add(`† ${part}: part year.`, "small");
    add("Each chart has its own unit and scale, shown in its title.", "small");
    box.replaceChildren(...lines);
  }

  root.Charts = { draw, notes };
})(window);
