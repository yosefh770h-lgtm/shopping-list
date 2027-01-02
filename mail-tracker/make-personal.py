"""אורז גרסה אישית של התוסף שמתחברת לבד. ה-zip מכיל את המפתח: לא להעלות למאגר."""
import json, sys, zipfile  # בלי דחיסה: סינון אינטרנט חוסם לפעמים zip "דחוס מדי"
from pathlib import Path
from urllib.parse import urlsplit

base, key_file, out = sys.argv[1:]
src = Path(__file__).parent / "extension"
with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as z:
    for f in sorted(src.rglob("*")):
        if f.is_dir() or f.name == "config.json":
            continue
        data = f.read_bytes()
        if f.name == "manifest.json":
            m = json.loads(data)
            m["host_permissions"].append(f"https://{urlsplit(base).hostname}/*")
            data = json.dumps(m, ensure_ascii=False, indent=2).encode()
        z.writestr("nikra/" + f.relative_to(src).as_posix(), data)
    z.writestr("nikra/config.json", json.dumps({"base": base, "key": Path(key_file).read_text().strip()}))
