// Only an extension-initiated port to this top-level document starts sampling.
(() => {
  "use strict";
  if (window !== window.top || location.origin !== "https://soundcloud.com" ||
      browser.extension.inIncognitoContext) return;

  // Reject known secret links, including encoded playlist parameters. URLs never leave the tab.
  function secret(url) {
    const raw = decodeURIComponent(url);
    return /(?:\/s-[\w-]+(?:[/?&#]|$)|secret[_-]?token\s*=)/i.test(raw);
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
    return title && artist ? {title, artist} : null;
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
