"""Check reviewed source inputs and export an installable, standalone ZIP."""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
# Re-review the accompanying notices before updating these pins.
PINS = {
    "src/panel/mascot-data.ts": "eff6a8da27cdfec7f66ef2d3dcd0dcb2203a5043a45a83426e60b34d657955d7",
    "licenses/feather-MIT.txt": "39358272f7ef0b99e12af164a99bdfd96f0aecaf89505c197407fa70e6fb3909",
    "licenses/geist-OFL.txt": "a7157b4d30a99a9021a80156c33f86e4591d0a2fddf97be4afdba276ef0f9833",
    "licenses/lucide-ISC.txt": "85bff6413c5d35f5c8d97ea3478c852d79de55480e72d8780daa29cc9aa20b40",
    "licenses/orca-MIT.txt": "ff1b611f80580d49f4b97e93a97b24eb050b0671b26b8afe16341fab699112f3",
    "src/panel/font-data.ts": "7a985b49085db59f7ead3f1093aa3dfe4286a111b08171a5f7948e083e761b4b",
    "src/panel/lucide-data.ts": "980a8ce0c2b194b48a5bf0774d8fcfad182b65143130c51a0c845b378a724c80",
}
BASE_LICENSE = "67fb04daf6f0626df71ae920e618da969989c167c3c7a39ac7102244db2d662a"


def check(value, reason):
    if not value:
        raise SystemExit(reason)


def inputs():
    paths = (ROOT / "scripts/source-files.txt").read_text(encoding="utf-8").splitlines()
    check(paths == sorted(set(paths)), "Source list must be sorted and unique")
    check("src/panel/agent-icon-data.ts" not in paths, "Provider artwork needs a separate redistribution review")
    files = {}
    for path in paths:
        file = ROOT / path
        check(path == Path(path).as_posix() and not Path(path).is_absolute() and "\\" not in path, f"Unsafe path: {path}")
        check(file.resolve().is_relative_to(ROOT) and file.resolve() == file, f"Unsafe path: {path}")
        check(file.is_file() and not file.is_symlink(), f"Missing file or symlink: {path}")
        check(not set(Path(path).parts).intersection({".orca", "node_modules", ".git", "upstream", "dist"}), path)
        files[path] = file.read_bytes()
        if path.endswith(".md"):
            # Refuse the original private launch example without retaining its contents.
            check(all(sha256(line.strip()).hexdigest() != "5ef026037b324f474c79164541c56114dfda00fb3782fd4a1b41414cc506acdc"
                      for line in files[path].splitlines()), f"Remove private launch example from {path}")
    for path, digest in PINS.items():
        check(sha256(files[path]).hexdigest() == digest, f"Review changed asset or license: {path}")
    license_text = files["LICENSE"].decode("utf-8")
    for project in ("Workspace Explorer", "Project Explorer Plus"):
        credit = f"Copyright (c) 2026 {project} contributors (modifications)\n"
        check(credit in license_text, f"Missing {project} credit")
        license_text = license_text.replace(credit, "", 1)
    original = license_text.encode()
    check(sha256(original).hexdigest() == BASE_LICENSE, "Original MIT text changed")
    for name in ("SECURITY.md", "THIRD_PARTY_NOTICES.md", "README.md", "README.zh-CN.md", "CHANGELOG.md"):
        check(name in files, f"Missing {name}")
    for path, data in files.items():
        if not path.endswith(".md"):
            continue
        for link in re.findall(r"\]\(([^)]+)\)", data.decode()):
            if link.startswith(("https://", "http://", "#")):
                continue
            target = (ROOT / path).parent / link.split("#")[0]
            relative = target.resolve().relative_to(ROOT).as_posix()
            check(relative in files or any(p.startswith(relative + "/") for p in paths),
                  f"Unpackaged link in {path}: {link}")
    manifest = json.loads(files["orca-plugin.json"])
    check(manifest["license"] == "MIT" and manifest["id"] == "workspace-explorer-dev", "Unexpected license or id")
    check(manifest["name"] == "Workspace Explorer (Dev)", "Unexpected plugin name")
    panel = manifest["contributes"]["panels"][0]
    check(panel["id"] == manifest["id"] and panel["title"] == manifest["name"], "Panel identity mismatch")
    version = manifest["version"]
    check(re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version), "Unexpected version")
    assets = [manifest["icon"], manifest["cover"]["path"], *(s["path"] for s in manifest["screenshots"])]
    for name in [*assets, manifest["main"], *(p["entry"] for p in manifest["contributes"]["panels"])]:
        check(name in files, f"Missing manifest entry: {name}")
    return files, version


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    args = parser.parse_args()
    files, version = inputs()
    prefix = f"orca-workspace-explorer-dev-{version}"
    args.out.mkdir(parents=True, exist_ok=True)
    archive = args.out / (prefix + ".zip")
    with ZipFile(archive, "w") as output:
        for path, data in files.items():
            info = ZipInfo(f"{prefix}/{path}", date_time=(1980, 1, 1, 0, 0, 0))
            executable = path.endswith(".sh") or path == ".githooks/pre-commit"
            info.create_system = 3
            info.external_attr = (0o100755 if executable else 0o100644) << 16
            output.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    digest = sha256(archive.read_bytes()).hexdigest()
    archive.with_suffix(".zip.sha256").write_text(f"{digest}  {archive.name}\n", encoding="utf-8")
    print(f"{len(files)} files · {archive} · {digest}")


if __name__ == "__main__":
    main()
