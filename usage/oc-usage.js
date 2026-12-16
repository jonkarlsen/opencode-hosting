(() => {
  if (window.__ocUsagePill) return;
  window.__ocUsagePill = true;

  const API = "/api/experimental/usage/limits";
  const REFRESH_MS = 60000;
  const ROWS = [
    ["rolling", "Rolling"],
    ["weekly", "Weekly"],
    ["monthly", "Monthly"],
  ];

  let data = null;
  let error = false;
  let open = false;

  const style = document.createElement("style");
  style.textContent = `
    #oc-usage-pill-root {
      position: fixed;
      right: 12px;
      bottom: 12px;
      z-index: 2147483646;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 12px;
      line-height: 1.35;
      color: var(--v2-text-text-base, #111827);
    }
    #oc-usage-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 9px;
      border-radius: 999px;
      border: 1px solid var(--v2-border-border-base, rgba(128, 128, 128, 0.35));
      background: var(--v2-background-bg-base, rgba(255, 255, 255, 0.92));
      color: inherit;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14);
      backdrop-filter: blur(8px);
      cursor: pointer;
      font: inherit;
      white-space: nowrap;
      opacity: 0.88;
    }
    #oc-usage-pill:hover, #oc-usage-pill:focus-visible { opacity: 1; outline: none; }
    #oc-usage-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: #16a34a;
      flex: none;
    }
    #oc-usage-popover {
      position: absolute;
      right: 0;
      bottom: calc(100% + 8px);
      width: 252px;
      max-width: calc(100vw - 24px);
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid var(--v2-border-border-base, rgba(128, 128, 128, 0.35));
      background: var(--v2-background-bg-base, #ffffff);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
      box-sizing: border-box;
    }
    #oc-usage-popover[hidden] { display: none; }
    .oc-usage-title { font-weight: 600; margin-bottom: 8px; display: flex; justify-content: space-between; gap: 8px; }
    .oc-usage-row { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; padding: 5px 0; border-top: 1px solid var(--v2-border-border-faint, rgba(128, 128, 128, 0.18)); }
    .oc-usage-row:first-of-type { border-top: 0; padding-top: 0; }
    .oc-usage-name { font-weight: 500; }
    .oc-usage-pct { font-variant-numeric: tabular-nums; text-align: right; }
    .oc-usage-sub { grid-column: 1 / -1; opacity: 0.58; font-size: 11px; }
    .oc-usage-note { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--v2-border-border-faint, rgba(128, 128, 128, 0.18)); opacity: 0.58; font-size: 11px; }
    .oc-usage-link { display: inline-block; margin-top: 8px; color: inherit; text-decoration: underline; font-size: 11px; }
    .oc-usage-link[hidden] { display: none; }
    @media (max-width: 700px) {
      #oc-usage-pill-root { right: 8px; bottom: 84px; }
    }
  `;
  document.head.appendChild(style);

  const root = document.createElement("div");
  root.id = "oc-usage-pill-root";
  root.innerHTML = `
    <div id="oc-usage-popover" hidden>
      <div class="oc-usage-title"><span>OpenCode Go</span><span id="oc-usage-updated"></span></div>
      <div id="oc-usage-rows"></div>
      <div id="oc-usage-note" class="oc-usage-note"></div>
      <a id="oc-usage-console" class="oc-usage-link" target="_blank" rel="noopener noreferrer" hidden>Open usage console</a>
    </div>
    <button id="oc-usage-pill" type="button" aria-expanded="false" title="OpenCode Go usage">
      <span id="oc-usage-dot"></span>
      <span id="oc-usage-label">Go …</span>
    </button>
  `;
  document.body.appendChild(root);

  const pill = root.querySelector("#oc-usage-pill");
  const label = root.querySelector("#oc-usage-label");
  const dot = root.querySelector("#oc-usage-dot");
  const popover = root.querySelector("#oc-usage-popover");
  const rowsEl = root.querySelector("#oc-usage-rows");
  const noteEl = root.querySelector("#oc-usage-note");
  const updatedEl = root.querySelector("#oc-usage-updated");
  const consoleLink = root.querySelector("#oc-usage-console");

  function toneFor(percent, limited) {
    if (limited || percent >= 95) return "#dc2626";
    if (percent >= 80) return "#d97706";
    return "#16a34a";
  }

  function formatPercent(n) {
    const value = Number(n);
    if (!Number.isFinite(value)) return "—";
    return `${Math.max(0, Math.min(100, Math.round(value)))}%`;
  }

  function formatReset(ms) {
    const time = Number(ms);
    if (!Number.isFinite(time)) return "";
    const diff = Math.max(0, time - Date.now());
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "resets now";
    if (mins < 60) return `resets in ${mins}m`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 48) return remMins ? `resets in ${hours}h ${remMins}m` : `resets in ${hours}h`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours ? `resets in ${days}d ${remHours}h` : `resets in ${days}d`;
  }

  function render() {
    const go = data && data.go ? data.go : null;
    if (!go) {
      label.textContent = error ? "Go —" : "Go …";
      dot.style.background = error ? "#9ca3af" : "#16a34a";
      rowsEl.innerHTML = "";
      noteEl.textContent = error ? "Could not load usage limits." : "Loading usage limits…";
      updatedEl.textContent = "";
      consoleLink.hidden = true;
      return;
    }

    let worst = 0;
    let limited = false;
    const parts = [];
    for (const [key, name] of ROWS) {
      const entry = go[key];
      if (!entry) continue;
      const pct = Number(entry.percent) || 0;
      worst = Math.max(worst, pct);
      if (entry.limited) limited = true;
      parts.push(`${name} ${formatPercent(pct)}`);
    }
    const left = Math.max(0, 100 - Math.round(worst));
    label.textContent = parts.length ? `Go · ${parts.join(" · ")}` : "Go …";
    dot.style.background = toneFor(worst, limited);
    pill.title = limited
      ? `${parts.join(" · ")} — limit reached; open for details`
      : `${parts.join(" · ")} used · ${left}% left — open for details`;

    rowsEl.innerHTML = "";
    for (const [key, name] of ROWS) {
      const entry = go[key];
      if (!entry) continue;
      const pct = Number(entry.percent) || 0;
      const row = document.createElement("div");
      row.className = "oc-usage-row";
      const nameEl = document.createElement("div");
      nameEl.className = "oc-usage-name";
      nameEl.textContent = name;
      const pctEl = document.createElement("div");
      pctEl.className = "oc-usage-pct";
      pctEl.textContent = `${formatPercent(pct)} used · ${Math.max(0, 100 - Math.round(pct))}% left`;
      const sub = document.createElement("div");
      sub.className = "oc-usage-sub";
      sub.textContent = entry.limited
        ? `Limit reached · ${formatReset(entry.resetsAt)}`
        : formatReset(entry.resetsAt);
      row.append(nameEl, pctEl, sub);
      rowsEl.appendChild(row);
    }

    const updated = new Date();
    updatedEl.textContent = updated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    noteEl.textContent = error
      ? "Could not refresh; showing the last known usage."
      : "Usage refreshes every minute.";
    const workspace = data.workspace || {};
    if (workspace.usageURL) {
      consoleLink.href = workspace.usageURL;
      consoleLink.hidden = false;
    } else {
      consoleLink.hidden = true;
    }
    popover.hidden = !open;
  }

  async function load() {
    try {
      const res = await fetch(API, {
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      data = json.data || json;
      error = false;
    } catch (err) {
      error = true;
    }
    render();
  }

  function setOpen(next) {
    open = next;
    popover.hidden = !open;
    pill.setAttribute("aria-expanded", String(open));
    if (open) load();
  }

  pill.addEventListener("click", (event) => {
    event.stopPropagation();
    setOpen(!open);
  });
  document.addEventListener("click", (event) => {
    if (open && !root.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && open) setOpen(false);
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) load();
  });

  render();
  load();
  setInterval(load, REFRESH_MS);
})();
