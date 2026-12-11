from argparse import ArgumentParser
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parent.parent
ROOT_FILES = (
    ".dockerignore",
    ".env.example",
    ".gitignore",
    ".prettierrc.json",
    "Dockerfile",
    "README.md",
    "THIRD_PARTY_NOTICES.md",
    "index.html",
    "package.json",
    "package-lock.json",
    "vite.config.js",
    "docs/DEPLOYMENT.md",
    "docs/DIRECTORY_AND_ADS.md",
    "docs/SHARING.md",
    "docs/收寄操作指南.md",
    "data-import/heze-stations-current.json",
    "data-import/heze-stations.json",
    "data-import/heze-townships.json",
    "scripts/build-wechat-release.mjs",
    "scripts/generate-assets.mjs",
    "scripts/import-heze-directory.mjs",
    "scripts/initialize-local-share.mjs",
    "scripts/package-release.py",
    "scripts/share-demo.ps1",
    "scripts/share-qr.mjs",
    "scripts/share-server.mjs",
)
SOURCE_FILES = {
    "src": {".css", ".js", ".json", ".png", ".svg", ".vue"},
    "server": {".js", ".md"},
    "shared": {".js"},
    "licenses": {".md", ".txt"},
}


def source_paths():
    files = [ROOT / name for name in ROOT_FILES]
    for folder, extensions in SOURCE_FILES.items():
        files.extend(
            path
            for path in (ROOT / folder).rglob("*")
            if path.is_file() and path.suffix in extensions
        )
    for path in files:
        if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(ROOT):
            raise ValueError(f"Expected a regular source file inside the workspace: {path}")
    return sorted(files)


def main():
    parser = ArgumentParser(description="Build the Heze Logistics deployment source ZIP")
    parser.add_argument("--output", type=Path, default=ROOT / "artifacts/heze-logistics-source.zip")
    output = parser.parse_args().output.resolve()
    if output.suffix.lower() != ".zip":
        parser.error("--output must be a ZIP path")
    files = source_paths()
    output.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=output.parent, suffix=".zip", delete=False) as temporary_file:
        temporary = Path(temporary_file.name)
    try:
        with ZipFile(temporary, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
            for path in files:
                archive.write(path, path.relative_to(ROOT).as_posix())
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)
    print(f"{output} ({len(files)} files)")


if __name__ == "__main__":
    main()
