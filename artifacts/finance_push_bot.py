# -*- coding: utf-8 -*-
import os
import re
import json
import ssl
import hmac
import base64
import html
import sqlite3
import hashlib
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATE_PATH = os.path.join(BASE_DIR, 'finance_push_state.json')
LOG_PATH = os.path.join(BASE_DIR, 'finance_push_bot.log')
APPDATA = os.environ.get('APPDATA', '')
DB_PATH = os.path.join(APPDATA, 'GoRabbit', 'gorabbit.db')

SINA_ROLL_URL = 'https://finance.sina.com.cn/roll/'
YAHOO_RSS_URL = 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EDJI,%5EIXIC,%5EGSPC&region=US&lang=en-US'
CNBC_RSS_URL = 'https://www.cnbc.com/id/100003114/device/rss/rss.html'
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36'

CN_KEYWORDS = [
    '股', 'a股', '港股', '美股', '股市', '券商', '基金', '债', '银行', '保险', 'ipo', '回购', '盈利', '利润',
    '原油', '油价', '黄金', '期货', '外储', '汇率', '外汇', '社融', '央行', '货币', '融资', '资本市场',
    '稳市', '科技', 'ai', '算力', '半导体', '地产', '楼市', '消费', '贸易', '出口', '金融', '经济'
]

GLOBAL_KEYWORDS = [
    'market', 'markets', 'stock', 'stocks', 'wall street', 'dow', 'nasdaq', 's&p', 'oil', 'fed', 'rate', 'rates',
    'inflation', 'jobs', 'payroll', 'unemployment', 'earnings', 'economy', 'economic', 'tariff', 'mortgage',
    'consumer', 'bank', 'banking', 'treasury', 'bond', 'crypto', 'gold', 'iran', 'war', 'ai', 'nvidia', 'data center',
    'vix', 'sell-off', 'rally'
]


def log(message):
    ts = bj_now().strftime('%Y-%m-%d %H:%M:%S')
    line = f'[{ts}] {message}'
    print(line)
    try:
        with open(LOG_PATH, 'a', encoding='utf-8') as f:
            f.write(line + '\n')
    except Exception:
        pass


def bj_now():
    return datetime.utcnow() + timedelta(hours=8)


def clean_text(text):
    if text is None:
        return ''
    value = html.unescape(str(text))
    value = re.sub(r'<[^>]+>', ' ', value)
    value = re.sub(r'\s+', ' ', value)
    return value.strip()


def fetch_bytes(url, timeout=20):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    ctx = ssl._create_unverified_context()
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        return resp.read()


def uniq_keep_order(items):
    out = []
    seen = set()
    for item in items:
        key = item.strip()
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(item)
    return out


def is_cn_finance_title(title):
    t = clean_text(title)
    if not t:
        return False
    low = t.lower()
    if any(bad in low for bad in ['意见反馈', '作者库', 'javascript', '自动隐藏', '<<', '>>']):
        return False
    return any(k in low for k in CN_KEYWORDS)


def is_global_finance_title(title):
    t = clean_text(title)
    if not t:
        return False
    low = t.lower()
    return any(k in low for k in GLOBAL_KEYWORDS)


def fetch_sina_titles(limit=6):
    html_text = fetch_bytes(SINA_ROLL_URL).decode('utf-8', 'ignore')
    pairs = re.findall(r'<a[^>]+href="([^"]+)"[^>]*>([^<]{6,140})</a>', html_text, re.S)
    titles = []
    for href, title in pairs:
        href = clean_text(href)
        title = clean_text(title)
        if not href or not title or href.startswith('javascript:'):
            continue
        if is_cn_finance_title(title):
            titles.append(title)
    return uniq_keep_order(titles)[:limit]


def parse_rss_titles(url, title_filter, limit=6):
    raw = fetch_bytes(url).decode('utf-8', 'ignore')
    root = ET.fromstring(raw)
    titles = []
    for item in root.findall('.//item'):
        title = clean_text(item.findtext('title') or '')
        if title_filter(title):
            titles.append(title)
    return uniq_keep_order(titles)[:limit]


def fetch_global_titles(limit=6):
    titles = []
    try:
        titles.extend(parse_rss_titles(YAHOO_RSS_URL, is_global_finance_title, limit=limit))
    except Exception as e:
        log(f'Yahoo RSS 获取失败: {e}')
    try:
        titles.extend(parse_rss_titles(CNBC_RSS_URL, is_global_finance_title, limit=limit))
    except Exception as e:
        log(f'CNBC RSS 获取失败: {e}')
    return uniq_keep_order(titles)[:limit]


def infer_analysis(domestic_titles, global_titles):
    domestic_text = ' '.join(domestic_titles)
    global_text = ' '.join(global_titles)
    global_low = global_text.lower()
    analysis = []

    if any(k in domestic_text for k in ['潘功胜', '社融', '货币', '融资', '央行', '宽松']):
        analysis.append('国内政策面偏稳增长，流动性环境对权益资产有一定托底作用。')
    if any(k in domestic_text for k in ['原油', '油价', '中东', '霍尔木兹']):
        analysis.append('能源价格扰动正在向化工、航运和输入型通胀预期传导。')
    if any(k in domestic_text for k in ['科技', 'AI', '算力', '半导体', '眼镜']):
        analysis.append('科技成长仍有产业催化，但更适合结构性参与，避免情绪化追高。')
    if any(k in domestic_text for k in ['稳市', '资本市场', '券商', '改革']):
        analysis.append('资本市场改革和稳市预期，有助于修复风险偏好与成交活跃度。')

    if any(k in global_low for k in ['payroll', 'unemployment', 'jobs report', 'jobs', 'fed', 'rate cut']):
        analysis.append('海外方面，美国就业走弱与降息预期升温并存，市场会继续在增长放缓和货币宽松之间反复定价。')
    if any(k in global_low for k in ['oil', 'iran', 'war']):
        analysis.append('地缘冲突推升油价和避险需求，短线利多能源、黄金与防御板块。')
    if any(k in global_low for k in ['ai', 'nvidia', 'data center', 'palantir']):
        analysis.append('AI 基础设施链条景气仍在，但在高波动市场中更需要控制仓位。')
    if any(k in global_low for k in ['vix', 'sell-off', 'challenging week', 'cta']):
        analysis.append('全球风险偏好偏弱，仓位管理和低波动配置的重要性上升。')

    if not analysis:
        analysis.append('本轮信息显示，市场仍处在政策、地缘和风险偏好反复博弈的阶段。')

    return uniq_keep_order(analysis)[:4]


def build_message(domestic_titles, global_titles):
    now_text = bj_now().strftime('%Y-%m-%d %H:%M')
    lines = [f'【国内外金融简报】{now_text}', '']

    lines.append('一、国内关注')
    if domestic_titles:
        for idx, title in enumerate(domestic_titles[:3], 1):
            lines.append(f'{idx}. {title}')
    else:
        lines.append('1. 本轮未抓到可用的国内金融标题。')

    lines.append('')
    lines.append('二、海外关注')
    if global_titles:
        for idx, title in enumerate(global_titles[:3], 1):
            lines.append(f'{idx}. {title}')
    else:
        lines.append('1. 本轮未抓到可用的海外金融标题。')

    lines.append('')
    lines.append('三、简要分析')
    for idx, bullet in enumerate(infer_analysis(domestic_titles, global_titles), 1):
        lines.append(f'{idx}. {bullet}')

    lines.append('')
    lines.append('四、观察方向')
    lines.append('1. 关注油价、美元、美债收益率与后续美国宏观数据的联动。')
    lines.append('2. 国内可跟踪政策稳增长、科技制造与高股息方向的轮动。')
    lines.append('3. 海外需重点留意地缘冲突升级对能源、通胀和风险资产的影响。')
    lines.append('')
    lines.append('仅供信息参考，不构成投资建议。')
    return '\n'.join(lines)


def load_dingtalk_config():
    if not os.path.exists(DB_PATH):
        raise RuntimeError(f'未找到数据库: {DB_PATH}')
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        row = conn.execute(
            "SELECT * FROM integrations WHERE type='dingtalk' AND isActive=1 AND name=? ORDER BY createdAt ASC LIMIT 1",
            ('Decode群助手',)
        ).fetchone()
        if row is None:
            row = conn.execute(
                "SELECT * FROM integrations WHERE type='dingtalk' AND isActive=1 ORDER BY createdAt ASC LIMIT 1"
            ).fetchone()
        if row is None:
            raise RuntimeError('未找到可用的钉钉集成配置。')
        cfg = dict(row)
        return {
            'name': cfg.get('name') or 'dingtalk',
            'app_key': cfg.get('webhookUrl') or '',
            'app_secret': cfg.get('secret') or '',
            'outbound_url': cfg.get('outboundUrl') or '',
            'robot_code': cfg.get('robotCode') or '',
            'target_id': cfg.get('defaultTargetId') or cfg.get('lastOpenConversationId') or '',
            'target_type': cfg.get('defaultTargetType') or 'open_conversation_id'
        }
    finally:
        conn.close()


def post_json(url, payload, headers=None, timeout=20):
    data = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    req = urllib.request.Request(url, data=data, method='POST')
    req.add_header('Content-Type', 'application/json')
    req.add_header('User-Agent', UA)
    for key, value in (headers or {}).items():
        if value:
            req.add_header(key, value)
    ctx = ssl._create_unverified_context()
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        body = resp.read().decode('utf-8', 'ignore')
        return json.loads(body or '{}')


def build_signed_webhook(url, secret):
    if not secret:
        return url
    timestamp = str(int(datetime.utcnow().timestamp() * 1000))
    string_to_sign = f'{timestamp}\n{secret}'.encode('utf-8')
    sign = base64.b64encode(hmac.new(secret.encode('utf-8'), string_to_sign, digestmod='sha256').digest()).decode('utf-8')
    sep = '&' if '?' in url else '?'
    return f'{url}{sep}timestamp={timestamp}&sign={urllib.parse.quote(sign)}'


def send_via_app(cfg, message):
    if not cfg.get('app_key') or cfg['app_key'].startswith('http'):
        raise RuntimeError('当前钉钉集成不是 App 模式，无法走 OpenAPI。')
    if cfg.get('target_type') != 'open_conversation_id':
        raise RuntimeError('当前默认目标类型不是 open_conversation_id，无法走 OpenAPI 群发。')
    if not cfg.get('target_id') or not cfg.get('robot_code'):
        raise RuntimeError('缺少 openConversationId 或 robotCode。')

    token_result = post_json(
        'https://api.dingtalk.com/v1.0/oauth2/accessToken',
        {'appKey': cfg['app_key'], 'appSecret': cfg['app_secret']},
        timeout=15
    )
    access_token = token_result.get('accessToken')
    if not access_token:
        raise RuntimeError(token_result.get('errMsg') or token_result.get('message') or '获取钉钉 accessToken 失败。')

    payload = {
        'robotCode': cfg['robot_code'],
        'openConversationId': cfg['target_id'],
        'msgKey': 'sampleText',
        'msgParam': json.dumps({'content': message}, ensure_ascii=False)
    }
    result = post_json(
        'https://api.dingtalk.com/v1.0/robot/groupMessages/send',
        payload,
        headers={'x-acs-dingtalk-access-token': access_token},
        timeout=20
    )
    return result


def send_via_webhook(cfg, message):
    outbound_url = cfg.get('outbound_url')
    if not outbound_url or not outbound_url.startswith('http'):
        raise RuntimeError('未配置可用的钉钉推送 Webhook。')
    url = build_signed_webhook(outbound_url, cfg.get('app_secret') or '')
    payload = {
        'msgtype': 'text',
        'text': {'content': message}
    }
    return post_json(url, payload, timeout=20)


def load_state():
    if not os.path.exists(STATE_PATH):
        return {}
    try:
        with open(STATE_PATH, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return {}


def save_state(data):
    with open(STATE_PATH, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def main():
    domestic_titles = []
    global_titles = []

    try:
        domestic_titles = fetch_sina_titles(limit=6)
        log(f'抓取国内标题 {len(domestic_titles)} 条')
    except Exception as e:
        log(f'抓取国内标题失败: {e}')

    try:
        global_titles = fetch_global_titles(limit=6)
        log(f'抓取海外标题 {len(global_titles)} 条')
    except Exception as e:
        log(f'抓取海外标题失败: {e}')

    message = build_message(domestic_titles, global_titles)
    digest = hashlib.sha256(message.encode('utf-8')).hexdigest()

    state = load_state()
    state.update({
        'lastRunAt': bj_now().strftime('%Y-%m-%d %H:%M:%S'),
        'lastDigest': digest,
        'lastDomesticTitles': domestic_titles[:6],
        'lastGlobalTitles': global_titles[:6]
    })
    save_state(state)

    cfg = load_dingtalk_config()
    log(f"准备发送到钉钉集成: {cfg.get('name')}")

    try:
        result = send_via_app(cfg, message)
        log(f'OpenAPI 发送成功: {json.dumps(result, ensure_ascii=False)}')
        print('SEND_OK_OPENAPI')
        return
    except Exception as e:
        log(f'OpenAPI 发送失败，准备回退 webhook: {e}')

    result = send_via_webhook(cfg, message)
    if result.get('errcode', 0) != 0:
        raise RuntimeError(result.get('errmsg') or '钉钉 webhook 发送失败。')
    log('Webhook 发送成功')
    print('SEND_OK_WEBHOOK')


if __name__ == '__main__':
    main()
