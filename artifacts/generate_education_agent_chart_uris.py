import base64
import json
from pathlib import Path


def uri(svg: str) -> str:
    return 'data:image/svg+xml;base64,' + base64.b64encode(svg.encode('utf-8')).decode('ascii')

svgs = {}

svgs['learning_pressure'] = '''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="620" viewBox="0 0 900 620">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F8FAFF"/>
      <stop offset="100%" stop-color="#EEF4FF"/>
    </linearGradient>
    <linearGradient id="bar1" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#2563EB"/>
    </linearGradient>
  </defs>
  <rect width="900" height="620" rx="28" fill="url(#bg)"/>
  <text x="56" y="62" font-size="30" font-family="Arial, Microsoft YaHei" fill="#0F172A" font-weight="700">教育 Agent 的需求基础：学习危机 + 代表性失衡</text>
  <text x="56" y="98" font-size="16" font-family="Arial, Microsoft YaHei" fill="#64748B">单位：%，数值来自 World Bank 2025–2026 公开材料</text>
  <line x1="160" y1="520" x2="820" y2="520" stroke="#CBD5E1" stroke-width="2"/>
  <line x1="160" y1="160" x2="160" y2="520" stroke="#CBD5E1" stroke-width="2"/>
  <g font-family="Arial, Microsoft YaHei" font-size="14" fill="#64748B">
    <text x="150" y="525" text-anchor="end">0</text>
    <text x="282" y="525" text-anchor="middle">20</text>
    <text x="414" y="525" text-anchor="middle">40</text>
    <text x="546" y="525" text-anchor="middle">60</text>
    <text x="678" y="525" text-anchor="middle">80</text>
    <text x="810" y="525" text-anchor="middle">100</text>
  </g>
  <g font-family="Arial, Microsoft YaHei" font-size="18" fill="#334155">
    <text x="56" y="200">LMIC 10岁前无法读懂简单文本</text>
    <text x="56" y="280">撒哈拉以南非洲学习贫困率</text>
    <text x="56" y="360">2050年非洲儿童占全球比重</text>
    <text x="56" y="440">AI训练数据来自非洲+南美</text>
  </g>
  <rect x="160" y="176" width="462" height="34" rx="17" fill="url(#bar1)"/>
  <rect x="160" y="256" width="568" height="34" rx="17" fill="url(#bar1)"/>
  <rect x="160" y="336" width="218" height="34" rx="17" fill="url(#bar1)"/>
  <rect x="160" y="416" width="2" height="34" rx="1" fill="url(#bar1)"/>
  <g font-family="Arial, Microsoft YaHei" font-size="22" font-weight="700" fill="#0F172A">
    <text x="638" y="200">70%</text>
    <text x="744" y="280">86%</text>
    <text x="394" y="360">33%</text>
    <text x="180" y="440">0.2%</text>
  </g>
  <rect x="56" y="548" width="788" height="44" rx="14" fill="#E0E7FF"/>
  <text x="74" y="576" font-size="18" font-family="Arial, Microsoft YaHei" fill="#3730A3" font-weight="700">图示含义：需求很大，但主流 AI 训练数据与本地教育场景严重错配，本地化教育 Agent 存在结构性机会。</text>
</svg>'''

svgs['scale_evidence'] = '''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="620" viewBox="0 0 900 620">
  <defs>
    <linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F8FAFF"/>
      <stop offset="100%" stop-color="#ECFEFF"/>
    </linearGradient>
    <linearGradient id="bar2" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#0891B2"/>
      <stop offset="100%" stop-color="#0F766E"/>
    </linearGradient>
  </defs>
  <rect width="900" height="620" rx="28" fill="url(#bg2)"/>
  <text x="56" y="62" font-size="30" font-family="Arial, Microsoft YaHei" fill="#0F172A" font-weight="700">AI EdTech 已出现规模化与效果验证信号</text>
  <text x="56" y="98" font-size="16" font-family="Arial, Microsoft YaHei" fill="#64748B">不同项目口径不同，下图用于展示 adoption / efficacy 信号，而非统一口径比较</text>
  <line x1="230" y1="520" x2="820" y2="520" stroke="#CBD5E1" stroke-width="2"/>
  <line x1="230" y1="140" x2="230" y2="520" stroke="#CBD5E1" stroke-width="2"/>
  <g font-family="Arial, Microsoft YaHei" font-size="15" fill="#64748B">
    <text x="230" y="544" text-anchor="middle">0</text>
    <text x="378" y="544" text-anchor="middle">1M</text>
    <text x="526" y="544" text-anchor="middle">2M</text>
    <text x="674" y="544" text-anchor="middle">3M</text>
    <text x="822" y="544" text-anchor="middle">4.5M</text>
  </g>
  <g font-family="Arial, Microsoft YaHei" font-size="18" fill="#334155">
    <text x="56" y="196">印度 Rajasthan：AI 阅卷</text>
    <text x="56" y="276">塞拉利昂：疫情远程教育</text>
    <text x="56" y="356">肯尼亚：EIDU 使用儿童</text>
    <text x="56" y="436">Khan Academy 合作校区/学校</text>
  </g>
  <rect x="230" y="172" width="592" height="34" rx="17" fill="url(#bar2)"/>
  <rect x="230" y="252" width="131" height="34" rx="17" fill="url(#bar2)"/>
  <rect x="230" y="332" width="52" height="34" rx="17" fill="url(#bar2)"/>
  <rect x="230" y="412" width="8" height="34" rx="17" fill="url(#bar2)"/>
  <g font-family="Arial, Microsoft YaHei" font-size="22" font-weight="700" fill="#0F172A">
    <text x="836" y="196">4.5M</text>
    <text x="375" y="276">1M</text>
    <text x="296" y="356">400K</text>
    <text x="252" y="436">500+</text>
  </g>
  <rect x="56" y="562" width="788" height="34" rx="12" fill="#CCFBF1"/>
  <text x="72" y="584" font-size="17" font-family="Arial, Microsoft YaHei" fill="#115E59" font-weight="700">另一个关键效果信号：尼日利亚 Edo 项目 6 周学习增益约等效 1.5–2 年常规 schooling。</text>
</svg>'''

svgs['buyer_matrix'] = '''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="620" viewBox="0 0 900 620">
  <rect width="900" height="620" rx="28" fill="#F8FAFC"/>
  <text x="56" y="62" font-size="30" font-family="Arial, Microsoft YaHei" fill="#0F172A" font-weight="700">买单顺序矩阵：谁最可能率先采购教育 Agent</text>
  <text x="56" y="98" font-size="16" font-family="Arial, Microsoft YaHei" fill="#64748B">说明：为分析框架图，不是外部统计；横轴=预算清晰度，纵轴=部署复杂度</text>
  <line x1="170" y1="490" x2="780" y2="490" stroke="#94A3B8" stroke-width="2"/>
  <line x1="170" y1="150" x2="170" y2="490" stroke="#94A3B8" stroke-width="2"/>
  <line x1="475" y1="150" x2="475" y2="490" stroke="#CBD5E1" stroke-dasharray="8 8" stroke-width="2"/>
  <line x1="170" y1="320" x2="780" y2="320" stroke="#CBD5E1" stroke-dasharray="8 8" stroke-width="2"/>
  <text x="775" y="528" font-size="18" font-family="Arial, Microsoft YaHei" fill="#334155" text-anchor="end">预算更清晰 →</text>
  <text x="102" y="162" font-size="18" font-family="Arial, Microsoft YaHei" fill="#334155" transform="rotate(-90 102 162)">部署更复杂 →</text>
  <g font-family="Arial, Microsoft YaHei" font-size="16" fill="#64748B">
    <text x="188" y="312">低复杂</text>
    <text x="188" y="182">高复杂</text>
    <text x="188" y="516">低预算清晰</text>
    <text x="660" y="516">高预算清晰</text>
  </g>
  <g>
    <circle cx="300" cy="260" r="56" fill="#DBEAFE" stroke="#2563EB" stroke-width="3"/>
    <text x="300" y="252" text-anchor="middle" font-size="20" font-family="Arial, Microsoft YaHei" fill="#1D4ED8" font-weight="700">学生 Agent</text>
    <text x="300" y="278" text-anchor="middle" font-size="14" font-family="Arial, Microsoft YaHei" fill="#1E3A8A">高频，但续费看效果</text>

    <circle cx="590" cy="270" r="62" fill="#DCFCE7" stroke="#16A34A" stroke-width="3"/>
    <text x="590" y="262" text-anchor="middle" font-size="20" font-family="Arial, Microsoft YaHei" fill="#166534" font-weight="700">教师 Agent</text>
    <text x="590" y="288" text-anchor="middle" font-size="14" font-family="Arial, Microsoft YaHei" fill="#166534">ROI 明确，最易切入</text>

    <circle cx="640" cy="395" r="66" fill="#FEF3C7" stroke="#D97706" stroke-width="3"/>
    <text x="640" y="387" text-anchor="middle" font-size="20" font-family="Arial, Microsoft YaHei" fill="#92400E" font-weight="700">校务/学校 Agent</text>
    <text x="640" y="413" text-anchor="middle" font-size="14" font-family="Arial, Microsoft YaHei" fill="#92400E">合同大，但采购周期长</text>

    <circle cx="360" cy="400" r="52" fill="#EDE9FE" stroke="#7C3AED" stroke-width="3"/>
    <text x="360" y="392" text-anchor="middle" font-size="20" font-family="Arial, Microsoft YaHei" fill="#6D28D9" font-weight="700">平台 Agent</text>
    <text x="360" y="418" text-anchor="middle" font-size="14" font-family="Arial, Microsoft YaHei" fill="#5B21B6">偏上游，周期更长</text>
  </g>
  <rect x="56" y="548" width="788" height="42" rx="13" fill="#E2E8F0"/>
  <text x="72" y="575" font-size="17" font-family="Arial, Microsoft YaHei" fill="#334155" font-weight="700">建议顺序：教师提效 → 校务服务 → 学生高频陪练 → 平台化安全与评测能力。</text>
</svg>'''

svgs['product_ladder'] = '''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="620" viewBox="0 0 900 620">
  <rect width="900" height="620" rx="28" fill="#FFFDF7"/>
  <text x="56" y="62" font-size="30" font-family="Arial, Microsoft YaHei" fill="#0F172A" font-weight="700">产品形态升级：教育 Agent 正从“会聊”走向“会交付结果”</text>
  <text x="56" y="98" font-size="16" font-family="Arial, Microsoft YaHei" fill="#64748B">教育场景的核心不是通用问答，而是工作流、课程对齐与可审计性</text>
  <g font-family="Arial, Microsoft YaHei">
    <rect x="80" y="170" width="170" height="280" rx="24" fill="#E0F2FE" stroke="#0284C7" stroke-width="3"/>
    <text x="165" y="220" text-anchor="middle" font-size="24" fill="#075985" font-weight="700">阶段 1</text>
    <text x="165" y="255" text-anchor="middle" font-size="22" fill="#075985" font-weight="700">问答助手</text>
    <text x="165" y="300" text-anchor="middle" font-size="16" fill="#0F172A">答疑 / 总结 / 翻译</text>
    <text x="165" y="330" text-anchor="middle" font-size="16" fill="#0F172A">通用能力强</text>
    <text x="165" y="360" text-anchor="middle" font-size="16" fill="#0F172A">但教育闭环弱</text>

    <rect x="280" y="145" width="170" height="305" rx="24" fill="#DBEAFE" stroke="#2563EB" stroke-width="3"/>
    <text x="365" y="195" text-anchor="middle" font-size="24" fill="#1D4ED8" font-weight="700">阶段 2</text>
    <text x="365" y="230" text-anchor="middle" font-size="22" fill="#1D4ED8" font-weight="700">Copilot</text>
    <text x="365" y="275" text-anchor="middle" font-size="16" fill="#0F172A">备课 / 批改 / 提纲</text>
    <text x="365" y="305" text-anchor="middle" font-size="16" fill="#0F172A">单点提效</text>
    <text x="365" y="335" text-anchor="middle" font-size="16" fill="#0F172A">开始形成 ROI</text>

    <rect x="480" y="120" width="170" height="330" rx="24" fill="#DCFCE7" stroke="#16A34A" stroke-width="3"/>
    <text x="565" y="170" text-anchor="middle" font-size="24" fill="#166534" font-weight="700">阶段 3</text>
    <text x="565" y="205" text-anchor="middle" font-size="22" fill="#166534" font-weight="700">Workflow Agent</text>
    <text x="565" y="250" text-anchor="middle" font-size="16" fill="#0F172A">教案→作业→反馈</text>
    <text x="565" y="280" text-anchor="middle" font-size="16" fill="#0F172A">规划→练习→评估</text>
    <text x="565" y="310" text-anchor="middle" font-size="16" fill="#0F172A">能交付过程结果</text>

    <rect x="680" y="95" width="170" height="355" rx="24" fill="#FCE7F3" stroke="#DB2777" stroke-width="3"/>
    <text x="765" y="145" text-anchor="middle" font-size="24" fill="#BE185D" font-weight="700">阶段 4</text>
    <text x="765" y="180" text-anchor="middle" font-size="22" fill="#BE185D" font-weight="700">机构级平台</text>
    <text x="765" y="225" text-anchor="middle" font-size="16" fill="#0F172A">知识库 / 权限 / 审计</text>
    <text x="765" y="255" text-anchor="middle" font-size="16" fill="#0F172A">评测 / 监控 / 安全</text>
    <text x="765" y="285" text-anchor="middle" font-size="16" fill="#0F172A">形成长期护城河</text>
  </g>
  <g stroke="#94A3B8" stroke-width="3" fill="none">
    <path d="M250 300 L280 300"/>
    <path d="M450 300 L480 300"/>
    <path d="M650 300 L680 300"/>
  </g>
  <g fill="#94A3B8">
    <polygon points="276,292 292,300 276,308"/>
    <polygon points="476,292 492,300 476,308"/>
    <polygon points="676,292 692,300 676,308"/>
  </g>
  <rect x="56" y="528" width="788" height="52" rx="14" fill="#F3F4F6"/>
  <text x="74" y="560" font-size="18" font-family="Arial, Microsoft YaHei" fill="#374151" font-weight="700">商业含义：教育赛道真正可持续的价值，通常沉淀在阶段 3–4，而不是只停留在聊天入口。</text>
</svg>'''

svgs['governance'] = '''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="620" viewBox="0 0 900 620">
  <rect width="900" height="620" rx="28" fill="#F9FAFB"/>
  <text x="56" y="62" font-size="30" font-family="Arial, Microsoft YaHei" fill="#0F172A" font-weight="700">合规护栏正在形成：教育 Agent 的监管要求高于通用 AI</text>
  <text x="56" y="98" font-size="16" font-family="Arial, Microsoft YaHei" fill="#64748B">主要依据：UNESCO AI Ethics Recommendation 与 GenAI in Education Guidance</text>
  <g font-family="Arial, Microsoft YaHei">
    <rect x="60" y="150" width="180" height="140" rx="24" fill="#EFF6FF" stroke="#2563EB" stroke-width="3"/>
    <text x="150" y="205" text-anchor="middle" font-size="40" font-weight="700" fill="#1D4ED8">194</text>
    <text x="150" y="240" text-anchor="middle" font-size="20" fill="#1E3A8A">成员国适用</text>
    <text x="150" y="268" text-anchor="middle" font-size="14" fill="#475569">UNESCO 2021 AI伦理建议</text>

    <rect x="260" y="150" width="180" height="140" rx="24" fill="#F0FDF4" stroke="#16A34A" stroke-width="3"/>
    <text x="350" y="205" text-anchor="middle" font-size="40" font-weight="700" fill="#15803D">4</text>
    <text x="350" y="240" text-anchor="middle" font-size="20" fill="#166534">核心价值</text>
    <text x="350" y="268" text-anchor="middle" font-size="14" fill="#475569">人权、包容、公正、可持续</text>

    <rect x="460" y="150" width="180" height="140" rx="24" fill="#FFF7ED" stroke="#EA580C" stroke-width="3"/>
    <text x="550" y="205" text-anchor="middle" font-size="40" font-weight="700" fill="#C2410C">10</text>
    <text x="550" y="240" text-anchor="middle" font-size="20" fill="#9A3412">伦理原则</text>
    <text x="550" y="268" text-anchor="middle" font-size="14" fill="#475569">透明、问责、隐私、人类监督等</text>

    <rect x="660" y="150" width="180" height="140" rx="24" fill="#FDF2F8" stroke="#DB2777" stroke-width="3"/>
    <text x="750" y="205" text-anchor="middle" font-size="40" font-weight="700" fill="#BE185D">11</text>
    <text x="750" y="240" text-anchor="middle" font-size="20" fill="#9D174D">政策行动域</text>
    <text x="750" y="268" text-anchor="middle" font-size="14" fill="#475569">覆盖教育、数据治理、环境等</text>
  </g>
  <g font-family="Arial, Microsoft YaHei" font-size="18" fill="#334155">
    <text x="78" y="372">教育场景尤其需要关注：</text>
    <text x="98" y="410">• 数据隐私与未成年人保护</text>
    <text x="98" y="444">• 年龄适配与内容安全</text>
    <text x="98" y="478">• 人类监督、可解释、可审计</text>
    <text x="98" y="512">• 偏见、公平性与版权风险</text>
  </g>
  <rect x="450" y="350" width="380" height="180" rx="22" fill="#EEF2FF" stroke="#6366F1" stroke-width="2.5"/>
  <text x="472" y="390" font-size="20" font-family="Arial, Microsoft YaHei" fill="#3730A3" font-weight="700">对商业化的直接影响</text>
  <text x="472" y="430" font-size="17" font-family="Arial, Microsoft YaHei" fill="#334155">1. 校方采购更看重安全与可控，而不只看模型炫技</text>
  <text x="472" y="462" font-size="17" font-family="Arial, Microsoft YaHei" fill="#334155">2. 机构级权限、日志、知识库会成为采购门槛</text>
  <text x="472" y="494" font-size="17" font-family="Arial, Microsoft YaHei" fill="#334155">3. 合规能力会推动市场向平台型玩家集中</text>
</svg>'''

out = Path('D:/项目个人/2026Q1季度/开源项目/openClaw开源衍生/go-rabbit/artifacts/education_agent_chart_uris.json')
out.write_text(json.dumps({k: uri(v) for k, v in svgs.items()}, ensure_ascii=False, indent=2), encoding='utf-8')
print(out)
