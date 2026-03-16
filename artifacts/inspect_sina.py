import urllib.request, re
html = urllib.request.urlopen('https://finance.sina.com.cn/roll/', timeout=20).read().decode('utf-8','ignore')
print('len=', len(html))
patterns = [
    r'<a[^>]+href="([^"]+)"[^>]*>([^<]{6,120})</a>',
    r'<li[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*title="([^"]+)"',
    r'title="([^"]{6,120})"',
]
for i, p in enumerate(patterns, 1):
    ms = re.findall(p, html, re.S)
    print('pattern', i, 'matches', len(ms))
    for item in ms[:10]:
        print(item)
    print('---')
