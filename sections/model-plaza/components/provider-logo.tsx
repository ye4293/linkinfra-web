import Image from 'next/image';

// SVG 源自 @lobehub/icons-static-svg，已复制到 public/providers/
const logoMap: Record<string, string> = {
  OpenAI: '/providers/openai.svg',
  Anthropic: '/providers/anthropic.svg',
  Google: '/providers/google-color.svg',
  DeepSeek: '/providers/deepseek-color.svg',
  xAI: '/providers/xai.svg',
  Alibaba: '/providers/qwen-color.svg',
  Zhipu: '/providers/chatglm-color.svg',
  Baidu: '/providers/baidu-color.svg',
  Moonshot: '/providers/moonshot.svg',
  Mistral: '/providers/mistral-color.svg',
  Meta: '/providers/meta-color.svg',
  Groq: '/providers/groq.svg',
  Azure: '/providers/azure-color.svg',
  Flux: '/providers/flux.svg',
  MiniMax: '/providers/minimax-color.svg',
  MiMo: '/providers/xiaomimimo.svg'
};

interface ProviderLogoMarkProps {
  provider: string;
  size?: number;
  className?: string;
}

export function ProviderLogoMark({
  provider,
  size = 14,
  className = ''
}: ProviderLogoMarkProps) {
  const base = provider.split('/')[0].trim().toLowerCase();
  const brand =
    Object.keys(logoMap).find((k) => k.toLowerCase() === base) ??
    families[base];
  const src = logoMap[brand];
  const displayName = provider === 'Zhipu' ? 'ZAI' : provider;
  if (!src) {
    return (
      <span
        aria-hidden
        className={`inline-grid shrink-0 place-items-center rounded bg-primary/10 font-bold text-primary ${className}`}
        style={{ width: size, height: size, fontSize: size * 0.7 }}
      >
        {base.charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <Image
      src={src}
      alt={displayName}
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
      unoptimized
    />
  );
}

interface ProviderLogoProps {
  provider: string;
  size?: number;
  showName?: boolean;
  className?: string;
}

export default function ProviderLogo({
  provider,
  size = 14,
  showName = true,
  className = ''
}: ProviderLogoProps) {
  const displayName = provider === 'Zhipu' ? 'ZAI' : provider;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border border-border/60 bg-muted/60 px-1.5 py-0.5 ${className}`}
    >
      <ProviderLogoMark provider={provider} size={size} />
      {showName && (
        <span className="text-[10px] font-medium leading-none text-foreground/80">
          {displayName}
        </span>
      )}
    </span>
  );
}

const families: Record<string, string> = {
  claude: 'Anthropic',
  gpt: 'OpenAI',
  o1: 'OpenAI',
  o3: 'OpenAI',
  o4: 'OpenAI',
  'text-embedding': 'OpenAI',
  tts: 'OpenAI',
  whisper: 'OpenAI',
  dall: 'OpenAI',
  sora: 'OpenAI',
  glm: 'Zhipu',
  chatglm: 'Zhipu',
  gemini: 'Google',
  imagen: 'Google',
  veo: 'Google',
  qwen: 'Alibaba',
  deepseek: 'DeepSeek',
  grok: 'xAI',
  llama: 'Meta',
  kimi: 'Moonshot',
  mistral: 'Mistral'
};

export function ModelLogo({
  name,
  provider
}: {
  name: string;
  provider: string;
}) {
  const id = name.toLowerCase().split('/').pop() || name;
  const family = Object.keys(families).find((k) => id.startsWith(k));
  return (
    <ProviderLogoMark
      provider={family ? families[family] : provider}
      size={22}
      className="mr-1 dark:rounded dark:bg-white"
    />
  );
}
