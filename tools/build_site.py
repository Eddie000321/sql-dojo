#!/usr/bin/env python3
"""Build the static SQL Dojo site in _site using only web runtime assets."""
from pathlib import Path
import shutil
import tempfile

ROOT = Path(__file__).resolve().parent.parent
# Keep repository files, local progress, native binaries and developer tools off Pages.
ASSET_TYPES = {
    "app": {".js", ".css"},
    "content": {".js"},
    "vendor": {".js", ".wasm", ".data", ".gz", ".txt"},
}
VENDOR_NOTICES = {"LICENSE", "NOTICE", "COPYING"}


def build_site(root=ROOT):
    root = Path(root).resolve()
    output = root / "_site"
    if output.is_symlink():
        raise ValueError("_site must not be a symbolic link")
    with tempfile.TemporaryDirectory(prefix=".site-build-", dir=root) as temporary:
        stage = Path(temporary) / "site"
        stage.mkdir()
        entry = root / "index.html"
        if entry.is_symlink() or not entry.is_file():
            raise ValueError("A regular index.html is required")
        shutil.copy2(entry, stage / "index.html")
        for folder, suffixes in ASSET_TYPES.items():
            source = root / folder
            if source.is_symlink() or not source.is_dir():
                raise ValueError(f"A regular {folder}/ directory is required")
            for path in sorted(source.rglob("*")):
                relative = path.relative_to(root)
                if any(part.startswith(".") or part == "__pycache__" for part in relative.parts):
                    continue
                if path.is_symlink():
                    raise ValueError(f"Web assets must not be symbolic links: {relative}")
                if not path.is_file():
                    continue
                if path.suffix not in suffixes and not (folder == "vendor" and path.name in VENDOR_NOTICES):
                    continue
                destination = stage / relative
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(path, destination)
        (stage / ".nojekyll").touch()
        # _site is generated output; rebuilding removes obsolete published assets.
        if output.exists():
            shutil.rmtree(output)
        stage.replace(output)
    return output


if __name__ == "__main__":
    site = build_site()
    files = [p for p in site.rglob("*") if p.is_file()]
    print(f"Built {site.name}/: {len(files)} files, {sum(p.stat().st_size for p in files):,} bytes")
