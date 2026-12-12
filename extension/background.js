"use strict";

const HOST = "local.soundcloud_discord";
let session = null;
let status = "off";

function display(next) {
  status = next;
  const badge = {on: "ON", discord: "…", rejected: "!", wait: "…", connecting: "…", host: "!", reload: "!"}[next] || "";
  browser.action.setBadgeText({text: badge}).catch(() => {});
  browser.action.setBadgeBackgroundColor({color: next === "on" ? "#13734a" : "#b73308"}).catch(() => {});
}

function allowed(tab) {
  return tab && !tab.incognito && Number.isInteger(tab.id) &&
    tab.url?.startsWith("https://soundcloud.com/");
}

function stop(reason = "off") {
  const s = session;
  session = null;
  if (s) {
    clearInterval(s.watchdog);
    try { s.page.disconnect(); } catch {}
    try { s.host?.postMessage({clear: true}); } catch {}
    try { s.host?.disconnect(); } catch {}
  }
  display(reason);
}

function text(value) {
  if (typeof value !== "string" || /https?:\/\/|secret[_-]?token\s*=/i.test(value)) return "";
  const clean = value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ").trim();
  return [...clean].slice(0, 128).join("");
}

function clear(s) {
  if (session !== s) return;
  if (s.published) {
    try { s.host.postMessage({clear: true}); } catch { stop("host"); return; }
  }
  s.published = false;
  display("wait");
}

async function receive(s, message) {
  if (session !== s) return;
  s.seen = Date.now();
  const ticket = ++s.serial;
  const title = text(message?.title);
  const artist = text(message?.artist);
  if (message?.clear || !title || !artist) return clear(s);
  let tab;
  try { tab = await browser.tabs.get(s.id); } catch { /* Tab closed. */ }
  // An old lookup must never revive a paused, closed, or replaced track.
  if (session !== s || ticket !== s.serial) return;
  if (!allowed(tab)) return stop();
  if (!tab.audible || tab.mutedInfo?.muted) return clear(s);
  try {
    if (!s.host) {
      const host = s.host = browser.runtime.connectNative(HOST);
      host.onMessage.addListener(reply => {
        if (session !== s || !s.published || s.host !== host) return;
        const state = reply?.status;
        if (["on", "discord", "rejected"].includes(state)) display(state);
      });
      host.onDisconnect.addListener(() => {
        if (session === s && s.host === host) stop("host");
      });
    }
    const artwork = publicArtwork(message?.artwork);
    s.host.postMessage({title, artist, ...(artwork ? {artwork} : {})});
    if (!s.published) display("discord");
    s.published = true;
  } catch { stop("host"); }
}

function start(tab) {
  if (session || !allowed(tab)) return;
  display("connecting");
  try {
    const page = browser.tabs.connect(tab.id, {name: "soundcloud-current-tab", frameId: 0});
    const s = session = {page, id: tab.id, host: null, seen: Date.now(), serial: 0, published: false};
    page.onMessage.addListener(message => receive(s, message));
    page.onDisconnect.addListener(() => {
      if (session === s) stop(s.serial ? "off" : "reload");
    });
    s.watchdog = setInterval(() => {
      if (session === s && Date.now() - s.seen > 14000) stop("reload");
    }, 2000);
  } catch { stop("reload"); }
}

// No web page or content script can enable sharing. Only this extension's own popup can.
browser.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== browser.runtime.id || sender.url !== browser.runtime.getURL("popup.html")) return;
  return (async () => {
    if (message === "stop") stop();
    const [tab] = await browser.tabs.query({currentWindow: true, active: true});
    if (message === "start") start(tab);
    return {status, sharing: Boolean(session), available: Boolean(allowed(tab))};
  })();
});
