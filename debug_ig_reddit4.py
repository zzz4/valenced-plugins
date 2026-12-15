import re
import ssl
import urllib.request

IG_URL = "https://www.instagram.com/reel/DeKKVtGtjFx/"
REDDIT_URL = "https://www.reddit.com/r/whoathatsinteresting/s/C7dCYGQM75"

UA_BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
UA_BOT = "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)"


def http_req(url, method="GET", headers=None, timeout=8, unverified_ssl=False):
    hdrs = {"User-Agent": UA_BROWSER}
    if headers:
        hdrs.update(headers)
    ctx = ssl._create_unverified_context() if unverified_ssl else None
    req = urllib.request.Request(url, headers=hdrs, method=method)
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        return resp.status, resp.geturl(), resp.headers, resp.read()


def probe_media(url):
    if not url or not url.startswith("http"):
        return False, f"invalid url: {url}"
    for method in ("HEAD", "GET"):
        try:
            hdrs = {"Range": "bytes=0-1"} if method == "GET" else {}
            status, final_u, headers, _ = http_req(url, method=method, headers=hdrs, timeout=8)
            return True, f"HTTP {status} | type={headers.get('Content-Type')} | size={headers.get('Content-Length') or headers.get('Content-Range')} | final={final_u[:70]}"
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


print("=== 1. INSTAGRAM (eeinstagram URL complete) ===")
try:
    alt_url = IG_URL.replace("www.instagram.com", "www.eeinstagram.com")
    _, _, _, raw = http_req(alt_url, headers={"User-Agent": UA_BOT})
    tags = extract_og_tags(raw.decode("utf-8", errors="replace"))
    for k in ("og:video", "og:image"):
        for u in tags.get(k, []):
            full_u = ("https://www.eeinstagram.com" + u) if u.startswith("/") else u
            print(f"  [eeinstagram {k}]", probe_media(full_u))
except Exception as e:
    print("  [eeinstagram err]", e)


print("\n=== 2. REDDIT (.rss + miroirs OpenGraph) ===")
_, final_url, _, _ = http_req(REDDIT_URL)
base = final_url.split("?")[0].rstrip("/")
print("Resolved:", base)

# Test A: Flux RSS officiel Reddit (.rss)
try:
    _, _, _, raw = http_req(base + "/.rss", headers={"Accept": "application/rss+xml, application/xml, text/xml"})
    xml = raw.decode("utf-8", errors="replace")
    vids = re.findall(r'https://v\.redd\.it/[A-Za-z0-9]+(?:/[^"\'<\s]+)?', xml)
    imgs = re.findall(r'https://(?:i\.redd\.it|preview\.redd\.it)/[^"\'<\s]+', xml)
    print(f"  [RSS] vids={len(vids)} imgs={len(imgs)}")
    for v in list(dict.fromkeys(vids))[:2]:
        mp4 = v if v.endswith(".mp4") else v.rstrip("/") + "/DASH_720.mp4"
        print("   -> vid:", probe_media(mp4), mp4)
    for im in list(dict.fromkeys(imgs))[:2]:
        u = im.replace("&amp;", "&")
        print("   -> img:", probe_media(u), u[:90])
except Exception as e:
    print("  [RSS err]", e)

# Test B: Miroirs OpenGraph Reddit
for host in ("www.vxreddit.com", "www.redditez.com"):
    try:
        alt = base.replace("www.reddit.com", host)
        _, _, _, raw = http_req(alt, headers={"User-Agent": UA_BOT}, unverified_ssl=True)
        tags = extract_og_tags(raw.decode("utf-8", errors="replace"))
        for k in ("og:video", "og:video:secure_url", "og:image"):
            for u in tags.get(k, []):
                full_u = (f"https://{host}" + u) if u.startswith("/") else u
                print(f"  [{host} {k}]", probe_media(full_u))
    except Exception as e:
        print(f"  [{host} err]", e)