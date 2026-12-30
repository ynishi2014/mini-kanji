"""Build the offline demo and the optional pair of ES modules."""
import argparse
import base64
import json
from pathlib import Path

from bundle import share
from entropy import compact

WEB = Path(__file__).resolve().parent / "web"


def source(name):
    return (WEB / name).read_text(encoding="utf-8")


def scripts(*files):
    return "\n".join(source(f).split("if (typeof module")[0].rstrip() for f in files)


def encode(path):
    return base64.b64encode(path.read_bytes()).decode("ascii")


def literal(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def write(template, path, values):
    result = source(template)
    for key, value in values.items():
        if result.count(key) > 1:
            raise ValueError(f"Duplicate placeholder {key} in {template}")
        result = result.replace(key, value)
    if any(k in result for k in values):
        raise ValueError(f"Unresolved placeholder in {template}")
    data = result.encode("utf-8")
    path.write_bytes(data)
    print(path, len(data), "bytes")


def build(model, page, lib):
    labels = json.loads(source("chars.json"))
    language = WEB / "lm.bin"
    values = {
        "/*MODEL*/": encode(model),
        "/*WASM*/": encode(WEB / "kernel.wasm"),
        "/*LM*/": encode(language),
        "/*GEO*/": encode(WEB / "geo.bin"),
        "/*SMALL*/": literal(labels["small"]),
        "/*SAME*/": literal(labels["same"]),
        "/*SIZES*/": source("sizes.json"),
        "<!--CREDITS-->": source("credits.html"),
        "/*CORE*/": scripts("reader.js", "wasm.js", "model.js"),
        "/*CHARJS*/": scripts("char.js"),
        "/*LINEJS*/": scripts("lm.js", "line.js", "back.js"),
        "/*LINEONLY*/": scripts("lm.js", "line.js"),
        "/*BACKJS*/": scripts("back.js"),
    }
    full = compact(share(values, model, language), True)
    write("page.html", page, full)
    if lib:
        lib.mkdir(parents=True, exist_ok=True)
        single = compact(share(values, model, language, False), False)
        write("char.lib.js", lib / "mini-kanji-char.js", single)
        write("line.lib.js", lib / "mini-kanji-line.js", full)
        write("example.html", lib / "example.html", {})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("page", type=Path)
    parser.add_argument("lib", nargs="?", type=Path)
    build(**vars(parser.parse_args()))
