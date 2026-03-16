from pathlib import Path

path = Path(r'D:\项目个人\2026Q1季度\开源项目\openClaw开源衍生\go-rabbit\go-rabbit-dev-tasks.html')
text = path.read_text(encoding='utf-8')

replacements = [
    (
        '      <div class="chip"><span class="dot"></span> 本次已按你的“统一任务清单”更新</div>',
        '      <div class="chip"><span class="dot"></span> 本次已按你的最新需求补齐任务登记</div>'
    ),
    (
        '            <div class="value">4</div>\n            <div class="sub">能力建设</div>',
        '            <div class="value">8</div>\n            <div class="sub">能力建设</div>',
        1
    ),
    (
        '            <div class="value">4</div>\n            <div class="sub">风格与交互统一</div>\n          </div>\n          <div class="stat">\n            <div class="label">更新时间</div>\n            <div class="value" style="font-size:18px;">2026-03-07</div>\n            <div class="sub">自动同步</div>\n          </div>',
        '            <div class="value">5</div>\n            <div class="sub">风格与交互统一</div>\n          </div>\n          <div class="stat">\n            <div class="label">基座扩充</div>\n            <div class="value">1</div>\n            <div class="sub">系统健康与自愈</div>\n          </div>\n          <div class="stat">\n            <div class="label">更新时间</div>\n            <div class="value" style="font-size:18px;">2026-03-09</div>\n            <div class="sub">自动同步</div>\n          </div>'
    ),
    (
        '        <ul class="focus-list">\n          <li>先修技能 / 智能体安装失败</li>\n          <li>重做工作流编排体验</li>\n          <li>打通机器人多模态推送与对话</li>\n          <li>补齐资源存储路径、时间展示配置与系统控件统一</li>\n        </ul>',
        '        <ul class="focus-list">\n          <li>先修技能 / 智能体安装失败与环境依赖自愈</li>\n          <li>重做工作流编排体验</li>\n          <li>打通机器人多模态推送与对话</li>\n          <li>修复聊天文件上传识别失败并支持拖拽上传</li>\n          <li>修复全局 ?? / 乱码，统一可读文本渲染</li>\n          <li>打通生图模型配置、图片回显与下拉列表滚动体验</li>\n        </ul>'
    ),
    (
        '          <div class="subtitle">当前有效任务已按你最新同步的统一口径重整。用于跟踪核心 Bug、能力迭代与 UI 改造方向。</div>',
        '          <div class="subtitle">当前有效任务已按你最新同步的统一口径重整，并纳入聊天上传、乱码修复、生图模型绑定、图片回显、下拉滚动和环境依赖自愈需求。</div>'
    ),
    (
        '        <p><strong>当前总目标：</strong>围绕 GoRabbit 的 <strong>安装可用性</strong>、<strong>工作流能力</strong>、<strong>机器人通信能力</strong>、<strong>24 小时后台工作</strong>、<strong>自主学习与自愈</strong>、<strong>资源统一存储</strong>、<strong>时间展示配置</strong>、<strong>桌面端自适应 UI</strong>、<strong>系统控件与品牌统一</strong> 进行收敛推进。</p>',
        '        <p><strong>当前总目标：</strong>围绕 GoRabbit 的 <strong>安装可用性</strong>、<strong>工作流能力</strong>、<strong>机器人通信能力</strong>、<strong>24 小时后台工作</strong>、<strong>自主学习与自愈</strong>、<strong>资源统一存储</strong>、<strong>时间展示配置</strong>、<strong>聊天上传与拖拽</strong>、<strong>全局文本可读性</strong>、<strong>生图模型与图片回显</strong>、<strong>桌面端自适应 UI</strong>、<strong>系统控件与品牌统一</strong>、<strong>环境依赖一键修复</strong> 进行收敛推进。</p>'
    ),
    (
        '          <h2>二、功能迭代</h2>\n          <span class="status open">4 项待做</span>',
        '          <h2>二、功能迭代</h2>\n          <span class="status open">8 项待做</span>'
    ),
    (
        '          <h2>三、UI 迭代</h2>\n          <span class="status open">4 项待做</span>',
        '          <h2>三、UI 迭代</h2>\n          <span class="status open">5 项待做</span>'
    ),
    (
        '          <h2>四、维护说明</h2>',
        '          <h2>五、维护说明</h2>'
    ),
    (
        '            <ul>\n              <li>本次已合并新增 2 条功能迭代：资源存储路径配置、时间风格配置。</li>\n              <li>“输入框、下拉框样式重做”已合并细化到 U3，避免重复建项。</li>\n              <li>当前文件路径：<code>D:\\项目个人\\2026Q1季度\\开源项目\\openClaw开源衍生\\go-rabbit\\go-rabbit-dev-tasks.html</code></li>\n              <li>本地预览地址：<code>http://127.0.0.1:5502/go-rabbit-dev-tasks.html</code></li>\n              <li>后续你继续同步“已完成 / 已修复 / 新增任务”，我会直接覆盖这份 HTML。</li>\n            </ul>',
        '            <ul>\n              <li>本次新增 4 条功能迭代：F5 聊天上传识别增强与拖拽上传、F6 全局 ?? / 乱码修复、F7 生图走设置模型、F8 生图图片回显增强。</li>\n              <li>本次新增 1 条 UI 迭代：U5 下拉框列表最大高度与滚动条。</li>\n              <li>本次新增 1 条基座扩充：G1 环境依赖异常一键修复。</li>\n              <li>“输入框、下拉框样式重做”继续归并到 U3；U5 作为下拉列表体验细化项单列跟踪。</li>\n              <li>当前文件路径：<code>D:\\项目个人\\2026Q1季度\\开源项目\\openClaw开源衍生\\go-rabbit\\go-rabbit-dev-tasks.html</code></li>\n              <li>本地预览地址：<code>http://127.0.0.1:5502/go-rabbit-dev-tasks.html</code></li>\n              <li>后续你继续同步“已完成 / 已修复 / 新增任务”，我会直接覆盖这份 HTML。</li>\n            </ul>'
    ),
]

for item in replacements:
    if len(item) == 2:
        old, new = item
        if old not in text:
            raise RuntimeError(f'未找到替换片段: {old[:80]}')
        text = text.replace(old, new, 1)
    else:
        old, new, count = item
        if old not in text:
            raise RuntimeError(f'未找到替换片段: {old[:80]}')
        text = text.replace(old, new, count)

function_marker = '''              <tr>
                <td>F4</td>
                <td>设置 / 时间展示</td>
                <td>在设置中添加时间配置，支持主流时间钟风格展示</td>
                <td><span class="status open">新增</span></td>
                <td>在设置页新增时间相关配置，支持主流时间展示风格切换，例如数字时钟、翻页时钟、极简时钟、卡片时钟等；同时可考虑 12/24 小时制、秒针显示、日期联动、主题适配等选项，确保桌面展示与产品整体风格统一。</td>
              </tr>
            </tbody>'''
function_insert = '''              <tr>
                <td>F4</td>
                <td>设置 / 时间展示</td>
                <td>在设置中添加时间配置，支持主流时间钟风格展示</td>
                <td><span class="status open">新增</span></td>
                <td>在设置页新增时间相关配置，支持主流时间展示风格切换，例如数字时钟、翻页时钟、极简时钟、卡片时钟等；同时可考虑 12/24 小时制、秒针显示、日期联动、主题适配等选项，确保桌面展示与产品整体风格统一。</td>
              </tr>
              <tr>
                <td>F5</td>
                <td>聊天 / 文件上传</td>
                <td>上传文件识别增强，并支持直接拖拽文件到聊天窗口上传</td>
                <td><span class="status open">新增</span></td>
                <td>修复聊天中上传文件后偶发识别不出来的问题，统一排查解析链路、类型判断、编码处理、OCR / 文本提取与错误提示；同时支持把文件直接拖拽到聊天窗口或输入区域完成上传。</td>
              </tr>
              <tr>
                <td>F6</td>
                <td>全局文本 / 编码渲染</td>
                <td>整个系统中的 ?? / 乱码统一转成正常可读内容</td>
                <td><span class="status open">新增</span></td>
                <td>对聊天记录、设置页、日志、提示语、知识库预览、工作流节点说明等全链路排查编码、字体回退、Unicode 解码、转义字符处理与异常兜底，确保界面始终显示正常可读文本。</td>
              </tr>
              <tr>
                <td>F7</td>
                <td>Chat / 生图调用</td>
                <td>Chat 中涉及生图时，优先走设置里配置的默认模型</td>
                <td><span class="status open">新增</span></td>
                <td>当用户在聊天中触发生图相关能力时，优先读取设置里的默认模型配置进行调用；若未配置则再按安全默认值兜底，并在日志中记录本次模型来源。</td>
              </tr>
              <tr>
                <td>F8</td>
                <td>Chat / 图片回显</td>
                <td>生图返回图片在聊天中可回显、可折叠，并兼容多种图片格式</td>
                <td><span class="status open">新增</span></td>
                <td>当聊天中返回生图结果时，要把对应图片数据正常打印并回显到消息区域；内容过多时支持折叠 / 展开，同时兼容 PNG、JPEG、WebP、AVIF、SVG、base64、文件路径等多种图片来源与格式。</td>
              </tr>
            </tbody>'''
if function_marker not in text:
    raise RuntimeError('未找到功能迭代表格插入点')
text = text.replace(function_marker, function_insert, 1)

ui_marker = '''              <tr>
                <td>U4</td>
                <td>Chat 品牌元素</td>
                <td>Chat 中的图标 Logo 统一采用 GoRabbitLogo</td>
                <td><span class="status open">新增</span></td>
                <td>聊天场景中的品牌图标、头像、机器人标识统一更换为 GoRabbitLogo，确保产品视觉识别一致性，避免图标混乱。</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>'''
ui_insert = '''              <tr>
                <td>U4</td>
                <td>Chat 品牌元素</td>
                <td>Chat 中的图标 Logo 统一采用 GoRabbitLogo</td>
                <td><span class="status open">新增</span></td>
                <td>聊天场景中的品牌图标、头像、机器人标识统一更换为 GoRabbitLogo，确保产品视觉识别一致性，避免图标混乱。</td>
              </tr>
              <tr>
                <td>U5</td>
                <td>下拉框列表体验</td>
                <td>所有下拉框的列表设定最大高度，超出后显示滚动条</td>
                <td><span class="status open">新增</span></td>
                <td>统一为下拉列表弹层设置最大高度，内容过多时直接出现滚动条，确保所有数据都能被看到；同时兼顾深色 / 浅色主题、滚动条样式一致性与小窗口场景下的可用性。</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <h2>四、基座扩充</h2>
          <span class="status open">1 项待做</span>
        </div>
        <div class="section-body">
          <table>
            <thead>
              <tr>
                <th style="width:56px;">ID</th>
                <th style="width:160px;">模块</th>
                <th>能力项</th>
                <th style="width:120px;">状态</th>
                <th>需求说明</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>G1</td>
                <td>系统健康 / 环境依赖</td>
                <td>检测出环境依赖问题后，支持点击修复并为 GoRabbit 自动安装缺失依赖</td>
                <td><span class="status open">新增</span></td>
                <td>当检测出运行环境、依赖或系统工具缺失时，提供一键修复入口；在用户确认后自动执行对应修复和安装流程，让 GoRabbit 能自行补齐缺失依赖并恢复可用状态，同时保留失败原因与执行日志。</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>'''
if ui_marker not in text:
    raise RuntimeError('未找到 UI 迭代表格插入点')
text = text.replace(ui_marker, ui_insert, 1)

path.write_text(text, encoding='utf-8')
print('OK')
