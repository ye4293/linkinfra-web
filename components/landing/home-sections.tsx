'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BrandMark } from '@/components/brand-logo';
import {
  ArrowUpRight,
  Check,
  Copy,
  Terminal,
  KeyRound,
  ShieldCheck
} from 'lucide-react';
import { useLocale } from '@/components/providers/locale-provider';
import { useSystemConfig } from '@/hooks/use-system-config';
import { docsHref } from '@/lib/public-navigation';
import s from './home.module.css';
import { ProviderLogoMark } from '@/sections/model-plaza/components/provider-logo';

function CodeLine({ line }: { line: string }) {
  return (
    <span>
      {line
        .split(/("[^"]*"|\b(?:import|from|const|await|curl|print)\b)/g)
        .map((part, index) =>
          index % 2 === 0 ? (
            part
          ) : (
            <span
              key={index}
              className={part.startsWith('"') ? s.string : s.keyword}
            >
              {part}
            </span>
          )
        )}
    </span>
  );
}

export function HomeSections({ sampleModel }: { sampleModel: string }) {
  const { lang } = useLocale();
  const c = (cn: string, en: string) => (lang === 'zh' ? cn : en);
  const { serverAddress } = useSystemConfig();
  const [codeTab, setCodeTab] = useState('Python');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const apiBase = `${(serverAddress || 'https://api.linkinfra.ai')
    .replace(/\/+$/, '')
    .replace(/\/v1$/, '')}/v1`;
  const snippets: Record<string, string> = {
    Python: `from openai import OpenAI\nimport os\n\nclient = OpenAI(\n    api_key=os.environ["LINKINFRA_API_KEY"],\n    base_url="${apiBase}"\n)\n\nresponse = client.chat.completions.create(\n    model="${sampleModel}",\n    messages=[{"role": "user", "content": "Hello, world!"}]\n)\n\nprint(response.choices[0].message.content)`,
    'Node.js': `import OpenAI from "openai";\n\nconst client = new OpenAI({\n  apiKey: process.env.LINKINFRA_API_KEY,\n  baseURL: "${apiBase}"\n});\n\nconst response = await client.chat.completions.create({\n  model: "${sampleModel}",\n  messages: [{ role: "user", content: "Hello, world!" }]\n});\n\nconsole.log(response.choices[0].message.content);`,
    cURL: `curl "${apiBase}/chat/completions" \\\n  -H "Authorization: Bearer $LINKINFRA_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "model": "${sampleModel}",\n    "messages": [\n      {"role": "user", "content": "Hello, world!"}\n    ]\n  }'`
  };
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(snippets[codeTab]);
      setCopied(true);
      setCopyError(false);
    } catch {
      setCopyError(true);
    }
  }

  return (
    <section id="developers" className={s.developerSection}>
      <div className={`${s.container} ${s.developerGrid}`}>
        <div className={s.developerCopy}>
          <span className={s.sectionKicker}>
            {c('开发者接入', 'For developers')}
          </span>
          <h2>{c('发起第一次 API 调用', 'Make your first API call')}</h2>
          <p>
            {c(
              '沿用 OpenAI SDK，配置 API 地址、密钥和模型即可开始。',
              'Use the OpenAI SDK with your API key, endpoint, and a model ID from the catalog.'
            )}
          </p>
          <ol className={s.steps}>
            <li>
              <span>01</span>
              <div>
                <strong>{c('创建你的 API Key', 'Create your API key')}</strong>
                <p>
                  {c(
                    '登录控制台，在令牌管理中创建密钥。',
                    'Sign in and create a key in token management.'
                  )}
                </p>
              </div>
            </li>
            <li>
              <span>02</span>
              <div>
                <strong>
                  {c('配置环境变量和模型', 'Configure your environment')}
                </strong>
                <p>
                  {c(
                    '设置环境变量 LINKINFRA_API_KEY，填入目录中的模型 ID。',
                    'Set LINKINFRA_API_KEY and choose a model ID from the catalog.'
                  )}
                </p>
              </div>
            </li>
            <li>
              <span>03</span>
              <div>
                <strong>{c('运行示例', 'Run the example')}</strong>
                <p>
                  {c(
                    '安装 SDK，运行示例，在控制台查看调用记录。',
                    'Install the SDK, run the example, and inspect your request logs.'
                  )}
                </p>
              </div>
            </li>
          </ol>
          <div className={s.developerActions}>
            <Link href={docsHref()} className={s.primary}>
              {c('阅读接入文档', 'Read the docs')}
              <ArrowUpRight size={16} />
            </Link>
            <Link href="/getting-started" className={s.textLink}>
              {c('新手指引', 'Setup guide')}
              <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
        <div className={s.codeWindow}>
          <div className={s.codeTabs}>
            <div aria-label={c('示例语言', 'Example language')}>
              {Object.keys(snippets).map((tab) => (
                <button
                  key={tab}
                  onClick={() => {
                    setCodeTab(tab);
                    setCopied(false);
                    setCopyError(false);
                  }}
                  className={codeTab === tab ? s.activeCode : ''}
                  aria-pressed={codeTab === tab}
                >
                  {tab}
                </button>
              ))}
            </div>
            <button
              className={s.copyButton}
              onClick={copyCode}
              aria-label={c('复制代码', 'Copy code')}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? c('已复制', 'Copied') : c('复制', 'Copy')}
            </button>
          </div>
          <div className={s.codeFile}>
            <span className={s.smallDot} />
            {codeTab === 'Python'
              ? 'quickstart.py'
              : codeTab === 'Node.js'
              ? 'quickstart.mjs'
              : 'terminal.sh'}
            <span>{c('兼容 OpenAI 协议', 'OpenAI-compatible')}</span>
          </div>
          <pre
            className={s.codeBody}
            tabIndex={0}
            aria-label={c('API 接入示例代码', 'API integration example code')}
          >
            <code>
              {snippets[codeTab].split('\n').map((line, i) => (
                <span className={s.codeLine} key={i}>
                  <span aria-hidden="true">{i + 1}</span>
                  <CodeLine line={line || ' '} />
                </span>
              ))}
            </code>
          </pre>
          <div className={s.codeFooter}>
            <Terminal size={13} />
            <code>
              {codeTab === 'Python'
                ? 'pip install openai'
                : codeTab === 'Node.js'
                ? 'npm install openai'
                : c(
                    '在终端运行 · 先设置 API Key 环境变量',
                    'Run in terminal · set your API key environment variable first'
                  )}
            </code>
          </div>
          <span className={s.copyFeedback} role="status">
            {copyError
              ? c(
                  '复制失败，请手动选择代码复制。',
                  'Copy failed. Please select and copy the code manually.'
                )
              : copied
              ? c('代码已复制', 'Code copied')
              : ''}
          </span>
        </div>
      </div>
    </section>
  );
}

export function HomeFeatures() {
  const { lang } = useLocale();
  const c = (cn: string, en: string) => (lang === 'zh' ? cn : en);
  const features = [
    {
      title: c('统一模型接口', 'One model API'),
      text: c(
        '使用统一的 API 地址和密钥，切换模型时只需更换模型 ID。',
        'Keep your endpoint and API key. Change the model ID to try a different model.'
      ),
      href: '/model-plaza',
      action: c('浏览模型', 'Browse models')
    },
    {
      title: c('按量计费', 'Usage-based pricing'),
      text: c(
        '比较输入与输出价格，查看每个模型的计费方式和分组价格。',
        'Compare input, output, and group pricing. Pay for what you use.'
      ),
      href: '/model-plaza',
      action: c('比较价格', 'Compare pricing')
    },
    {
      title: c('用量与调用记录', 'Usage and request logs'),
      text: c(
        '按模型查看用量趋势，结合调用记录排查请求异常。',
        'Track usage by model and check request logs to troubleshoot errors.'
      ),
      href: '/dashboard/statistics',
      action: c('查看用量', 'Explore usage')
    },
    {
      title: c('密钥与额度管理', 'API keys and quotas'),
      text: c(
        '为每个应用创建独立密钥，在控制台分别设置可用额度。',
        'Manage separate keys for your applications and control quotas from one dashboard.'
      ),
      href: '/dashboard/token',
      action: c('管理 API Key', 'Manage API keys')
    }
  ];
  return (
    <section
      id="platform"
      className={s.platform}
      aria-labelledby="platform-heading"
    >
      <div className={s.container}>
        <span className={s.sectionKicker}>{c('平台能力', 'Platform')}</span>
        <h2 id="platform-heading">
          {c('从模型接入到用量管理', 'Manage models, usage, and access')}
        </h2>
        <div className={s.featureGrid}>
          {features.map((feature, index) => (
            <article key={feature.title}>
              <div className={s.featureCopy}>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
                <Link href={feature.href} className={s.textLink}>
                  {feature.action}
                  <ArrowUpRight size={15} />
                </Link>
              </div>
              <div className={s.featureVisual} aria-hidden="true">
                {index === 0 ? (
                  <div className={s.providerDiagram}>
                    <BrandMark />
                    {['Anthropic', 'OpenAI', 'Google', 'DeepSeek'].map(
                      (provider) => (
                        <ProviderLogoMark
                          key={provider}
                          provider={provider}
                          size={22}
                        />
                      )
                    )}
                  </div>
                ) : index === 1 ? (
                  <div className={s.priceDiagram}>
                    <span>
                      INPUT <i />
                    </span>
                    <span>
                      OUTPUT <i />
                    </span>
                    <span>
                      TOKENS <i />
                    </span>
                  </div>
                ) : index === 2 ? (
                  <svg viewBox="0 0 240 80" className={s.monitorDiagram}>
                    <path
                      d="M0 65H240M0 40H240M0 15H240"
                      className={s.chartGrid}
                    />
                    <path
                      d="M0 51H30L42 39L54 49H75L89 20L104 59L116 40H147L164 28L178 42H210L226 32H240"
                      className={s.chartLine}
                    />
                  </svg>
                ) : (
                  <div className={s.keyDiagram}>
                    <KeyRound size={23} />
                    <span>sk-••••••••••••</span>
                    <ShieldCheck size={18} />
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
