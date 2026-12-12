// Only an extension-initiated port to this top-level document starts sampling.
(() => {
  "use strict";
  if (window !== window.top || location.origin !== "https://soundcloud.com" ||
      browser.extension.inIncognitoContext) return;

  // Reject known secret links, including encoded playlist parameters. Track URLs never leave the tab.
  function secret(url) {
    const raw = decodeURIComponent(url);
    return /(?:\/s-[\w-]+(?:[/?&#]|$)|secret[_-]?token\s*=)/i.test(raw);
  }

  // A missing image or inaccessible media-session artwork must not break text-only status.
  function coverFor(link, media, title, artist) {
    try {
      const badge = link.closest(".playbackSoundBadge");
      for (const selector of ["img", ".image__full", ".sc-artwork"]) {
        const image = badge?.querySelector(".playbackSoundBadge__avatar " + selector);
        if (!image) continue;
        const inlineUrl = image.style?.backgroundImage?.match(/^url\(["']?(https:\/\/[^"'()]+)["']?\)$/)?.[1];
        const src = publicArtwork(image.currentSrc) || publicArtwork(image.src) || publicArtwork(inlineUrl);
        if (src) return src;
      }
      // Never use a previous track's media session image after a skip.
      const norm = s => typeof s === "string" ? s.trim().replace(/\s+/g," ").toLowerCase() : "";
      if (norm(media?.title) === norm(title) && norm(media?.artist) === norm(artist)) {
        for (const candidate of (media?.artwork || []).slice(0,12)) {
          const src = publicArtwork(candidate?.src);
          if (src) return src;
        }
      }
    } catch { /* Optional metadata can be unavailable. */ }
    return "";
  }

  function nowPlaying() {
    const playing = document.querySelector(".playControls__play.playing, .playControls .playControl.playing");
    if (!playing || document.querySelector(".sc-label-private, .playControls.m-ad, .playbackSoundBadge.m-ad")) return null;
    const link = document.querySelector(".playbackSoundBadge__titleLink");
    if (!link?.href || secret(location.href) || secret(link.href)) return null;
    const track = new URL(link.href);
    if (track.origin !== location.origin || !/^\/[\w-]+\/[\w-]+\/?$/.test(track.pathname)) return null;

    // Prefer the player's current text to stale metadata from a previous track.
    const media = navigator.mediaSession?.metadata;
    const title = link.querySelector('span[aria-hidden="true"], span:nth-child(2)')?.textContent?.trim()
      || link.getAttribute("title")?.trim() || media?.title?.trim();
    const artist = document.querySelector(".playbackSoundBadge__lightLink, .playbackSoundBadge__titleContextContainer > a")
      ?.textContent?.trim() || media?.artist?.trim();
    if (!title || !artist) return null;
    const artwork = coverFor(link, media, title, artist);
    return {title, artist, ...(artwork ? {artwork} : {})};
  }

  browser.runtime.onConnect.addListener(port => {
    if (port.name !== "soundcloud-current-tab" || port.sender?.id !== browser.runtime.id) return;
    let previous, sentAt = 0;
    const timer = setInterval(sample, 1000);
    function close() {
      clearInterval(timer);
      window.removeEventListener("pagehide", leave);
    }
    function leave() {
      close();
      port.disconnect();
    }
    function sample() {
      let state;
      try { state = nowPlaying(); } catch { state = null; }
      const message = state || {clear: true};
      const key = JSON.stringify(message);
      const time = performance.now();
      if (previous === key && time - sentAt < 4900) return;
      previous = key;
      sentAt = time;
      try { port.postMessage(message); } catch { close(); }
    }
    port.onDisconnect.addListener(close);
    window.addEventListener("pagehide", leave);
    sample();
  });
})();
