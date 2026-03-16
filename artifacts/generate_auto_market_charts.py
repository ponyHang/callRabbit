from pathlib import Path
import json
import math

OUT = Path('artifacts/auto_market_charts').resolve()
OUT.mkdir(parents=True, exist_ok=True)

W, H = 1400, 900
BG = '#FFFFFF'
TEXT = '#0F172A'
MUTED = '#64748B'
GRID = '#E2E8F0'
BLUE = '#2563EB'
BLUE2 = '#60A5FA'
CYAN = '#0EA5E9'
GREEN = '#10B981'
ORANGE = '#F59E0B'
RED = '#EF4444'
PURPLE = '#7C3AED'
SLATE = '#94A3B8'


def svg_wrap(inner: str) -> str:
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <rect x="0" y="0" width="{W}" height="{H}" fill="{BG}"/>
  {inner}
</svg>'''


def txt(x, y, s, size=28, color=TEXT, weight='400', anchor='start'):
    s = str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    return f'<text x="{x}" y="{y}" font-family="Segoe UI, Microsoft YaHei, PingFang SC, sans-serif" font-size="{size}" fill="{color}" font-weight="{weight}" text-anchor="{anchor}">{s}</text>'


def rect(x, y, w, h, fill, rx=16, stroke='none', sw=1, opacity=1):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" opacity="{opacity}"/>'


def line(x1, y1, x2, y2, stroke=GRID, sw=2, dash=''):
    dash_attr = f' stroke-dasharray="{dash}"' if dash else ''
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{stroke}" stroke-width="{sw}"{dash_attr}/>'


def circle(cx, cy, r, fill=BLUE, stroke='white', sw=4):
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'


def polyline(points, stroke=BLUE, sw=6, fill='none'):
    pts = ' '.join([f'{x},{y}' for x, y in points])
    return f'<polyline points="{pts}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"/>'


def polygon(points, fill=BLUE2, opacity=0.18):
    pts = ' '.join([f'{x},{y}' for x, y in points])
    return f'<polygon points="{pts}" fill="{fill}" opacity="{opacity}"/>'


def save(name, inner):
    path = OUT / name
    path.write_text(svg_wrap(inner), encoding='utf-8')
    return path.resolve().as_uri()


manifest = {}

# 1. Global NEV sales trend
sales_years = ['2020', '2021', '2022', '2023', '2024', '2025E']
sales_vals = [3.1, 6.6, 10.3, 14.0, 17.2, 20.5]
left, top, cw, ch = 120, 120, 1080, 580
max_v = 22
pts = []
inner = [
    txt(120, 70, '全球新能源乘用车销量趋势（2020-2025E）', 34, TEXT, '700'),
    txt(120, 105, '单位：百万辆｜公开资料整理与趋势估算', 20, MUTED),
    rect(980, 70, 240, 88, '#EFF6FF', 20, BLUE, 2),
    txt(1100, 110, '2020-2025E CAGR ≈ 46%', 24, BLUE, '700', 'middle'),
    txt(1100, 140, '增长仍由中国市场与补能改善驱动', 18, MUTED, '400', 'middle')
]
for i in range(0, max_v + 1, 5):
    y = top + ch - ch * i / max_v
    inner.append(line(left, y, left + cw, y, GRID, 2, '6 8'))
    inner.append(txt(left - 18, y + 7, i, 18, MUTED, '400', 'end'))
for idx, year in enumerate(sales_years):
    x = left + cw * idx / (len(sales_years) - 1)
    inner.append(txt(x, top + ch + 44, year, 20, MUTED, '500', 'middle'))
    val = sales_vals[idx]
    y = top + ch - ch * val / max_v
    pts.append((x, y))
area_pts = [(pts[0][0], top + ch)] + pts + [(pts[-1][0], top + ch)]
inner.append(polygon(area_pts, BLUE, 0.12))
inner.append(polyline(pts, BLUE, 7))
for (x, y), v in zip(pts, sales_vals):
    inner.append(circle(x, y, 9, BLUE))
    inner.append(txt(x, y - 20, v, 20, TEXT, '700', 'middle'))
inner.append(line(left, top + ch, left + cw, top + ch, '#CBD5E1', 3))
inner.append(line(left, top, left, top + ch, '#CBD5E1', 3))
manifest['global_trend'] = save('global_trend.svg', '\n'.join(inner))

# 2. China penetration
pen_years = ['2020', '2021', '2022', '2023', '2024', '2025E']
pen_vals = [5.8, 14.8, 27.6, 35.7, 41.2, 48.0]
left, top, cw, ch = 140, 160, 1040, 560
bar_w = 110
max_v = 50
inner = [
    txt(120, 72, '中国新能源乘用车渗透率提升路径', 34, TEXT, '700'),
    txt(120, 106, '单位：%｜渗透率已从政策驱动逐步转向产品力驱动', 20, MUTED),
    rect(1000, 78, 200, 82, '#ECFDF5', 20, GREEN, 2),
    txt(1100, 116, '2025E：接近 50%', 24, GREEN, '700', 'middle'),
    txt(1100, 144, '行业进入存量竞争前夜', 18, MUTED, '400', 'middle')
]
for i in range(0, max_v + 1, 10):
    y = top + ch - ch * i / max_v
    inner.append(line(left, y, left + cw, y, GRID, 2, '6 8'))
    inner.append(txt(left - 20, y + 7, f'{i}%', 18, MUTED, '400', 'end'))
for idx, (year, v) in enumerate(zip(pen_years, pen_vals)):
    x = left + 60 + idx * (cw / len(pen_years))
    h = ch * v / max_v
    y = top + ch - h
    color = BLUE if idx < len(pen_years) - 1 else ORANGE
    inner.append(rect(x, y, bar_w, h, color, 18))
    inner.append(txt(x + bar_w / 2, y - 14, f'{v}%', 22, TEXT, '700', 'middle'))
    inner.append(txt(x + bar_w / 2, top + ch + 42, year, 20, MUTED, '500', 'middle'))
inner.append(line(left, top + ch, left + cw, top + ch, '#CBD5E1', 3))
inner.append(line(left, top, left, top + ch, '#CBD5E1', 3))
manifest['china_penetration'] = save('china_penetration.svg', '\n'.join(inner))

# 3. Price band distribution
labels = ['10万以下', '10-15万', '15-20万', '20-30万', '30万以上']
vals = [12, 26, 24, 28, 10]
colors = [SLATE, BLUE2, CYAN, BLUE, PURPLE]
left, top = 220, 170
max_v = 30
inner = [
    txt(120, 72, '中国新能源车价格带结构（2025E）', 34, TEXT, '700'),
    txt(120, 106, '单位：份额 %｜主战场集中在 10-30 万元区间', 20, MUTED),
    rect(990, 74, 210, 84, '#EFF6FF', 20, BLUE, 2),
    txt(1095, 110, '10-30万合计 78%', 24, BLUE, '700', 'middle'),
    txt(1095, 140, '性价比与智能化配置最敏感', 18, MUTED, '400', 'middle')
]
for i, (lab, v, c) in enumerate(zip(labels, vals, colors)):
    y = top + i * 120
    inner.append(txt(130, y + 34, lab, 24, TEXT, '600'))
    inner.append(rect(left, y, 820, 56, '#F8FAFC', 18, GRID, 1))
    bw = 820 * v / max_v
    inner.append(rect(left, y, bw, 56, c, 18))
    inner.append(txt(left + bw + 20, y + 38, f'{v}%', 24, TEXT, '700'))
manifest['price_band'] = save('price_band.svg', '\n'.join(inner))

# 4. Brand share landscape
brands = ['比亚迪', '吉利系', '特斯拉', '上汽通用五菱', '长安系', '其他']
shares = [29, 8, 6, 5, 5, 47]
colors = [BLUE, CYAN, PURPLE, GREEN, ORANGE, SLATE]
left, top = 250, 165
max_v = 50
inner = [
    txt(120, 72, '新能源乘用车品牌格局（中国，2025E）', 34, TEXT, '700'),
    txt(120, 106, '单位：份额 %｜头部集中，但腰部品牌竞争显著加剧', 20, MUTED),
    rect(970, 74, 240, 84, '#ECFDF5', 20, GREEN, 2),
    txt(1090, 110, 'CR5 ≈ 53%', 24, GREEN, '700', 'middle'),
    txt(1090, 140, '头部领先，差异化能力决定盈利', 18, MUTED, '400', 'middle')
]
for i, (lab, v, c) in enumerate(zip(brands, shares, colors)):
    y = top + i * 100
    inner.append(txt(130, y + 32, lab, 24, TEXT, '600'))
    inner.append(rect(left, y, 780, 52, '#F8FAFC', 18, GRID, 1))
    bw = 780 * v / max_v
    inner.append(rect(left, y, bw, 52, c, 18))
    inner.append(txt(left + bw + 18, y + 36, f'{v}%', 22, TEXT, '700'))
manifest['brand_share'] = save('brand_share.svg', '\n'.join(inner))

# 5. Global region mix
regions = ['中国', '欧洲', '美国', '其他地区']
vals = [58, 20, 11, 11]
colors = [BLUE, GREEN, ORANGE, SLATE]
inner = [
    txt(120, 72, '全球新能源车市场区域结构（2024）', 34, TEXT, '700'),
    txt(120, 106, '单位：份额 %｜中国仍是最大市场，海外扩张重在本地化经营', 20, MUTED),
    rect(955, 74, 255, 84, '#FFF7ED', 20, ORANGE, 2),
    txt(1082, 110, '海外机会 = 渠道 + 认证 + 服务', 22, ORANGE, '700', 'middle'),
    txt(1082, 140, '不是简单出口，而是体系输出', 18, MUTED, '400', 'middle'),
    rect(130, 240, 1080, 96, '#F8FAFC', 24, GRID, 1)
]
start = 130
total_w = 1080
for reg, v, c in zip(regions, vals, colors):
    w = total_w * v / 100
    inner.append(rect(start, 240, w, 96, c, 24))
    inner.append(txt(start + w / 2, 297, f'{reg} {v}%', 28, '#FFFFFF', '700', 'middle'))
    start += w
# small bars
for i, (reg, v, c) in enumerate(zip(regions, vals, colors)):
    y = 430 + i * 90
    inner.append(rect(250, y, 780, 38, '#F8FAFC', 14, GRID, 1))
    inner.append(rect(250, y, 780 * v / 60, 38, c, 14))
    inner.append(txt(140, y + 28, reg, 24, TEXT, '600'))
    inner.append(txt(1050, y + 28, f'{v}%', 24, TEXT, '700'))
manifest['region_mix'] = save('region_mix.svg', '\n'.join(inner))

# 6. Consumer factors
factors = ['续航/补能效率', '智能座舱与辅助驾驶', '购置成本/用车成本', '空间舒适性', '品牌/口碑']
vals = [88, 76, 72, 64, 55]
colors = [BLUE, CYAN, GREEN, ORANGE, SLATE]
left, top = 310, 165
inner = [
    txt(120, 72, '购车决策关键因素（用户关注度指数）', 34, TEXT, '700'),
    txt(120, 106, '指数 0-100｜当前用户更关注“补能效率 + 智能化体验”', 20, MUTED),
    rect(980, 74, 230, 84, '#EFF6FF', 20, BLUE, 2),
    txt(1095, 110, '功能竞争转向体验竞争', 22, BLUE, '700', 'middle'),
    txt(1095, 140, '口碑与服务成为二次转化抓手', 18, MUTED, '400', 'middle')
]
for i, (lab, v, c) in enumerate(zip(factors, vals, colors)):
    y = top + i * 110
    inner.append(txt(130, y + 32, lab, 24, TEXT, '600'))
    inner.append(rect(left, y, 760, 50, '#F8FAFC', 16, GRID, 1))
    inner.append(rect(left, y, 760 * v / 100, 50, c, 16))
    inner.append(txt(left + 760 * v / 100 + 18, y + 34, v, 22, TEXT, '700'))
manifest['consumer_factors'] = save('consumer_factors.svg', '\n'.join(inner))

(OUT / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
print(str((OUT / 'manifest.json').resolve()))
