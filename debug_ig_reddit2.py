import json
import re
import urllib.parse
import urllib.request

IG_URL = "https://www.instagram.com/reel/DeKKVtGtjFx/"
REDDIT_URL = "https://www.reddit.com/r/whoathatsinteresting/s/C7dCYGQM75"

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"


def http_req(url, method="GET", data=None, headers=None, timeout=8):
    hdrs = {"User-Agent": UA}
    if headers:
        hdrs.update(headers)
    body = data.encode("utf-8") if isinstance(data, str) else data
    req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, resp.geturl(), resp.headers, resp.read()


def probe_media(url):
    if not url or not url.startswith("http"):
        return False, "invalid url"
    for method in ("HEAD", "GET"):
        try:
            hdrs = {"Range": "bytes=0-1"} if method == "GET" else {}
            status, _, headers, _ = http_req(url, method=method, headers=hdrs, timeout=6)
            return True, f"HTTP {status} | type={headers.get('Content-Type')} | size={headers.get('Content-Length') or headers.get('Content-Range')}"
        except Exception as e:
            last_err = str(e)
    return False, last_err


print("=== REDDIT (old.reddit.com + rxddit) ===")
try:
    _, final_url, _, _ = http_req(REDDIT_URL)
    base = final_url.split("?")[0].rstrip("/")
    print("Resolved:", base)

    # 1. old.reddit.com/.json
    old_json = base.replace("www.reddit.com", "old.reddit.com") + "/.json?raw_json=1"
    try:
        _, _, _, raw = http_req(old_json, headers={"Accept": "application/json"})
        listing = json.loads(raw.decode("utf-8", errors="replace"))
        post = listing[0]["data"]["children"][0]["data"]
        rv = (post.get("secure_media") or post.get("media") or {}).get("reddit_video")
        if rv and rv.get("fallback_url"):
            u = rv["fallback_url"].split("?")[0]
            print("  [OK old.reddit video]", probe_media(u), u)
        dest = post.get("url_overridden_by_dest") or post.get("url") or ""
        if any(dest.lower().split("?")[0].endswith(ext) for ext in (".jpg", ".jpeg", ".png", ".gif", ".webp")):
            print("  [OK old.reddit image]", probe_media(dest), dest)
        for _, item in (post.get("media_metadata") or {}).items():
            s = item.get("s") or {}
            u = (s.get("u") or s.get("gif") or "").replace("&amp;", "&")
            if u:
                print("  [OK old.reddit gallery]", probe_media(u), u)
    except Exception as e:
        print("  [old.reddit err]", e)

    # 2. rxddit.com OpenGraph tags
    try:
        rx_url = base.replace("www.reddit.com", "www.rxddit.com")
        _, _, _, raw = http_req(rx_url, headers={"Accept": "text/html"})
        html = raw.decode("utf-8", errors="replace")
        for prop in ("og:video", "og:video:secure_url", "og:image"):
            for m in re.findall(rf'<meta[^>]+property="{prop}"[^>]+content="([^"]+)"', html):
                u = m.replace("&amp;", "&")
                print(f"  [rxddit {prop}]", probe_media(u), u[:110])
    except Exception as e:
        print("  [rxddit err]", e)
except Exception as e:
    print("  [reddit resolve err]", e)


print("\n=== INSTAGRAM (sssinstagram form-urlencoded + v1/api) ===")
try:
    form = urllib.parse.urlencode({"url": IG_URL})
    _, _, _, raw = http_req(
        "https://sssinstagram.com/api/convert",
        method="POST",
        data=form,
        headers={
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            "Accept": "application/json, text/plain, */*",
            "Origin": "https://sssinstagram.com",
            "Referer": "https://sssinstagram.com/",
        },
    )
    txt = raw.decode("utf-8", errors="replace")
    print("  [sssinstagram form]", txt[:350])
    for m in re.findall(r'"url"\s*:\s*"(https:[^"]+)"', txt):
        u = m.replace("\\/", "/")
        print("   -> candidate:", probe_media(u), u[:100])
except Exception as e:
    print("  [sssinstagram form err]", e)

# Test ddinstagram / kkinstagram OpenGraph
for host in ("www.ddinstagram.com", "www.kkinstagram.com"):
    try:
        alt_url = IG_URL.replace("www.instagram.com", host)
        _, _, _, raw = http_req(alt_url, headers={"Accept": "text/html"})
        html = raw.decode("utf-8", errors="replace")
        for prop in ("og:video", "og:image"):
            for m in re.findall(rf'<meta[^>]+property="{prop}"[^>]+content="([^"]+)"', html):
                u = m.replace("&amp;", "&")
                print(f"  [{host} {prop}]", probe_media(u), u[:110])
    except Exception as e:
        print(f"  [{host} err]", e)