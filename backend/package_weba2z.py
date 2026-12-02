import os
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = REPO_ROOT / "frontend" / "dist"
ASSETS_DIR = DIST_DIR / "assets"
PACKAGE_PATHS = [
    REPO_ROOT / "PRJ135.zip",
]


def _escape_inline_script(js_text: str) -> str:
    """Prevents raw `</script` tokens in bundled JS from closing inline script tags."""
    return js_text.replace("</script", "<\\/script").replace("</SCRIPT", "<\\/SCRIPT")


def build_static_package():
    if not DIST_DIR.is_dir() or not ASSETS_DIR.is_dir():
        raise FileNotFoundError(f"Frontend dist/assets not found at {ASSETS_DIR}. Run 'npm run build' in frontend/ first.")

    css_files = sorted(p for p in ASSETS_DIR.iterdir() if p.suffix == ".css")
    js_files = sorted(p for p in ASSETS_DIR.iterdir() if p.suffix == ".js")
    if not js_files:
        raise FileNotFoundError(f"No compiled JS bundles found in {ASSETS_DIR}")

    css_content = "\n".join(p.read_text(encoding="utf-8") for p in css_files)
    js_content = "\n".join(_escape_inline_script(p.read_text(encoding="utf-8")) for p in js_files)

    # Independent storage polyfills for localStorage and sessionStorage in sandboxed iframes
    storage_polyfill = """    <script>
    (function() {
      function createMemoryStore() {
        var mem = Object.create(null);
        return {
          getItem: function(k) { return Object.prototype.hasOwnProperty.call(mem, String(k)) ? mem[String(k)] : null; },
          setItem: function(k, v) { mem[String(k)] = String(v); },
          removeItem: function(k) { delete mem[String(k)]; },
          clear: function() { mem = Object.create(null); },
          get length() { return Object.keys(mem).length; },
          key: function(i) { var keys = Object.keys(mem); return i >= 0 && i < keys.length ? keys[i] : null; }
        };
      }
      function ensureStorage(name) {
        try {
          var s = window[name];
          s.setItem('__t_test', '1');
          s.removeItem('__t_test');
        } catch (err) {
          var fallback = createMemoryStore();
          try {
            Object.defineProperty(window, name, { value: fallback, configurable: true, writable: true });
          } catch (defErr) {
            try {
              window[name] = fallback;
            } catch (assignErr) {
              console.warn('AccessEd sandbox storage shim note:', name);
            }
          }
        }
      }
      ensureStorage('localStorage');
      ensureStorage('sessionStorage');
    })();
    </script>"""

    html_content = f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="AccessEd is an accessibility-first inclusive learning ecosystem that adapts educational content across visual, auditory, and cognitive modes." />
    <meta name="theme-color" content="#090d16" />
    <title>AccessEd — Inclusive Learning & Multimodal Accessibility Ecosystem</title>
{storage_polyfill}
    <style>
{css_content}
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module">
{js_content}
    </script>
  </body>
</html>"""

    (DIST_DIR / "index.html").write_text(html_content, encoding="utf-8")
    (DIST_DIR / "index.php").write_text("<?php\nreadfile(__DIR__ . '/index.html');\n", encoding="utf-8")
    (DIST_DIR / ".htaccess").write_text(
        "<IfModule mod_mime.c>\n  AddType application/javascript js mjs\n  AddType text/css css\n</IfModule>\n",
        encoding="utf-8",
    )

    for zp in PACKAGE_PATHS:
        if zp.exists():
            zp.unlink()
        with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as zf:
            for root, _dirs, files in os.walk(DIST_DIR):
                for file in files:
                    full_path = os.path.join(root, file)
                    rel_path = os.path.relpath(full_path, DIST_DIR)
                    zf.write(full_path, rel_path)
        print(f"Created package: {zp} ({zp.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    build_static_package()
