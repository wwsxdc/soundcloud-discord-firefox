"use strict";

// Accept only ordinary, public SoundCloud track artwork without parameters or credentials.
function publicArtwork(value) {
  if (typeof value !== "string" || value.length > 240 || value !== value.trim()) return "";
  return /^https:\/\/i1\.sndcdn\.com\/artworks-[\w-]+\.(?:jpg|jpeg|png|webp)$/i.test(value)
    && value.startsWith("https://i1.sndcdn.com/") ? value : "";
}

if (typeof module !== "undefined") module.exports = {publicArtwork};
