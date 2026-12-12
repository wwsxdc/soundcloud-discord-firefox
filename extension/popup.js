"use strict";

const label = key => browser.i18n.getMessage(key);
document.documentElement.lang = label("locale");
document.title = label("addonName");
for (const el of document.querySelectorAll("[data-message]")) {
  el.textContent = label(el.dataset.message);
}
const statusLine = document.querySelector("#status");
const toggle = document.querySelector("#toggle");
let serial = 0;
let mutating = false;

async function update(command = "status") {
  // A background status poll must never swallow the user's Stop click.
  if (mutating) return;
  const current = ++serial;
  if (command !== "status") {
    mutating = true;
    toggle.disabled = true;
  }
  try {
    const {status, sharing, available} = await browser.runtime.sendMessage(command);
    if (current !== serial) return;
    statusLine.textContent = label(!sharing && !available ? "unavailable" : status);
    toggle.dataset.sharing = String(sharing);
    toggle.disabled = !sharing && !available;
    toggle.textContent = label(sharing ? "stop" : "start");
  } catch {
    if (current !== serial) return;
    statusLine.textContent = label("unreachable");
    toggle.disabled = true;
  } finally {
    if (current === serial) mutating = false;
  }
}

toggle.addEventListener("click", () => update(toggle.dataset.sharing === "true" ? "stop" : "start"));
update();
setInterval(() => update(), 1000);
