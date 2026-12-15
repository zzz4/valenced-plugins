import json
import re
import urllib.request

IG_URL = "https://www.instagram.com/reel/DeKKVtGtjFx/"
REDDIT_URL = "https://www.reddit.com/r/whoathatsinteresting/s/C7dCYGQM75"

UA_BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
UA_BOT = "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)"


def http_req(url, method="GET", headers=None, timeout=8):
    hdrs = {"User-Agent": UA_BROWSER}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs, method=method)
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


def extract_og_tags(html):
    tags = {}
    for m in re.finditer(r"<meta\s+([^>]+)>", html, re.I):
        attrs = m.group(1)
        prop = re.search(r'(?:property|name)=["\']([^"\']+)["\']', attrs, re.I)
        cont = re.search(r'content=["\']([^"\']+)["\']', attrs, re.I)
        if prop and cont:
            tags.setdefault(prop.group(1).lower(), []).append(cont.group(1).replace("&amp;", "&"))
    return tags


print("=== 1. REDDIT ===")
_, final_url, _, _ = http_req(REDDIT_URL)
base = final_url.split("?")[0].rstrip("/")
m_id = re.search(r"/comments/([a-z0-9]+)", base, re.I)
post_id = m_id.group(1) if m_id else ""
print("Post ID:", post_id)

# Test A: api.reddit.com/api/info/?id=t3_<id>
try:
    _, _, _, raw = http_req(
        f"https://api.reddit.com/api/info/?id=t3_{post_id}&raw_json=1",
        headers={"User-Agent": "valenced-video-shrink/1.0", "Accept": "application/json"},
    )
    data = json.loads(raw.decode("utf-8", errors="replace"))
    post = data["data"]["children"][0]["data"]
    rv = (post.get("secure_media") or post.get("media") or {}).get("reddit_video")
    if rv and rv.get("fallback_url"):
        u = rv["fallback_url"].split("?")[0]
        print("  [api.reddit VIDEO]", probe_media(u), u)
    dest = post.get("url_overridden_by_dest") or ""
    if dest:
        print("  [api.reddit DEST]", dest)
except Exception as e:
    print("  [api.reddit err]", e)

# Test B: rxddit.com avec User-Agent Discordbot
try:
    rx_url = base.replace("www.reddit.com", "www.rxddit.com")
    _, _, _, raw = http_req(rx_url, headers={"User-Agent": UA_BOT})
    tags = extract_og_tags(raw.decode("utf-8", errors="replace"))
    for k in ("og:video", "og:video:secure_url", "twitter:player:stream", "og:image"):
        for u in tags.get(k, []):
            print(f"  [rxddit {k}]", probe_media(u), u[:110])
except Exception as e:
    print("  [rxddit err]", e)


print("\n=== 2. INSTAGRAM (kkinstagram / eeinstagram / vxinstagram) ===")
for host in ("www.kkinstagram.com", "www.eeinstagram.com", "www.vxinstagram.com"):
    try:
        alt_url = IG_URL.replace("www.instagram.com", host)
        _, _, _, raw = http_req(alt_url, headers={"User-Agent": UA_BOT})
        tags = extract_og_tags(raw.decode("utf-8", errors="replace"))
        found = False
        for k in ("og:video", "og:video:secure_url", "twitter:player:stream", "og:image"):
            for u in tags.get(k, []):
                found = True
                print(f"  [{host} {k}]", probe_media(u), u[:110])
        if not found:
            print(f"  [{host}] tags trouves:", list(tags.keys())[:8])
    except Exception as e:
        print(f"  [{host} err]", e)