import urllib.request, re
html = urllib.request.urlopen('https://www.yicai.com/news/', timeout=20).read().decode('utf-8','ignore')
print('len=', len(html))
patterns = [
    r'<a[^>]+href="([^"]+)"[^>]*title="([^"]{6,120})"',
    r'<a[^>]+href="([^"]+)"[^>]*>([^<]{6,120})</a>',
]
for i, p in enumerate(patterns, 1):
    ms = re.findall(p, html, re.S)
    print('pattern', i, 'matches', len(ms))
    for item in ms[:20]:
        print(item)
    print('---')
