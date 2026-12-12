"""Assemble the Firefox and Windows archives from explicit, unmodified source files."""
from pathlib import Path
import json
import hashlib
from zipfile import ZipFile, ZipInfo, ZIP_STORED

BASE = Path(__file__).resolve().parent
VERSION = json.loads((BASE / "extension/manifest.json").read_bytes())["version"]
BROWSER = ("manifest.json", "wave.svg", "background.js", "artwork.js", "player.js",
           "popup.html", "popup.css", "popup.js", "_locales/en/messages.json",
           "_locales/ru/messages.json")
HELPER = ("extension/artwork.js", "windows/host.cjs", "windows/register.ps1",
          "windows/unregister.ps1", "tests/host.test.cjs")
DOCS = ("HELPER-EN.txt", "HELPER-RU.txt")


def build(tag, mapping):
    out = BASE / "dist" / f"Now-Playing-{tag}-{VERSION}-MIT.zip"
    out.parent.mkdir(exist_ok=True)
    with ZipFile(out, "x", ZIP_STORED) as archive:
        for name, rel in mapping.items():
            f = BASE / rel
            if f.resolve() != f or not f.is_file():
                raise ValueError(f"Expected a regular source file: {rel}")
            info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, f.read_bytes())
    with ZipFile(out) as archive:
        assert archive.testzip() is None
        assert list(mapping) == archive.namelist()
        for name, rel in mapping.items():
            assert archive.read(name) == (BASE / rel).read_bytes()
    print(out.name, hashlib.sha256(out.read_bytes()).hexdigest())


if __name__ == "__main__":
    browser = {name: "extension/" + name for name in BROWSER}
    browser["LICENSE"] = "LICENSE"
    build("AMO", browser)
    host = {name: name for name in HELPER}
    host.update({name: "docs/" + name for name in DOCS})
    host["LICENSE"] = "LICENSE"
    build("Windows-Helper", {"Now-Playing-Windows/" + name: rel
                             for name, rel in host.items()})
