// Tables drawn by the portal become cards on a phone (mobile.css). Each cell needs its column's name for that.
function label(table: HTMLTableElement) {
  const names = [...table.querySelectorAll("thead tr:last-child th")].map((th) => (th as HTMLElement).innerText.trim() || th.textContent?.trim() || "");
  if (names.length < 2) return;
  table.dataset.cards = "";
  for (const row of table.querySelectorAll("tbody tr")) {
    [...row.children].forEach((cell, i) => {
      const name = names[i] ?? "";
      // Written only when it differs, so the observer is not woken by its own work.
      if (cell.getAttribute("data-label") !== name) cell.setAttribute("data-label", name);
    });
  }
}

let queued = false;
new MutationObserver(() => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    document.querySelectorAll<HTMLTableElement>("#portal table").forEach(label);
  });
}).observe(document.documentElement, { childList: true, subtree: true });
