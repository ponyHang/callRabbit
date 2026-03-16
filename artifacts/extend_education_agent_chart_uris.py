import json
import base64
from pathlib import Path


def uri(svg: str) -> str:
    return 'data:image/svg+xml;base64,' + base64.b64encode(svg.encode('utf-8')).decode('ascii')

path = Path(r'D:/项目个人/2026Q1季度/开源项目/openClaw开源衍生/go-rabbit/artifacts/education_agent_chart_uris.json')
obj = json.loads(path.read_text(encoding='utf-8'))

obj['case_matrix'] = uri('''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="620" viewBox="0 0 900 620">
  <rect width="900" height="620" rx="28" fill="#FAFAF9"/>
  <text x="56" y="60" font-size="30" font-family="Arial, Microsoft YaHei" font-weight="700" fill="#111827">代表案例矩阵：教育 Agent 的产品方向已经开始分化</text>
  <text x="56" y="96" font-size="16" font-family="Arial, Microsoft YaHei" fill="#6B7280">口径：用于行业研究展示，不是穷尽名单；强调“产品方向 + 商业逻辑”</text>

  <rect x="56" y="130" width="788" height="60" rx="14" fill="#E5E7EB"/>
  <text x="94" y="168" font-size="18" font-family="Arial, Microsoft YaHei" font-weight="700" fill="#374151">案例</text>
  <text x="250" y="168" font-size="18" font-family="Arial, Microsoft YaHei" font-weight="700" fill="#374151">主要定位</text>
  <text x="450" y="168" font-size="18" font-family="Arial, Microsoft YaHei" font-weight="700" fill="#374151">典型功能</text>
  <text x="650" y="168" font-size="18" font-family="Arial, Microsoft YaHei" font-weight="700" fill="#374151">商业启示</text>

  <g font-family="Arial, Microsoft YaHei" font-size="16" fill="#111827">
    <rect x="56" y="198" width="788" height="90" rx="14" fill="#EFF6FF"/>
    <text x="94" y="235" font-weight="700" fill="#1D4ED8">Khanmigo</text>
    <text x="250" y="235">学习导师 + 教师助手</text>
    <text x="450" y="224">苏格拉底式提问、课堂内辅导、</text>
    <text x="450" y="248">教案/exit ticket/学情支持</text>
    <text x="650" y="224">强调“不直接给答案”，</text>
    <text x="650" y="248">更接近教育 Agent 正统路径</text>

    <rect x="56" y="298" width="788" height="90" rx="14" fill="#ECFDF5"/>
    <text x="94" y="335" font-weight="700" fill="#15803D">Duolingo Max</text>
    <text x="250" y="335">语言学习陪练 Agent</text>
    <text x="450" y="324">Roleplay、Video Call、</text>
    <text x="450" y="348">个性化反馈与复盘</text>
    <text x="650" y="324">高频 B2C 订阅可行，</text>
    <text x="650" y="348">但要求强交互与持续内容运营</text>

    <rect x="56" y="398" width="788" height="90" rx="14" fill="#FFF7ED"/>
    <text x="94" y="435" font-weight="700" fill="#C2410C">学校/机构服务 Agent</text>
    <text x="250" y="435">校务服务与教务问答</text>
    <text x="450" y="424">招生咨询、服务台、知识库问答、</text>
    <text x="450" y="448">流程自动化</text>
    <text x="650" y="424">更容易形成项目预算，</text>
    <text x="650" y="448">但需要权限、审计与本地部署</text>

    <rect x="56" y="498" width="788" height="90" rx="14" fill="#F5F3FF"/>
    <text x="94" y="535" font-weight="700" fill="#7C3AED">本地化学习 Agent</text>
    <text x="250" y="535">课程/考试对齐型辅导</text>
    <text x="450" y="524">作业陪练、错题追踪、</text>
    <text x="450" y="548">考试路径规划</text>
    <text x="650" y="524">真正壁垒在课程适配、</text>
    <text x="650" y="548">效果验证与家长信任</text>
  </g>
</svg>''')

obj['value_chain'] = uri('''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="620" viewBox="0 0 900 620">
  <rect width="900" height="620" rx="28" fill="#F8FAFC"/>
  <text x="56" y="60" font-size="30" font-family="Arial, Microsoft YaHei" font-weight="700" fill="#0F172A">教育 Agent 产业价值链：竞争不只发生在应用层</text>
  <text x="56" y="96" font-size="16" font-family="Arial, Microsoft YaHei" fill="#64748B">研究判断：短期看应用切口，中期看平台能力，长期看制度与数据壁垒</text>

  <g font-family="Arial, Microsoft YaHei">
    <rect x="84" y="148" width="180" height="320" rx="24" fill="#DBEAFE" stroke="#2563EB" stroke-width="3"/>
    <text x="174" y="198" text-anchor="middle" font-size="24" font-weight="700" fill="#1D4ED8">底层模型层</text>
    <text x="174" y="244" text-anchor="middle" font-size="16" fill="#0F172A">通用大模型</text>
    <text x="174" y="274" text-anchor="middle" font-size="16" fill="#0F172A">多模态能力</text>
    <text x="174" y="304" text-anchor="middle" font-size="16" fill="#0F172A">语音/视频/推理</text>
    <text x="174" y="350" text-anchor="middle" font-size="14" fill="#475569">决定上限</text>
    <text x="174" y="374" text-anchor="middle" font-size="14" fill="#475569">但难形成教育专属壁垒</text>

    <rect x="286" y="128" width="180" height="340" rx="24" fill="#E0F2FE" stroke="#0891B2" stroke-width="3"/>
    <text x="376" y="178" text-anchor="middle" font-size="24" font-weight="700" fill="#0F766E">平台工具层</text>
    <text x="376" y="224" text-anchor="middle" font-size="16" fill="#0F172A">知识库 / RAG</text>
    <text x="376" y="254" text-anchor="middle" font-size="16" fill="#0F172A">工作流编排</text>
    <text x="376" y="284" text-anchor="middle" font-size="16" fill="#0F172A">权限 / 审计 / 评测</text>
    <text x="376" y="314" text-anchor="middle" font-size="16" fill="#0F172A">安全与监控</text>
    <text x="376" y="360" text-anchor="middle" font-size="14" fill="#475569">决定能否进入机构采购</text>
    <text x="376" y="384" text-anchor="middle" font-size="14" fill="#475569">是中期关键壁垒</text>

    <rect x="488" y="108" width="180" height="360" rx="24" fill="#DCFCE7" stroke="#16A34A" stroke-width="3"/>
    <text x="578" y="158" text-anchor="middle" font-size="24" font-weight="700" fill="#166534">教育应用层</text>
    <text x="578" y="204" text-anchor="middle" font-size="16" fill="#0F172A">学生 Tutor Agent</text>
    <text x="578" y="234" text-anchor="middle" font-size="16" fill="#0F172A">教师 Copilot</text>
    <text x="578" y="264" text-anchor="middle" font-size="16" fill="#0F172A">校务 Service Agent</text>
    <text x="578" y="294" text-anchor="middle" font-size="16" fill="#0F172A">考试/课程对齐助手</text>
    <text x="578" y="340" text-anchor="middle" font-size="14" fill="#475569">决定用户体验与场景价值</text>
    <text x="578" y="364" text-anchor="middle" font-size="14" fill="#475569">是最先起量的层</text>

    <rect x="690" y="148" width="130" height="320" rx="24" fill="#FEF3C7" stroke="#D97706" stroke-width="3"/>
    <text x="755" y="198" text-anchor="middle" font-size="24" font-weight="700" fill="#92400E">分发采购层</text>
    <text x="755" y="244" text-anchor="middle" font-size="16" fill="#0F172A">学校</text>
    <text x="755" y="274" text-anchor="middle" font-size="16" fill="#0F172A">学区</text>
    <text x="755" y="304" text-anchor="middle" font-size="16" fill="#0F172A">家长</text>
    <text x="755" y="334" text-anchor="middle" font-size="16" fill="#0F172A">机构</text>
    <text x="755" y="380" text-anchor="middle" font-size="14" fill="#475569">决定增长速度</text>
  </g>

  <g stroke="#94A3B8" stroke-width="3" fill="none">
    <path d="M264 308 L286 308"/>
    <path d="M466 308 L488 308"/>
    <path d="M668 308 L690 308"/>
  </g>
  <g fill="#94A3B8">
    <polygon points="282,300 296,308 282,316"/>
    <polygon points="484,300 498,308 484,316"/>
    <polygon points="686,300 700,308 686,316"/>
  </g>

  <rect x="56" y="520" width="788" height="48" rx="14" fill="#E2E8F0"/>
  <text x="74" y="550" font-size="18" font-family="Arial, Microsoft YaHei" font-weight="700" fill="#334155">核心判断：教育 Agent 的长期竞争，不是“谁模型最好”，而是“谁最懂教育场景、最能进机构、最能交付结果”。</text>
</svg>''')

path.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding='utf-8')
print(path)
