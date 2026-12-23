'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Cable,
  Check,
  Layers3,
  Loader2,
  Network,
  Radio,
  Route,
  Settings2,
  ShieldCheck
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import ChannelModelPicker from './channel-model-picker';
import { useParams, useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { FileUploader } from '@/components/file-uploader';
import { Channel } from '@/lib/types/channel';
import { isChannelProxy } from '@/lib/channel-proxy';
import { useLocale } from '@/components/providers/locale-provider';
import {
  BILLING_TAG_INPUT_PATTERN,
  BILLING_TAG_MAX_LENGTH
} from '@/lib/billing-tags';
import request from '@/app/lib/clientFetch';
import JSONEditor from '@/components/json-editor';
import { ModelSelectModal } from './model-select-modal';

const classificationName = z
  .string()
  .trim()
  .refine(
    (name) =>
      new TextEncoder().encode(name.toLowerCase()).length <= 64 &&
      !name.includes('/'),
    '名称最多 64 字节，不能包含斜线。'
  )
  .optional();

const createFormSchema = (zh: boolean) =>
  z
    .object({
      type: z.string().min(1, {
        message: zh ? '请选择渠道类型' : 'Type is required.'
      }),
      name: z.string().min(1, {
        message: zh ? '请填写渠道名称' : 'Name is required.'
      }),
      groups: z.array(z.string()).min(1, {
        message: zh ? '请至少选择一个分组' : 'Please select at least one group.'
      }),
      key: z.string().optional(),
      // 新增批量创建相关字段
      batch_create: z.boolean().default(false),
      aggregate_mode: z.boolean().default(false),
      batch_keys: z.string().optional(),
      // 多密钥配置选项
      key_selection_mode: z.number().default(1), // 0=轮询, 1=随机
      batch_import_mode: z.number().default(1), // 0=覆盖, 1=追加
      // Vertex AI 配置选项（移除，直接同时支持手动输入和文件上传）
      // key: z.string().superRefine((val, ctx) => {
      //   const type = (ctx.path[0] === 'type') ? ctx.path[0] : '';
      //   if (type !== '33' && type !== '42' && !val) {
      //     ctx.addIssue({
      //       code: z.ZodIssueCode.custom,
      //       message: 'Key is required for this channel type.'
      //     });
      //   }
      // }),

      base_url: z.string().optional(),
      proxy: z
        .string()
        .trim()
        .refine(
          isChannelProxy,
          zh
            ? '请填写有效的代理地址，不能包含路径、查询参数或片段。'
            : 'Enter a valid proxy URL without a path, query or fragment.'
        ),
      other: z.string().optional(),
      region: z.string().optional(),
      provider_group: classificationName,
      source: classificationName,
      provider: z.string().trim().max(128).optional(),
      // 计费标签：只用于用户折扣和消耗统计，不参与选渠与重试
      billing_tag: z
        .string()
        .trim()
        .max(BILLING_TAG_MAX_LENGTH, {
          message: `Billing tag cannot exceed ${BILLING_TAG_MAX_LENGTH} characters.`
        })
        .regex(BILLING_TAG_INPUT_PATTERN, {
          message:
            "Billing tag may only contain letters, digits, '.', '_' and '-'."
        })
        .optional(),
      ak: z.string().optional(),
      sk: z.string().optional(),
      vertex_ai_project_id: z.string().optional(),
      vertex_ai_adc: z.string().optional(),
      google_storage: z.string().optional(),
      // Vertex AI 新增配置
      vertex_key_type: z.enum(['json', 'api_key']).optional(), // 密钥格式
      vertex_model_region: z.string().optional(), // 模型专用区域 JSON
      // AWS Bedrock 密钥格式
      aws_key_type: z.string().optional(), // ak_sk 或 api_key，空则自动识别
      user_id: z.string().optional(),
      model_mapping: z.string().optional(),
      header_override: z.string().optional(), // 自定义请求头覆盖
      models: z.array(z.string(), {
        required_error: zh
          ? '请至少选择一个模型'
          : 'Please select at least one model.'
      }),
      customModelName: z.string().optional(),
      priority: z
        .number()
        .min(0, {
          message: 'Priority must be 0 or greater.'
        })
        .optional(),
      weight: z
        .number()
        .min(0, {
          message: 'Weight must be 0 or greater.'
        })
        .optional(),
      discount: z
        .number()
        .min(0.01, {
          message: 'Discount multiplier must be greater than 0.'
        })
        .max(1, {
          message: 'Discount multiplier cannot exceed 1.'
        })
        .optional(),
      auto_disabled: z.boolean().default(true),
      auto_enabled: z.boolean().default(true),
      // 测试模型：指定自动测试渠道时使用的模型名
      test_model: z.string().optional(),
      // 支持 Token 计数功能（Anthropic、AWS Claude 和 Vercel）
      support_count_tokens: z.boolean().default(false),
      // Beta 过滤模式（Anthropic、AWS Claude、Vertex AI 和 Vercel）
      beta_filter_mode: z.string().optional()

      // company: z.string().min(1, {
      //   message: 'Company name is required.'
      // }),
      // gender: z.enum(['male', 'female', 'other'], {
      //   required_error: 'Please select a gender.'
      // })
    })
    .refine((values) => !values.source || !!values.provider_group, {
      path: ['provider_group'],
      message: zh
        ? '填写子来源时，请同时填写供应商大类。'
        : 'A source requires a provider group.'
    });

interface ModelOption {
  id: string;
  // 添加其他可能的字段
}

interface ModelTypesOption {
  key: string;
  value: string;
  text: string;
  base_url?: string;
}

// 使用 Omit 来从 Channel 接口中排除 type 字段，然后重新定义它。这样可以避免类型冲突。
interface ParamsOption extends Omit<Channel, 'type'> {
  type: number | string;
  group?: string;
  groups?: string[];
  models?: string;
  priority?: number;
  weight?: number;
  batch_create?: boolean;
  batch_keys?: string;
  auto_disabled?: boolean;
  auto_enabled?: boolean;
  test_model?: string;
  aggregate_mode?: boolean;
  key_selection_mode?: number;
  batch_import_mode?: number;
}

const routingFields = [
  'priority',
  'weight',
  'auto_disabled',
  'auto_enabled',
  'test_model',
  'discount',
  'billing_tag',
  'support_count_tokens',
  'beta_filter_mode'
];
const modelFields = [
  'models',
  'customModelName',
  'model_mapping',
  'header_override'
];
const columnLayout =
  'grid items-start gap-5 grid-cols-[repeat(auto-fit,minmax(min(100%,23rem),1fr))]';
const sectionClass =
  'min-w-0 space-y-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6 [&_p]:text-[13px] [&_p]:leading-5';
const headingClass =
  'flex items-center gap-2 border-b pb-4 text-base font-semibold [&_svg]:size-[18px] [&_svg]:text-primary';

function fieldTab(name: string) {
  return routingFields.includes(name)
    ? 'routing'
    : modelFields.includes(name)
    ? 'models'
    : 'basic';
}

export default function ChannelForm() {
  const [tab, setTab] = useState('basic');
  const formRef = useRef<HTMLFormElement>(null);

  function revealError(field: string) {
    setTab(fieldTab(field));
    requestAnimationFrame(() => {
      const control = formRef.current?.querySelector<HTMLElement>(
        '[data-state="active"][role="tabpanel"] [aria-invalid="true"]'
      );
      control?.scrollIntoView({ block: 'center' });
      control?.focus({ preventScroll: true });
    });
  }

  const router = useRouter();
  const { channelId } = useParams();
  const { t, lang } = useLocale();
  const zh = lang === 'zh';
  const formSchema = React.useMemo(() => createFormSchema(zh), [zh]);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    shouldFocusError: false,
    defaultValues: {
      type: '',
      name: '',
      groups: [],
      key: '',
      batch_create: false,
      aggregate_mode: false,
      batch_keys: undefined,
      key_selection_mode: 1,
      batch_import_mode: 1,
      base_url: '',
      proxy: '',
      other: undefined,
      region: undefined,
      ak: undefined,
      sk: undefined,
      vertex_ai_project_id: undefined,
      vertex_ai_adc: undefined,
      google_storage: undefined,
      vertex_key_type: 'json',
      vertex_model_region: undefined,
      aws_key_type: undefined,
      user_id: undefined,
      model_mapping: '',
      header_override: '',
      models: undefined,
      customModelName: '',
      priority: 0,
      weight: 0,
      discount: 1,
      auto_disabled: true,
      auto_enabled: true,
      test_model: '',
      support_count_tokens: false,
      provider_group: '',
      source: '',
      provider: '',
      billing_tag: '',
      beta_filter_mode: 'none'
    }
  });

  const { reset } = form;
  const [loadError, setLoadError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 });
  const [modelTypes, setModelTypes] = useState<ModelTypesOption[]>([]);
  const [groupOptions, setGroupOptions] = useState<string[]>([]);
  const [modelOptions, setModelOptions] = useState<ModelOption[]>([]);
  const [relatedModels, setRelatedModels] = useState<Record<string, string[]>>(
    {}
  );
  const [channelData, setChannelData] = useState<Object | null>(null);
  // 其他渠道上已有的计费标签，供 Billing tag 输入框联想
  const [billingTagOptions, setBillingTagOptions] = useState<string[]>([]);
  const [vertexAiFiles, setVertexAiFiles] = useState<File[]>([]);

  // Vertex AI 配置相关状态
  const [vertexInputMode, setVertexInputMode] = useState<'upload' | 'manual'>(
    'upload'
  );
  const [vertexRegionMode, setVertexRegionMode] = useState<'visual' | 'manual'>(
    'visual'
  );
  const [vertexModelRegions, setVertexModelRegions] = useState<
    Array<{ model: string; region: string }>
  >([]);

  // 获取上游模型列表相关状态
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [modelSelectModalOpen, setModelSelectModalOpen] = useState(false);
  const [isFetchingModels, setIsFetchingModels] = useState(false);

  // 上游模型巡检相关状态
  const [upstreamOtherSettings, setUpstreamOtherSettings] = useState<
    Record<string, any>
  >({});
  const [upstreamCheckEnabled, setUpstreamCheckEnabled] = useState(false);
  const [upstreamAutoSyncEnabled, setUpstreamAutoSyncEnabled] = useState(false);
  const [upstreamAutoDeleteEnabled, setUpstreamAutoDeleteEnabled] =
    useState(false);
  const [upstreamDetectResult, setUpstreamDetectResult] = useState<{
    addModels: string[];
    removeModels: string[];
    lastCheckTime: number;
  } | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isApplyingUpstream, setIsApplyingUpstream] = useState(false);

  // 获取上游模型列表
  const fetchUpstreamModels = async () => {
    if (!(await form.trigger('proxy'))) {
      revealError('proxy');
      return;
    }
    const proxy = form.getValues('proxy').trim();
    setIsFetchingModels(true);
    try {
      let response;

      // 编辑模式：channelId 存在且不是 'create'
      const isEditMode = channelId && channelId !== 'create';

      if (isEditMode) {
        // 预览当前代理，不在 URL 中暴露凭据，也无需重新提交渠道密钥。
        response = await fetch(`/api/channel/fetch_models/${channelId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proxy })
        });
      } else {
        // 新建模式：使用当前表单中的 key 和 base_url
        const key = form.getValues('key');
        const baseUrl = form.getValues('base_url');
        const channelType = form.getValues('type');

        if (!key) {
          const message = zh ? '请先填写 API 密钥' : 'Enter an API key first.';
          form.setError('key', { message });
          revealError('key');
          toast.error(message);
          setIsFetchingModels(false);
          return;
        }

        response = await fetch('/api/channel/fetch_models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            base_url: baseUrl,
            proxy,
            type: parseInt(channelType as string),
            key: key
          })
        });
      }

      const data = await response.json();

      if (data.success && data.data) {
        const models = data.data as string[];
        // 去重
        const uniqueModels = Array.from(new Set(models));
        setFetchedModels(uniqueModels);
        setModelSelectModalOpen(true);

        toast.success(
          zh
            ? '已获取 ' + uniqueModels.length + ' 个模型'
            : 'Fetched ' + uniqueModels.length + ' models.'
        );
      } else {
        toast.error(
          channelError(data) ||
            (zh ? '获取模型失败。' : 'Failed to load models.')
        );
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to load models.');
    } finally {
      setIsFetchingModels(false);
    }
  };

  // 上游模型巡检：立即检测
  const handleDetectUpstream = async () => {
    setIsDetecting(true);
    try {
      const res = await fetch('/api/channel/upstream_updates/detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: Number(channelId) }),
        credentials: 'include'
      });
      const data = await res.json();
      if (data.success) {
        setUpstreamDetectResult({
          addModels: data.data.add_models || [],
          removeModels: data.data.remove_models || [],
          lastCheckTime: data.data.last_check_time || 0
        });
        const addCount = (data.data.add_models || []).length;
        const rmCount = (data.data.remove_models || []).length;
        toast.success(
          `Scan complete: ${addCount} added, ${rmCount} to remove.`
        );
      } else {
        toast.error(data.message || 'Scan failed.');
      }
    } catch (e: any) {
      toast.error(e.message || 'Scan failed.');
    } finally {
      setIsDetecting(false);
    }
  };

  // 上游模型巡检：应用变更
  const handleApplyUpstream = async (
    addModels: string[],
    removeModels: string[],
    ignoreModels: string[]
  ) => {
    setIsApplyingUpstream(true);
    try {
      const res = await fetch('/api/channel/upstream_updates/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: Number(channelId),
          add_models: addModels,
          remove_models: removeModels,
          ignore_models: ignoreModels
        }),
        credentials: 'include'
      });
      const data = await res.json();
      if (data.success) {
        // 更新表单中的模型列表
        if (data.data.models) {
          form.setValue('models', data.data.models.split(',').filter(Boolean));
        }
        setUpstreamDetectResult({
          addModels: data.data.remaining_models || [],
          removeModels: data.data.remaining_remove_models || [],
          lastCheckTime: Math.floor(Date.now() / 1000)
        });
        toast.success(
          `Applied: ${(data.data.added_models || []).length} added, ${
            (data.data.removed_models || []).length
          } removed.`
        );
      } else {
        toast.error(data.message || 'Apply failed.');
      }
    } catch (e: any) {
      toast.error(e.message || 'Apply failed.');
    } finally {
      setIsApplyingUpstream(false);
    }
  };

  // 处理模型选择确认
  const handleModelSelectConfirm = (selectedModels: string[]) => {
    const currentModels = form.getValues('models') || [];
    // 合并已有模型和新选择的模型（去重）
    const mergedModels = Array.from(
      new Set([...currentModels, ...selectedModels])
    );
    form.setValue('models', mergedModels, { shouldValidate: true });
    setModelSelectModalOpen(false);
  };

  // 文件解析预览状态
  interface ParsedFileInfo {
    fileName: string;
    projectId: string;
    status: 'success' | 'error';
    error?: string;
  }
  const [parsedFilesPreview, setParsedFilesPreview] = useState<
    ParsedFileInfo[]
  >([]);

  // 删除单个文件的处理函数
  const handleRemoveFile = (index: number) => {
    const removedFile = parsedFilesPreview[index];
    const newFiles = parsedFilesPreview.filter((_, i) => i !== index);
    setParsedFilesPreview(newFiles);

    // 同时更新实际的文件列表
    const newVertexAiFiles = vertexAiFiles.filter((_, i) => i !== index);
    setVertexAiFiles(newVertexAiFiles);

    // 如果删除的是成功解析的文件，需要从相应的文本字段中移除对应的JSON内容
    if (removedFile.status === 'success') {
      const isBatchCreate =
        form.watch('batch_create') && channelId === 'create';
      const isAggregateMode = isBatchCreate && form.watch('aggregate_mode');
      const isMultiKey = (channelData as any)?.multi_key_info?.is_multi_key;

      // 注意：这里简化处理，实际项目中可能需要更精确的匹配和删除逻辑
      // 由于JSON内容可能被修改过，这里只是提示用户手动检查
      if (isBatchCreate || isAggregateMode || isMultiKey) {
        toast.info(
          zh
            ? '文件已移除，请核对密钥列表。'
            : 'File removed. Review the key list.'
        );
      } else {
        // 单个渠道创建模式下，如果删除的是当前使用的文件，清空相关字段
        const currentProjectId = form.getValues('vertex_ai_project_id');
        if (currentProjectId === removedFile.projectId) {
          form.setValue('vertex_ai_project_id', '');
          form.setValue('vertex_ai_adc', '');
        }
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadError(false);

    const initializeData = async () => {
      try {
        // 准备所有需要的请求
        const requests = [
          // 查询模型类型
          fetch('/api/channel/types', { credentials: 'include' })
            .then((res) => res.json())
            .then(({ data }) => data),

          // 查询分组
          fetch('/api/group', { credentials: 'include' })
            .then((res) => res.json())
            .then(({ data }) => data),

          // 查询模型
          fetch('/api/channel/models', { credentials: 'include' })
            .then((res) => res.json())
            .then(({ data }) => data),

          // 查询相关模型
          request.get('/api/models').then(({ data }) => data)
        ];

        // 如果需要获取渠道详情，将其加入请求数组
        if (channelId && channelId !== 'create') {
          requests.push(
            fetch(`/api/channel/${channelId}`, { credentials: 'include' })
              .then((res) => res.json())
              .then(({ data }) => data)
          );
        }

        // 同时发起所有请求
        const [
          modelTypesData,
          groupData,
          modelData,
          relatedModelsData,
          channelData
        ] = await Promise.all(requests);
        if (cancelled) return;
        if (channelId !== 'create' && !channelData?.id) {
          setLoadError(true);
          return;
        }
        setChannelData(channelData ?? null);

        // 更新状态
        setModelTypes(modelTypesData ?? []);
        setGroupOptions(groupData ?? []);
        // 模型数据去重
        setModelOptions(
          Array.from(
            new Map(
              (modelData ?? []).map((item: any) => [item.id, item])
            ).values()
          ) as ModelOption[]
        );
        setRelatedModels(relatedModelsData ?? {});

        // 如果有渠道数据，填充表单
        if (channelData) {
          // 解析配置数据
          let config: any = {};
          try {
            if (channelData.config) {
              config = JSON.parse(channelData.config);
            }
          } catch (error) {
            // Preserve the existing fallback for older records without JSON configuration.
          }

          // 处理 auto_disabled 字段的类型转换
          // SQLite 返回 1/0，MySQL 返回 true/false
          let autoDisabledValue = true; // 默认值
          if (channelData.hasOwnProperty('auto_disabled')) {
            const rawValue = channelData.auto_disabled;
            if (typeof rawValue === 'boolean') {
              autoDisabledValue = rawValue;
            } else if (typeof rawValue === 'number') {
              autoDisabledValue = rawValue === 1;
            } else {
              autoDisabledValue = Boolean(rawValue);
            }
          }

          // 处理 auto_enabled 字段的类型转换，同 auto_disabled
          let autoEnabledValue = true;
          if ((channelData as any).hasOwnProperty('auto_enabled')) {
            const rawValue = (channelData as any).auto_enabled;
            if (typeof rawValue === 'boolean') {
              autoEnabledValue = rawValue;
            } else if (typeof rawValue === 'number') {
              autoEnabledValue = rawValue === 1;
            } else {
              autoEnabledValue = Boolean(rawValue);
            }
          }

          reset({
            type: String(channelData.type),
            name: channelData.name,
            groups:
              channelData.group
                ?.split(',')
                .filter((g: string) => g.trim() !== '') || [],
            // 多密钥编辑框只接收本次新增或替换的密钥，避免保存其他设置时重复导入。
            key: channelData.multi_key_info?.is_multi_key
              ? ''
              : channelData.key ?? '',
            base_url: channelData.base_url,
            proxy: config.proxy || '',
            other: channelData.other,
            region: config.region || '',
            provider_group: config.provider_group || '',
            source: config.source || '',
            provider: config.provider || '',
            billing_tag: config.billing_tag || '',
            ak: config.ak || '',
            sk: config.sk || '',
            vertex_ai_project_id: config.vertex_ai_project_id || '',
            vertex_ai_adc: config.vertex_ai_adc || '',
            google_storage: config.google_storage || '',
            user_id: config.user_id || '',
            // Vertex AI 新增配置
            vertex_key_type: config.vertex_key_type || 'json',
            vertex_model_region: config.vertex_model_region
              ? typeof config.vertex_model_region === 'object'
                ? JSON.stringify(config.vertex_model_region, null, 2)
                : config.vertex_model_region
              : '',
            // AWS Bedrock 密钥格式
            aws_key_type: config.aws_key_type || '',
            model_mapping: channelData.model_mapping || '',
            header_override: channelData.header_override || '',
            models: channelData.models?.split(',') || [],
            customModelName: channelData.customModelName || '',
            priority: channelData.priority || 0,
            weight: channelData.weight || 0,
            discount: channelData.discount ?? 1,
            auto_disabled: autoDisabledValue,
            auto_enabled: autoEnabledValue,
            test_model: channelData.test_model || '',
            // 新增：支持 Token 计数配置
            support_count_tokens: config.support_count_tokens || false,
            // Beta 过滤模式
            beta_filter_mode: config.beta_filter_mode || 'none',
            aggregate_mode: channelData.aggregate_mode || false,
            key_selection_mode:
              (channelData as any).multi_key_info?.key_selection_mode ?? 1,
            batch_import_mode:
              (channelData as any).multi_key_info?.batch_import_mode ?? 1
          });

          // 解析并初始化上游模型巡检设置
          try {
            const raw = (channelData as any).other_settings;
            if (raw) {
              const os = typeof raw === 'string' ? JSON.parse(raw) : raw;
              setUpstreamOtherSettings(os);
              setUpstreamCheckEnabled(!!os.upstream_model_update_check_enabled);
              setUpstreamAutoSyncEnabled(
                !!os.upstream_model_update_auto_sync_enabled
              );
              setUpstreamAutoDeleteEnabled(
                !!os.upstream_model_update_auto_delete_enabled
              );
              const addMs = os.upstream_model_update_last_detected_models || [];
              const rmMs = os.upstream_model_update_last_removed_models || [];
              if (addMs.length > 0 || rmMs.length > 0) {
                setUpstreamDetectResult({
                  addModels: addMs,
                  removeModels: rmMs,
                  lastCheckTime: os.upstream_model_update_last_check_time || 0
                });
              }
            }
          } catch (_) {}

          // 初始化 Vertex AI 模型区域映射状态
          if (config.vertex_model_region) {
            try {
              const regionMap =
                typeof config.vertex_model_region === 'object'
                  ? config.vertex_model_region
                  : JSON.parse(config.vertex_model_region);
              const regions = Object.entries(regionMap).map(
                ([model, region]) => ({
                  model,
                  region: region as string
                })
              );
              setVertexModelRegions(regions);
            } catch (e) {
              // Leave malformed mappings available in the manual editor.
            }
          }

          // 设置输入模式
          if (config.vertex_key_type === 'api_key') {
            setVertexInputMode('manual');
          }
        }
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void initializeData();
    return () => {
      cancelled = true;
    };
  }, [channelId, reset]);

  // 加载已有的计费标签；只用于输入联想，失败不影响表单
  useEffect(() => {
    let cancelled = false;
    fetch('/api/channel/billing_tags', { credentials: 'include' })
      .then((res) => res.json())
      .then(({ data }) => {
        if (!cancelled && Array.isArray(data)) {
          setBillingTagOptions(
            data.map((item: { tag: string }) => item.tag).filter(Boolean)
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleTypeInputChange = (value: string) => {
    if (value !== '3') {
      form.setValue('other', '');
    }
    if (value !== '3' && value !== '8') {
      const selectedType = modelTypes.find(
        (option) => String(option.value) === value
      );
      form.setValue('base_url', selectedType?.base_url || '');
    }
    if (value === '43' && !form.getValues('models')) {
      form.setValue('models', [], { shouldValidate: true });
    }
    if (value === '50') {
      form.setValue('models', relatedModels[value] || []);
      form.setValue('test_model', 'jev-latest');
    }
    // 如果选择Vertex AI渠道，自动设置region为global
    if (value === '48') {
      form.setValue('region', 'global');
    }
  };

  // 解析Google Cloud Application Default Credentials JSON并提取project_id
  const handleVertexAiAdcChange = (value: string) => {
    try {
      if (value.trim()) {
        const jsonData = JSON.parse(value);
        if (jsonData.project_id) {
          // 自动填充Project ID
          form.setValue('vertex_ai_project_id', jsonData.project_id);
          // 确保region为global
          if (!form.getValues('region')) {
            form.setValue('region', 'global');
          }
        }
      }
    } catch (error) {
      // JSON解析失败时不做处理，用户可能还在输入过程中
    }
  };

  // 更新模型区域映射表单字段
  const updateVertexModelRegionField = (
    regions: Array<{ model: string; region: string }>
  ) => {
    const validRegions = regions.filter(
      (r) => r.model.trim() && r.region.trim()
    );
    if (validRegions.length > 0) {
      const regionMap: Record<string, string> = {};
      validRegions.forEach((r) => {
        regionMap[r.model.trim()] = r.region.trim();
      });
      form.setValue('vertex_model_region', JSON.stringify(regionMap));
    } else {
      form.setValue('vertex_model_region', '');
    }
  };

  // 通用的Vertex AI JSON文件上传处理
  const handleVertexAiFileUpload = async (files: File[]) => {
    if (files.length === 0) {
      return;
    }

    try {
      const jsonContents: string[] = [];
      const newPreviewItems: ParsedFileInfo[] = [];

      // 判断当前上传模式
      const isBatchCreate =
        form.watch('batch_create') && channelId === 'create';
      const isAggregateMode = isBatchCreate && form.watch('aggregate_mode');
      const isMultiKey = (channelData as any)?.multi_key_info?.is_multi_key;

      for (const file of files) {
        try {
          // 检查文件大小（可选，防止过大文件导致浏览器卡顿）
          if (file.size > 10 * 1024 * 1024) {
            // 10MB限制
            newPreviewItems.push({
              fileName: file.name,
              projectId: '',
              status: 'error',
              error: 'File too large (over 10 MB).'
            });
            continue;
          }

          // 检查文件类型
          if (!file.name.toLowerCase().endsWith('.json')) {
            newPreviewItems.push({
              fileName: file.name,
              projectId: '',
              status: 'error',
              error: 'Invalid file type (must be a .json file).'
            });
            continue;
          }

          const text = await file.text();

          // 检查文件是否为空
          if (!text.trim()) {
            newPreviewItems.push({
              fileName: file.name,
              projectId: '',
              status: 'error',
              error: 'File is empty.'
            });
            continue;
          }

          const jsonData = JSON.parse(text);

          // 检查是否是有效的Google Cloud服务账号JSON
          if (!jsonData.type || jsonData.type !== 'service_account') {
            newPreviewItems.push({
              fileName: file.name,
              projectId: '',
              status: 'error',
              error: 'Not a valid Google Cloud service account JSON.'
            });
            continue;
          }

          if (jsonData.project_id) {
            // 直接允许上传，不检查重复
            jsonContents.push(text);
            newPreviewItems.push({
              fileName: file.name,
              projectId: jsonData.project_id,
              status: 'success'
            });
          } else {
            newPreviewItems.push({
              fileName: file.name,
              projectId: '',
              status: 'error',
              error: 'Missing project_id field.'
            });
          }
        } catch (error) {
          newPreviewItems.push({
            fileName: file.name,
            projectId: '',
            status: 'error',
            error: error instanceof Error ? error.message : 'Invalid JSON.'
          });
        }
      }

      // 累积显示：将新解析的文件添加到现有预览列表中
      setParsedFilesPreview((prev) => [...prev, ...newPreviewItems]);

      if (jsonContents.length > 0) {
        if (isBatchCreate || isAggregateMode || isMultiKey) {
          // 批量创建或多密钥模式：添加到相应字段
          if (isBatchCreate || isAggregateMode) {
            const currentBatchKeys = form.getValues('batch_keys') || '';
            const newBatchKeys = currentBatchKeys
              ? currentBatchKeys + '\n' + jsonContents.join('\n')
              : jsonContents.join('\n');
            form.setValue('batch_keys', newBatchKeys);
          } else if (isMultiKey) {
            const currentKey = form.getValues('key') || '';
            const newKey = currentKey
              ? currentKey + '\n' + jsonContents.join('\n')
              : jsonContents.join('\n');
            form.setValue('key', newKey);
          }
        } else {
          // 单个渠道创建：只处理第一个成功的文件
          const firstJsonData = JSON.parse(jsonContents[0]);

          // 🔄 新方案：将JSON凭证统一存储在key字段中
          // 这样可以统一处理单密钥和多密钥模式
          form.setValue('key', jsonContents[0]);
          form.setValue('vertex_ai_project_id', firstJsonData.project_id);

          // 兼容性：暂时保留adc字段，用于前端显示
          form.setValue('vertex_ai_adc', jsonContents[0]);

          // 确保region为global
          if (!form.getValues('region')) {
            form.setValue('region', 'global');
          }
        }
      }

      const successCount = newPreviewItems.filter(
        (p) => p.status === 'success'
      ).length;
      const errorCount = newPreviewItems.filter(
        (p) => p.status === 'error'
      ).length;

      let message = `🔄 Files parsed!\n✅ Succeeded: ${successCount}`;
      if (errorCount > 0) {
        message += `\n❌ Failed: ${errorCount}`;
      }

      // provide different hints based on mode
      if (!isBatchCreate && !isAggregateMode && !isMultiKey) {
        if (successCount > 0) {
          message += '\n\nRelevant fields have been auto-filled.';
        }
      } else {
        if (successCount > 0) {
          message += '\n\nKeys added to the relevant field.';
        }
      }

      // show error details
      if (errorCount > 0) {
        const errorDetails = newPreviewItems
          .filter((item) => item.status === 'error')
          .map((item) => `• ${item.fileName}: ${item.error}`)
          .join('\n');
        message += `\n\nErrors:\n${errorDetails}`;
      }

      alert(message);
    } catch (error) {
      alert(
        `❌ Parse failed: ${
          error instanceof Error ? error.message : 'Unknown error.'
        }`
      );
    }
  };

  // 文件预览组件
  const FilePreviewList = ({
    files,
    onClear,
    onRemove
  }: {
    files: ParsedFileInfo[];
    onClear: () => void;
    onRemove: (index: number) => void;
  }) => {
    if (files.length === 0) return null;

    const successCount = files.filter((f) => f.status === 'success').length;
    const errorCount = files.filter((f) => f.status === 'error').length;

    return (
      <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-900">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              📋 File parse preview
            </span>
            <span className="text-xs text-gray-500">
              Total: {files.length} | ✅{successCount} | ❌{errorCount}
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClear}
            className="h-6 px-2 text-xs"
          >
            Clear all
          </Button>
        </div>
        <div className="max-h-40 space-y-1 overflow-y-auto">
          {files.map((file, index) => (
            <div
              key={`${file.fileName}-${file.projectId || 'error'}-${index}`}
              className={`flex items-center justify-between rounded px-2 py-1 text-xs ${
                file.status === 'success'
                  ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                  : 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                <span>{file.status === 'success' ? '✅' : '❌'}</span>
                <span className="truncate font-mono" title={file.fileName}>
                  {file.fileName}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="max-w-24 flex-shrink-0">
                  {file.status === 'success' ? (
                    <span
                      className="truncate font-medium"
                      title={file.projectId}
                    >
                      {file.projectId}
                    </span>
                  ) : (
                    <span className="truncate text-xs" title={file.error}>
                      {file.error?.substring(0, 12)}...
                    </span>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onRemove(index)}
                  className="h-4 w-4 p-0 hover:bg-red-100 dark:hover:bg-red-900"
                  title="Remove this file"
                >
                  ✕
                </Button>
              </div>
            </div>
          ))}
        </div>

        {/* 统计信息 */}
        {files.length > 5 && (
          <div className="mt-2 border-t pt-2 text-xs text-gray-500">
            💡 Showing all {files.length} files — scroll to see more.
          </div>
        )}
      </div>
    );
  };

  const MODEL_MAPPING_EXAMPLE = {
    'gpt-3.5-turbo-0301': 'gpt-3.5-turbo',
    'gpt-4-0314': 'gpt-4',
    'gpt-4-32k-0314': 'gpt-4-32k'
  };

  const type2secretPrompt = (type: string) => {
    switch (type) {
      case '15':
        return 'Enter your Qianfan API key (bce-v3/...).';
      case '18':
        return 'Format: APPID|APISecret|APIKey';
      case '22':
        return 'Format: APIKey-AppId, e.g. fastgpt-0sp2gtvfdgyi4k30jwlgwf1i-64f335d84283f05518e9e041';
      case '23':
        return 'Format: AppId|SecretId|SecretKey';
      case '33':
        return 'Format: AK|SK|Region, e.g. AKIA1234567890ABCDEF|wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY|us-east-1';
      case '41':
        return 'Format: AK|SK, e.g. your-access-key|your-secret-key';
      case '51':
        return 'Enter your Vercel AI Gateway API key.';
      default:
        return zh
          ? '输入上游提供的 API 密钥'
          : 'Enter the API key for this channel.';
    }
  };

  if (loadError) {
    return (
      <div
        role="alert"
        className="mt-6 space-y-4 rounded-xl border p-8 text-center"
      >
        <p>
          {zh
            ? '无法加载渠道配置，请重试。'
            : 'Unable to load channel settings.'}
        </p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          {zh ? '重新加载' : 'Reload'}
        </Button>
      </div>
    );
  }

  if (isLoading && channelId !== 'create') {
    return (
      <Card className="mx-auto w-full">
        <CardHeader>
          <CardTitle className="text-left text-2xl font-bold">
            <Skeleton className="h-8 w-48" />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-8">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
          <div className="flex gap-4">
            <Skeleton className="h-10 w-24" />
            <Skeleton className="h-10 w-24" />
          </div>
        </CardContent>
      </Card>
    );
  }

  function channelError(result: {
    error?: { code?: string; message?: string };
    code?: string;
    message?: string;
  }) {
    const message = result.error?.message || result.message;
    if ((result.error?.code || result.code) === 'invalid_channel_proxy') {
      const error = zh
        ? '代理地址无效或不允许访问。内网代理需在后端 UPSTREAM_ALLOWED_IPS 中放行对应 IP。'
        : 'Invalid or blocked proxy. Private IPs must be listed in UPSTREAM_ALLOWED_IPS on the server.';
      form.setError('proxy', { message: error });
      revealError('proxy');
      return error;
    }
    return message;
  }

  async function checkChannelSave(response: Response) {
    const result = await response.json();
    if (response.ok && result.success) return;
    throw new Error(channelError(result) || 'Save failed.');
  }

  async function onSubmit(values: z.infer<typeof formSchema>) {
    // 防止重复提交
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setBatchProgress({ current: 0, total: 0 });

    try {
      // 处理customModelName，将其添加到models数组中
      let finalModels = [...(values.models || [])];
      if (values.customModelName && values.customModelName.trim()) {
        const customModels = values.customModelName
          .split(',')
          .map((model) => model.trim())
          .filter((model) => model.length > 0);

        // 将自定义模型添加到models数组中，去重
        customModels.forEach((customModel) => {
          if (!finalModels.includes(customModel)) {
            finalModels.push(customModel);
          }
        });
      }

      // --- 逻辑分支重构 ---
      // 判断是否为 Vertex AI
      const isVertexAI = Number(values.type) === 48;
      const isVertexAIAPIKeyMode =
        isVertexAI && values.vertex_key_type === 'api_key';
      const isVertexAIJSONMode =
        isVertexAI && (values.vertex_key_type || 'json') === 'json';

      // 判断批量创建：
      // - API Key 模式：使用 key 字段
      // - JSON 模式：优先使用 batch_keys，如果为空则尝试 key 或 vertex_ai_adc 字段
      let hasValidKeys = false;
      if (isVertexAIAPIKeyMode) {
        hasValidKeys = !!values.key;
      } else if (isVertexAIJSONMode) {
        // JSON 模式：检查 batch_keys、key 或 vertex_ai_adc 中是否有内容
        hasValidKeys = !!(
          values.batch_keys ||
          values.key ||
          values.vertex_ai_adc
        );
      } else {
        hasValidKeys = !!values.batch_keys;
      }

      const isBatchCreate =
        values.batch_create && hasValidKeys && channelId === 'create';
      const isAggregateMode = isBatchCreate && values.aggregate_mode;

      // 根据渠道类型使用正确的密钥解析逻辑
      let keys: string[] = [];
      if (isVertexAI) {
        // Vertex AI
        if (isVertexAIAPIKeyMode) {
          // API Key 模式：从 key 字段按行分割
          keys = (values.key || '')
            .split('\n')
            .map((key) => key.trim())
            .filter((key) => key.length > 0);
        } else {
          // JSON 模式：使用与后端相同的JSON解析逻辑
          // 优先使用 batch_keys，如果为空则尝试 key 或 vertex_ai_adc 字段
          let jsonContent = values.batch_keys || '';
          if (!jsonContent && values.key) {
            jsonContent = values.key;
          }
          if (!jsonContent && values.vertex_ai_adc) {
            jsonContent = values.vertex_ai_adc;
          }

          try {
            // 使用简化的JSON对象提取逻辑（与后端ExtractJSONObjects类似）
            const jsonObjects: string[] = [];
            let balance = 0;
            let start = -1;
            const trimmed = jsonContent.trim();

            for (let i = 0; i < trimmed.length; i++) {
              const char = trimmed[i];
              if (char === '{') {
                if (balance === 0) start = i;
                balance++;
              } else if (char === '}') {
                if (balance > 0) {
                  balance--;
                  if (balance === 0 && start !== -1) {
                    jsonObjects.push(trimmed.slice(start, i + 1));
                    start = -1;
                  }
                }
              }
            }
            keys = jsonObjects;
          } catch (error) {
            // 回退到简单计数
            keys = [];
          }
        }
      } else {
        // 其他渠道类型使用原有的行分割逻辑
        keys = (values.batch_keys || '')
          .split('\n')
          .map((key) => key.trim())
          .filter((key) => key.length > 0);
      }

      const buildConfig = () => {
        const config: any = {};
        if (values.proxy) config.proxy = values.proxy;
        if (values.provider_group?.trim())
          config.provider_group = values.provider_group.trim();
        if (values.source?.trim()) config.source = values.source.trim();
        if (values.provider?.trim()) config.provider = values.provider.trim();
        // 计费标签统一存小写，与后端的匹配规则一致
        if (values.billing_tag?.trim())
          config.billing_tag = values.billing_tag.trim().toLowerCase();
        if (values.region) config.region = values.region;
        if (values.ak) config.ak = values.ak;
        if (values.sk) config.sk = values.sk;
        if (values.user_id) config.user_id = values.user_id;
        if (values.vertex_ai_project_id)
          config.vertex_ai_project_id = values.vertex_ai_project_id;
        if (values.vertex_ai_adc) config.vertex_ai_adc = values.vertex_ai_adc;
        if (values.google_storage)
          config.google_storage = values.google_storage;
        // Vertex AI 新增配置
        if (values.vertex_key_type)
          config.vertex_key_type = values.vertex_key_type;
        // AWS Bedrock 密钥格式
        if (values.aws_key_type) config.aws_key_type = values.aws_key_type;
        if (values.vertex_model_region) {
          try {
            // 解析并存储模型区域映射
            config.vertex_model_region = JSON.parse(values.vertex_model_region);
          } catch (e) {
            // 如果解析失败，存储原始字符串
            config.vertex_model_region = values.vertex_model_region;
          }
        }
        // 支持 Token 计数的渠道
        const channelType = Number(values.type);
        if ([14, 33, 51].includes(channelType) && values.support_count_tokens) {
          config.support_count_tokens = values.support_count_tokens;
        }
        // Claude 渠道的 Beta 过滤模式
        if (
          [14, 33, 48, 51].includes(channelType) &&
          values.beta_filter_mode &&
          values.beta_filter_mode !== 'none'
        ) {
          config.beta_filter_mode = values.beta_filter_mode;
        }
        // 没有任何配置项时返回 "{}" 而不是空串：后端更新渠道时会忽略空的 config，
        // 那样清空计费标签等配置项会保存成功却不生效。
        return JSON.stringify(config);
      };

      const baseParams: Omit<ParamsOption, 'key' | 'name'> = {
        type: Number(values.type),
        group: values.groups.filter((g: string) => g.trim() !== '').join(','),
        models: finalModels.join(','),
        base_url: values.base_url || '',
        other: values.other || '',
        config: buildConfig(),
        model_mapping: values.model_mapping || '',
        header_override: values.header_override || '',
        priority: values.priority || 0,
        weight: values.weight || 0,
        discount: values.discount ?? 1,
        auto_disabled: values.auto_disabled ?? true,
        auto_enabled: values.auto_enabled ?? true,
        test_model: values.test_model || '',
        key_selection_mode: values.key_selection_mode ?? 1,
        batch_import_mode: values.batch_import_mode ?? 1
      };

      if (isAggregateMode) {
        // --- 1. 密钥聚合模式 ---

        if (keys.length === 0) {
          throw new Error('Enter at least one valid key.');
        }

        const channelParams = {
          ...baseParams,
          name: values.name,
          key: keys.join('\n')
        };

        const res = await fetch(`/api/channel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(channelParams),
          credentials: 'include'
        });

        await checkChannelSave(res);

        alert(
          `Aggregate channel "${values.name}" created with ${keys.length} keys.`
        );
        // 设置刷新标记，返回后列表页会自动刷新
        sessionStorage.setItem('channel_list_refresh', Date.now().toString());
        router.back();
      } else if (isBatchCreate) {
        // --- 2. 优化后的普通批量创建模式 ---
        if (keys.length === 0) {
          throw new Error('Enter at least one valid key.');
        }

        const startTime = Date.now();
        setBatchProgress({ current: 0, total: keys.length });
        let successCount = 0;
        let failCount = 0;
        const errors: string[] = [];

        const createChannel = async (key: string, index: number) => {
          const channelParams = {
            ...baseParams,
            key,
            name: `${values.name}_${index + 1}`
          };
          const res = await fetch(`/api/channel`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(channelParams),
            credentials: 'include'
          });
          await checkChannelSave(res);
          return { success: true, index, key };
        };

        const BATCH_SIZE = 50;
        for (let i = 0; i < keys.length; i += BATCH_SIZE) {
          const batch = keys.slice(i, i + BATCH_SIZE);
          const batchPromises = batch.map((key, keyIndex) => {
            const globalIndex = i + keyIndex;
            return createChannel(key, globalIndex).catch((error) => ({
              success: false,
              index: globalIndex,
              key,
              error: error.message
            }));
          });
          const batchResults = await Promise.all(batchPromises);
          batchResults.forEach((result) => {
            if (result.success) {
              successCount++;
            } else {
              failCount++;
              const errorResult = result as {
                error: string;
                index: number;
                key: string;
              };
              errors.push(
                `Key #${errorResult.index + 1} (${errorResult.key}) failed: ${
                  errorResult.error
                }`
              );
            }
            setBatchProgress((prev) => ({
              ...prev,
              current: prev.current + 1
            }));
          });
        }

        const duration = ((Date.now() - startTime) / 1000).toFixed(2);
        const resultMessage = `Batch create complete!\nTotal: ${
          keys.length
        }\nSucceeded: ${successCount}\nFailed: ${failCount}\nTime: ${duration}s${
          errors.length > 0
            ? '\n\nErrors:\n' +
              errors.slice(0, 10).join('\n') +
              (errors.length > 10 ? '\n...' : '')
            : ''
        }`;
        alert(resultMessage);
        if (successCount > 0) {
          // 设置刷新标记，返回后列表页会自动刷新
          sessionStorage.setItem('channel_list_refresh', Date.now().toString());
          router.back();
        }
      } else {
        // --- 3. 单个创建/编辑模式 ---

        const isExistingMultiKey = (channelData as any)?.multi_key_info
          ?.is_multi_key;

        const params = {
          type: Number(values.type),
          name: values.name,
          group: values.groups.filter((g: string) => g.trim() !== '').join(','),
          models: finalModels.join(','),
          ...(!isExistingMultiKey || values.key?.trim()
            ? { key: values.key || '' }
            : {}),
          base_url: values.base_url || '',
          other: values.other || '',
          config: buildConfig(),
          model_mapping: values.model_mapping || '',
          header_override: values.header_override || '',
          customModelName: values.customModelName || '',
          priority: values.priority || 0,
          weight: values.weight || 0,
          discount: values.discount ?? 1,
          auto_disabled: values.auto_disabled ?? true,
          auto_enabled: values.auto_enabled ?? true,
          test_model: values.test_model || '',
          other_settings: JSON.stringify({
            ...upstreamOtherSettings,
            upstream_model_update_check_enabled: upstreamCheckEnabled,
            upstream_model_update_auto_sync_enabled: upstreamAutoSyncEnabled,
            upstream_model_update_auto_delete_enabled: upstreamAutoDeleteEnabled
          }),
          key_selection_mode: values.key_selection_mode ?? 1,
          batch_import_mode: values.batch_import_mode ?? 1,
          ...(channelData && { id: (channelData as any).id }),
          // 如果是多密钥渠道，需要发送multi_key_info字段
          ...(isExistingMultiKey && {
            multi_key_info: {
              is_multi_key: true,
              key_selection_mode: values.key_selection_mode ?? 1,
              batch_import_mode: values.batch_import_mode ?? 1
            }
          })
        };

        const res = await fetch(`/api/channel`, {
          method: (channelData as any)?.id ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
          credentials: 'include'
        });

        await checkChannelSave(res);

        // 设置刷新标记，返回后列表页会自动刷新
        sessionStorage.setItem('channel_list_refresh', Date.now().toString());
        router.back();
      }
    } catch (error) {
      alert(
        `Operation failed: ${
          error instanceof Error ? error.message : 'Unknown error.'
        }`
      );
    } finally {
      setIsSubmitting(false);
      setBatchProgress({ current: 0, total: 0 });
    }
  }

  const creating = channelId === 'create';
  const batch = creating && form.watch('batch_create');
  const showModels = form.watch('type') !== '43';
  const models = form.watch('models') ?? [];
  const tabs = [
    { value: 'basic', label: zh ? '基本配置' : 'Connection', icon: Cable },
    ...(showModels
      ? [
          {
            value: 'models',
            label: zh ? '模型与映射' : 'Models',
            icon: Layers3
          }
        ]
      : []),
    { value: 'routing', label: zh ? '路由与权重' : 'Routing', icon: Route },
    { value: 'patrol', label: zh ? '上游巡检' : 'Checks', icon: Radio }
  ];
  const errorTabs = new Set<string>(
    Object.keys(form.formState.errors).map(fieldTab)
  );

  return (
    <div>
      <Form {...form}>
        <form
          noValidate
          ref={formRef}
          onSubmit={form.handleSubmit(onSubmit, (errors) => {
            const field = Object.keys(errors)[0];
            if (field) revealError(field);
          })}
        >
          <Tabs
            value={tab}
            onValueChange={(value) => {
              setTab(value);
              formRef.current?.scrollIntoView({ block: 'start' });
            }}
          >
            <div className="sticky top-0 z-20 mb-5 bg-background pt-4">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight sm:text-2xl">
                  {creating
                    ? t.channelPage.addNew
                    : zh
                    ? '编辑渠道'
                    : 'Edit channel'}
                  {!creating && (
                    <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium tabular-nums text-muted-foreground">
                      #{channelId}
                    </span>
                  )}
                </h1>
                <div
                  id="channel-save"
                  className="flex items-center gap-1 sm:gap-2"
                >
                  <Button
                    asChild
                    variant="ghost"
                    className="px-2 text-muted-foreground sm:px-4"
                  >
                    <Link href="/dashboard/channel">
                      {zh ? '返回列表' : 'Back'}
                    </Link>
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSubmitting || isLoading}
                    className="gap-1.5 px-3 sm:px-4"
                  >
                    {isSubmitting ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Check className="size-4" />
                    )}
                    {isSubmitting
                      ? batch && batchProgress.total
                        ? batchProgress.current + ' / ' + batchProgress.total
                        : zh
                        ? '保存中…'
                        : 'Saving…'
                      : batch
                      ? zh
                        ? '批量创建'
                        : 'Start batch create'
                      : creating
                      ? zh
                        ? '创建渠道'
                        : 'Create channel'
                      : zh
                      ? '保存修改'
                      : 'Save changes'}
                  </Button>
                </div>
              </div>
              <TabsList
                aria-label={zh ? '渠道配置' : 'Channel configuration'}
                className="flex h-auto w-full justify-between gap-1 rounded-none border-b bg-transparent p-0 sm:justify-start sm:gap-6"
              >
                {tabs.map(({ value, label, icon: Icon }) => (
                  <TabsTrigger
                    key={value}
                    value={value}
                    className="-mb-px gap-1.5 rounded-none border-b-2 border-transparent px-0 py-3 text-xs data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none sm:text-sm"
                  >
                    <Icon className="hidden size-4 sm:block" />
                    {label}
                    {value === 'models' && (
                      <span className="hidden rounded-md bg-muted px-1.5 text-xs tabular-nums sm:inline">
                        {models.length}
                      </span>
                    )}
                    {errorTabs.has(value) && (
                      <span className="size-1.5 rounded-full bg-destructive" />
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            <TabsContent
              forceMount
              value="basic"
              className="space-y-5 data-[state=inactive]:hidden"
            >
              <div className={columnLayout}>
                <section className={sectionClass}>
                  <h2 id="channel-basic" className={headingClass}>
                    <Settings2 />
                    {zh ? '渠道信息' : 'Channel details'}
                  </h2>
                  <FormField
                    control={form.control}
                    name="type"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {zh ? '渠道类型' : 'Channel type'}
                        </FormLabel>
                        <Select
                          onValueChange={(value) => {
                            field.onChange(value);
                            handleTypeInputChange(value);
                          }}
                          value={field.value || undefined}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue
                                placeholder={
                                  zh ? '请选择渠道类型' : 'Select channel type'
                                }
                              />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent className="max-h-80">
                            {modelTypes.map((item) => (
                              <SelectItem
                                key={item.key}
                                value={`${item.value}`}
                              >
                                {item.text}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {zh ? '渠道名称' : 'Channel name'}
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder={
                              zh ? '输入渠道名称' : 'Enter a channel name'
                            }
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="groups"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {zh ? '渠道分组' : 'Channel group'}
                        </FormLabel>
                        <FormControl>
                          <div className="flex flex-wrap gap-2" tabIndex={-1}>
                            {groupOptions.map((item) => (
                              <div
                                key={item}
                                className="flex max-w-full items-center gap-2 break-all rounded-md border px-2.5 py-2 transition-colors hover:bg-muted has-[[data-state=checked]]:border-primary/30 has-[[data-state=checked]]:bg-primary/5"
                              >
                                <Checkbox
                                  id={item}
                                  checked={field.value?.includes(item)}
                                  onCheckedChange={(checked) => {
                                    const values = field.value ?? [];
                                    const newValues = checked
                                      ? [...values, item]
                                      : values.filter((v) => v !== item);
                                    newValues.sort(
                                      (a, b) =>
                                        groupOptions.indexOf(a) -
                                        groupOptions.indexOf(b)
                                    );
                                    field.onChange(newValues);
                                  }}
                                />
                                <label
                                  htmlFor={item}
                                  className="cursor-pointer text-sm font-medium leading-none"
                                >
                                  {item}
                                </label>
                              </div>
                            ))}
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-4">
                    {' '}
                    {(['provider_group', 'source'] as const).map((name) => (
                      <FormField
                        key={name}
                        control={form.control}
                        name={name}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>
                              {name === 'provider_group'
                                ? zh
                                  ? '供应商大类'
                                  : 'Provider group'
                                : zh
                                ? '子来源'
                                : 'Source'}
                            </FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder={
                                  name === 'provider_group'
                                    ? 'openai'
                                    : zh
                                    ? '例如 备用线路'
                                    : 'Backup'
                                }
                              />
                            </FormControl>
                            <FormDescription>
                              {name === 'provider_group'
                                ? zh
                                  ? '用户可在 API 密钥上选择整个大类。'
                                  : 'Users can select a whole group for their API key.'
                                : zh
                                ? '用户可单独选择，消费日志中可见。'
                                : 'A selectable source shown in usage logs.'}
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    ))}
                  </div>{' '}
                  <FormField
                    control={form.control}
                    name="provider"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {zh
                            ? '状态兼容组（内部 Provider）'
                            : 'State compatibility group'}
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder={
                              zh
                                ? '例如 openai 或 azure'
                                : 'e.g. openai or azure'
                            }
                            {...field}
                          />
                        </FormControl>
                        <p className="text-sm text-muted-foreground">
                          {zh
                            ? '仅填写已验证兼容的资源标识。留空时，无状态请求可跨大类重试，带状态的 Responses 历史固定在原渠道。'
                            : 'Use only verified compatible resources. When blank, stateless retries can cross groups. Stateful Responses history stays on its original channel.'}
                        </p>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </section>
                <section className={sectionClass}>
                  <h2 className={headingClass}>
                    <Cable />
                    {zh ? '上游连接' : 'Upstream connection'}
                  </h2>
                  {form.watch('type') !== '3' &&
                    form.watch('type') !== '8' &&
                    form.watch('type') !== '22' &&
                    form.watch('type') !== '33' && (
                      <FormField
                        control={form.control}
                        name="base_url"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>
                              {zh
                                ? '上游地址（Base URL）'
                                : 'Upstream base URL'}
                            </FormLabel>
                            <FormControl>
                              <Input
                                spellCheck={false}
                                placeholder={
                                  form.watch('type') === '15'
                                    ? 'Default: https://qianfan.baidubce.com (also accepts /v2 or /anthropic).'
                                    : form.watch('type') === '50'
                                    ? 'Default: https://api.typesafe.ai (also accepts /v1 or /v1/systemone).'
                                    : form.watch('type') === '51'
                                    ? 'Default: https://ai-gateway.vercel.sh'
                                    : 'https://api.example.com'
                                }
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}
                  {form.watch('type') === '22' && (
                    <FormField
                      control={form.control}
                      name="base_url"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>
                            {zh ? '私有部署地址' : 'Private deployment address'}
                          </FormLabel>
                          <FormControl>
                            <Input
                              spellCheck={false}
                              placeholder="Enter private deployment address, e.g. https://fastgpt.run/api/openapi"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                  {form.watch('type') === '3' && (
                    <div className="rounded-lg border p-4">
                      <h4 className="mb-3 flex items-center gap-2 font-medium text-yellow-800 dark:text-yellow-200">
                        {zh
                          ? 'Azure OpenAI 配置'
                          : 'Azure OpenAI configuration'}
                      </h4>
                      <div className="space-y-4">
                        <FormField
                          control={form.control}
                          name="base_url"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>AZURE_OPENAI_ENDPOINT</FormLabel>
                              <FormControl>
                                <Input
                                  placeholder="Enter AZURE_OPENAI_ENDPOINT, e.g. https://docs-test-001.openai.azure.com"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="other"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>
                                {zh ? '默认 API 版本' : 'Default API version'}
                              </FormLabel>
                              <FormControl>
                                <Input
                                  placeholder="Enter default API version, e.g. 2024-03-01-preview"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                    </div>
                  )}

                  {form.watch('type') === '8' && (
                    <div className="rounded-lg border p-4">
                      <h4 className="mb-3 flex items-center gap-2 font-medium text-green-800 dark:text-green-200">
                        {zh ? '自定义渠道' : 'Custom channel configuration'}
                      </h4>
                      <FormField
                        control={form.control}
                        name="base_url"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Base URL</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Enter custom channel Base URL, e.g. https://openai.justsong.cn"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  )}
                  <FormField
                    control={form.control}
                    name="proxy"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {zh ? '渠道代理（可选）' : 'Channel proxy (optional)'}
                        </FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            type="password"
                            autoComplete="new-password"
                            spellCheck={false}
                            placeholder="http://user:pass@host:8080"
                            className="pr-10"
                          />
                        </FormControl>
                        <FormDescription>
                          {zh
                            ? '支持 HTTP、HTTPS、SOCKS5 和 SOCKS5H，留空直连。获取模型时会使用当前填写的代理。'
                            : 'Supports HTTP, HTTPS, SOCKS5 and SOCKS5H. Leave blank for a direct connection. Model discovery uses the proxy entered here.'}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {form.watch('type') === '33' && (
                    <>
                      {/* 密钥格式选择 */}
                      <FormField
                        control={form.control}
                        name="aws_key_type"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>
                              {zh ? '密钥格式' : 'Key format'}
                            </FormLabel>
                            <Select
                              onValueChange={field.onChange}
                              value={field.value || ''}
                            >
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue placeholder="Auto-detect format" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="ak_sk">
                                  AK|SK|Region (SigV4)
                                </SelectItem>
                                <SelectItem value="api_key">
                                  Bedrock API Key (Bearer)
                                </SelectItem>
                              </SelectContent>
                            </Select>
                            <div className="text-[0.8rem] text-muted-foreground">
                              {!field.value
                                ? 'When not selected, the backend auto-detects the format: 2 parts = Bedrock API Key, 3 parts = AK|SK|Region.'
                                : field.value === 'ak_sk'
                                ? 'Format: AccessKey|SecretKey|Region, one per line.'
                                : 'Format: BedrockAPIKey|Region, one per line (BedrockAPIKey is Base64-encoded).'}
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="key"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>API key (Key)</FormLabel>
                            <FormControl>
                              <Textarea
                                placeholder={
                                  form.watch('aws_key_type') === 'api_key'
                                    ? 'One per line, format: BedrockAPIKey|Region'
                                    : 'One per line, format: AK|SK|Region'
                                }
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </>
                  )}

                  {form.watch('type') === '48' && (
                    <>
                      {/* 密钥格式选择 */}
                      <FormField
                        control={form.control}
                        name="vertex_key_type"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>
                              {zh ? '密钥格式' : 'Key format'}
                            </FormLabel>
                            <Select
                              onValueChange={field.onChange}
                              value={field.value || 'json'}
                            >
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue placeholder="Select key format" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="json">JSON</SelectItem>
                                <SelectItem value="api_key">API Key</SelectItem>
                              </SelectContent>
                            </Select>
                            <div className="text-[0.8rem] text-muted-foreground">
                              {(field.value || 'json') === 'json'
                                ? 'JSON mode supports manual entry or service account JSON upload.'
                                : 'API Key mode uses a Vertex AI API key directly.'}
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      {/* JSON 模式配置 */}
                      {(form.watch('vertex_key_type') || 'json') === 'json' && (
                        <>
                          {/* 密钥输入方式切换 */}
                          <div className="space-y-3 rounded-lg border p-4">
                            <div className="flex flex-wrap items-center gap-3">
                              <span className="text-sm font-medium">
                                {zh ? '密钥输入方式' : 'Key input method'}
                              </span>
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="button"
                                  variant={
                                    vertexInputMode === 'upload'
                                      ? 'default'
                                      : 'outline'
                                  }
                                  size="sm"
                                  onClick={() => setVertexInputMode('upload')}
                                >
                                  {zh ? '上传文件' : 'File upload'}
                                </Button>
                                <Button
                                  type="button"
                                  variant={
                                    vertexInputMode === 'manual'
                                      ? 'default'
                                      : 'outline'
                                  }
                                  size="sm"
                                  onClick={() => setVertexInputMode('manual')}
                                >
                                  {zh ? '手动输入' : 'Manual entry'}
                                </Button>
                              </div>
                            </div>

                            {/* 文件上传 */}
                            {vertexInputMode === 'upload' && (
                              <div className="space-y-3">
                                <FormLabel>
                                  {zh
                                    ? '密钥文件 (.json) *'
                                    : 'Key file (.json) *'}
                                </FormLabel>
                                <FileUploader
                                  value={vertexAiFiles}
                                  onValueChange={setVertexAiFiles}
                                  onUpload={handleVertexAiFileUpload}
                                  accept={{
                                    'application/json': ['.json'],
                                    'text/json': ['.json'],
                                    'text/plain': ['.json']
                                  }}
                                  maxSize={50 * 1024 * 1024}
                                  maxFiles={100}
                                  multiple={true}
                                  className="w-full"
                                />
                                <div className="text-xs text-muted-foreground">
                                  Click to upload or drag files here. JSON files
                                  only.
                                </div>
                                {/* 文件预览 */}
                                <FilePreviewList
                                  files={parsedFilesPreview}
                                  onClear={() => {
                                    setParsedFilesPreview([]);
                                    setVertexAiFiles([]);
                                  }}
                                  onRemove={handleRemoveFile}
                                />
                              </div>
                            )}

                            {/* 手动输入 */}
                            {vertexInputMode === 'manual' && (
                              <FormField
                                control={form.control}
                                name="vertex_ai_adc"
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel>
                                      Service account JSON credential
                                    </FormLabel>
                                    <FormControl>
                                      <Textarea
                                        className="h-auto max-h-48 min-h-32 resize-none overflow-auto font-mono text-sm"
                                        placeholder='{"type": "service_account", "project_id": "...", ...}'
                                        {...field}
                                        onChange={(e) => {
                                          field.onChange(e);
                                          handleVertexAiAdcChange(
                                            e.target.value
                                          );
                                        }}
                                      />
                                    </FormControl>
                                    <div className="text-[0.8rem] text-muted-foreground">
                                      Paste JSON to auto-extract project_id.
                                    </div>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            )}
                          </div>

                          {/* Vertex AI JSON 模式的批量创建/聚合选项 - 仅在创建模式下显示 */}
                          {channelId === 'create' && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-4">
                              <div className="space-y-0.5">
                                <div className="text-sm font-medium">
                                  Multi-key handling
                                </div>
                                <div className="text-[0.8rem] text-muted-foreground">
                                  How to handle multiple JSON credentials
                                  uploaded or entered.
                                </div>
                              </div>
                              <div className="flex items-center space-x-4">
                                <FormField
                                  control={form.control}
                                  name="batch_create"
                                  render={({ field }) => (
                                    <FormItem className="flex items-center space-x-2">
                                      <Checkbox
                                        id="vertex_json_batch_create"
                                        checked={field.value}
                                        onCheckedChange={field.onChange}
                                      />
                                      <label
                                        htmlFor="vertex_json_batch_create"
                                        className="cursor-pointer text-sm font-medium leading-none"
                                      >
                                        Batch create
                                      </label>
                                    </FormItem>
                                  )}
                                />
                                {form.watch('batch_create') && (
                                  <FormField
                                    control={form.control}
                                    name="aggregate_mode"
                                    render={({ field }) => (
                                      <FormItem className="flex items-center space-x-2">
                                        <Checkbox
                                          id="vertex_json_aggregate_mode"
                                          checked={field.value}
                                          onCheckedChange={field.onChange}
                                        />
                                        <label
                                          htmlFor="vertex_json_aggregate_mode"
                                          className="cursor-pointer text-sm font-medium leading-none"
                                        >
                                          Key aggregate mode
                                        </label>
                                      </FormItem>
                                    )}
                                  />
                                )}
                              </div>
                            </div>
                          )}

                          {/* 提示信息 */}
                          {channelId === 'create' && (
                            <div className="text-[0.8rem] text-muted-foreground">
                              {!form.watch('batch_create')
                                ? '💡 Default: all JSON credentials are aggregated into one channel; keys are rotated automatically.'
                                : form.watch('aggregate_mode')
                                ? '✅ Aggregate mode: all JSON credentials are aggregated into one channel; keys are rotated automatically.'
                                : '📦 Batch create: each JSON credential will create a separate channel.'}
                            </div>
                          )}
                        </>
                      )}

                      {/* API Key 模式配置 */}
                      {form.watch('vertex_key_type') === 'api_key' && (
                        <div className="space-y-4">
                          <FormField
                            control={form.control}
                            name="key"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>API Key *</FormLabel>
                                <FormControl>
                                  <Textarea
                                    placeholder="Enter Vertex AI API Keys (one per line)"
                                    rows={3}
                                    {...field}
                                  />
                                </FormControl>
                                <div className="text-[0.8rem] text-muted-foreground">
                                  Authenticate with Vertex AI API Keys. Multiple
                                  keys are supported (one per line).
                                </div>
                                <FormMessage />
                              </FormItem>
                            )}
                          />

                          {/* Vertex AI API Key 模式的批量创建/聚合选项 - 仅在创建模式下显示 */}
                          {channelId === 'create' && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-4">
                              <div className="space-y-0.5">
                                <div className="text-sm font-medium">
                                  Multi-key handling
                                </div>
                                <div className="text-[0.8rem] text-muted-foreground">
                                  How to handle multiple API keys entered.
                                </div>
                              </div>
                              <div className="flex items-center space-x-4">
                                <FormField
                                  control={form.control}
                                  name="batch_create"
                                  render={({ field }) => (
                                    <FormItem className="flex items-center space-x-2">
                                      <Checkbox
                                        id="vertex_batch_create"
                                        checked={field.value}
                                        onCheckedChange={field.onChange}
                                      />
                                      <label
                                        htmlFor="vertex_batch_create"
                                        className="cursor-pointer text-sm font-medium leading-none"
                                      >
                                        Batch create
                                      </label>
                                    </FormItem>
                                  )}
                                />
                                {form.watch('batch_create') && (
                                  <FormField
                                    control={form.control}
                                    name="aggregate_mode"
                                    render={({ field }) => (
                                      <FormItem className="flex items-center space-x-2">
                                        <Checkbox
                                          id="vertex_aggregate_mode"
                                          checked={field.value}
                                          onCheckedChange={field.onChange}
                                        />
                                        <label
                                          htmlFor="vertex_aggregate_mode"
                                          className="cursor-pointer text-sm font-medium leading-none"
                                        >
                                          Key aggregate mode
                                        </label>
                                      </FormItem>
                                    )}
                                  />
                                )}
                              </div>
                            </div>
                          )}

                          {/* 提示信息 */}
                          <div className="text-[0.8rem] text-muted-foreground">
                            {!form.watch('batch_create')
                              ? '💡 Default: all keys are aggregated into one channel; keys are rotated automatically.'
                              : form.watch('aggregate_mode')
                              ? '✅ Aggregate mode: all keys are aggregated into one channel; keys are rotated automatically.'
                              : '📦 Batch create: each key will create a separate channel.'}
                          </div>
                        </div>
                      )}

                      {/* 部署地区配置 */}
                      <div className="space-y-4 rounded-lg border p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <span className="text-sm font-medium">
                            {zh ? '部署区域' : 'Deployment region'}
                          </span>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant={
                                vertexRegionMode === 'visual'
                                  ? 'default'
                                  : 'outline'
                              }
                              size="sm"
                              onClick={() => setVertexRegionMode('visual')}
                            >
                              {zh ? '可视化' : 'Visual'}
                            </Button>
                            <Button
                              type="button"
                              variant={
                                vertexRegionMode === 'manual'
                                  ? 'default'
                                  : 'outline'
                              }
                              size="sm"
                              onClick={() => setVertexRegionMode('manual')}
                            >
                              {zh ? '手动编辑' : 'Manual edit'}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                // 填入模板
                                form.setValue(
                                  'vertex_model_region',
                                  JSON.stringify(
                                    {
                                      'gemini-2.5-pro': 'us-central1',
                                      'gemini-2.5-flash': 'us-east5'
                                    },
                                    null,
                                    2
                                  )
                                );
                              }}
                            >
                              {zh ? '填入模板' : 'Fill template'}
                            </Button>
                          </div>
                        </div>

                        {/* 可视化模式 */}
                        {vertexRegionMode === 'visual' && (
                          <div className="space-y-4">
                            {/* 默认区域 */}
                            <FormField
                              control={form.control}
                              name="region"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Default region</FormLabel>
                                  <FormControl>
                                    <Input
                                      placeholder="Default region, e.g. us-central1"
                                      {...field}
                                    />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />

                            {/* 模型专用区域 */}
                            <div className="space-y-3">
                              <FormLabel>Model-specific regions</FormLabel>
                              {vertexModelRegions.map((item, index) => (
                                <div
                                  key={index}
                                  className="flex items-center gap-2"
                                >
                                  <Input
                                    placeholder="Model name"
                                    value={item.model}
                                    onChange={(e) => {
                                      const newRegions = [
                                        ...vertexModelRegions
                                      ];
                                      newRegions[index].model = e.target.value;
                                      setVertexModelRegions(newRegions);
                                      updateVertexModelRegionField(newRegions);
                                    }}
                                    className="flex-1"
                                  />
                                  <Input
                                    placeholder="Region"
                                    value={item.region}
                                    onChange={(e) => {
                                      const newRegions = [
                                        ...vertexModelRegions
                                      ];
                                      newRegions[index].region = e.target.value;
                                      setVertexModelRegions(newRegions);
                                      updateVertexModelRegionField(newRegions);
                                    }}
                                    className="flex-1"
                                  />
                                  <Button
                                    type="button"
                                    variant="destructive"
                                    size="sm"
                                    onClick={() => {
                                      const newRegions =
                                        vertexModelRegions.filter(
                                          (_, i) => i !== index
                                        );
                                      setVertexModelRegions(newRegions);
                                      updateVertexModelRegionField(newRegions);
                                    }}
                                  >
                                    Delete
                                  </Button>
                                </div>
                              ))}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setVertexModelRegions([
                                    ...vertexModelRegions,
                                    { model: '', region: '' }
                                  ]);
                                }}
                              >
                                + Add model region
                              </Button>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Set default and model-specific regions.
                            </div>
                          </div>
                        )}

                        {/* 手动编辑模式 */}
                        {vertexRegionMode === 'manual' && (
                          <FormField
                            control={form.control}
                            name="vertex_model_region"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Model region map (JSON)</FormLabel>
                                <FormControl>
                                  <Textarea
                                    className="h-auto min-h-24 resize-none font-mono text-sm"
                                    placeholder='{"gemini-2.5-pro": "us-central1", "gemini-2.5-flash": "us-east5"}'
                                    {...field}
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        )}
                      </div>

                      {/* Google Storage (可选) */}
                      <FormField
                        control={form.control}
                        name="google_storage"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>
                              Google Storage bucket (optional)
                            </FormLabel>
                            <FormControl>
                              <Input
                                placeholder="e.g. gs://ezlinkai-veo322"
                                {...field}
                              />
                            </FormControl>
                            <div className="text-[0.8rem] text-muted-foreground">
                              Storage bucket for Veo3 video generation. Format:
                              gs://bucket-name. Leave blank to use the default.
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </>
                  )}

                  {form.watch('type') === '34' && (
                    <FormField
                      control={form.control}
                      name="user_id"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>User ID</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="User ID that generated the key"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}

                  {/* 可灵渠道专用AK|SK输入 */}
                  {form.watch('type') === '41' && (
                    <FormField
                      control={form.control}
                      name="key"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>API key (Key)</FormLabel>
                          <FormControl>
                            <Textarea
                              placeholder="Enter Kling AI keys, one per line, format: AK|SK"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}

                  <>
                    {/* 批量创建开关 - 仅在创建模式下显示，且排除 Vertex AI API Key 模式（已在上方单独处理） */}
                    {channelId === 'create' &&
                      !(
                        form.watch('type') === '48' &&
                        form.watch('vertex_key_type') === 'api_key'
                      ) && (
                        <>
                          <FormField
                            control={form.control}
                            name="batch_create"
                            render={({ field }) => (
                              <FormItem className="flex flex-wrap items-center justify-between gap-2 space-y-0 rounded-lg border bg-muted/30 p-3">
                                <div className="space-y-1">
                                  <FormLabel>
                                    {zh ? '批量创建' : 'Batch create'}
                                  </FormLabel>
                                  <FormDescription>
                                    {zh
                                      ? '每行填写一个密钥，可选择聚合为同一渠道。'
                                      : 'One key per line. Optionally combine keys in one channel.'}
                                  </FormDescription>
                                </div>
                                <FormControl>
                                  <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                  />
                                </FormControl>
                                {form.watch('batch_create') && (
                                  <FormField
                                    control={form.control}
                                    name="aggregate_mode"
                                    render={({ field: aggregateField }) => (
                                      <FormItem className="flex items-center space-x-2">
                                        <Checkbox
                                          id="aggregate_mode"
                                          checked={aggregateField.value}
                                          onCheckedChange={
                                            aggregateField.onChange
                                          }
                                        />
                                        <label
                                          htmlFor="aggregate_mode"
                                          className="cursor-pointer text-sm font-medium leading-none"
                                        >
                                          {zh
                                            ? '聚合为一个渠道'
                                            : 'Combine keys'}
                                        </label>
                                      </FormItem>
                                    )}
                                  />
                                )}
                              </FormItem>
                            )}
                          />

                          {/* 批量创建进度显示 */}
                          {form.watch('batch_create') &&
                            isSubmitting &&
                            batchProgress.total > 0 && (
                              <div className="rounded border border-green-200 bg-green-50 p-4">
                                <div className="mb-2 flex items-center justify-between">
                                  <span className="text-sm font-medium text-green-800">
                                    Batch create progress
                                  </span>
                                  <span className="text-sm text-green-600">
                                    {batchProgress.current} /{' '}
                                    {batchProgress.total}
                                  </span>
                                </div>
                                <div className="h-2 w-full rounded-full bg-green-200">
                                  <div
                                    className="h-2 rounded-full bg-green-600 transition-all duration-300"
                                    style={{
                                      width: `${
                                        batchProgress.total > 0
                                          ? (batchProgress.current /
                                              batchProgress.total) *
                                            100
                                          : 0
                                      }%`
                                    }}
                                  ></div>
                                </div>
                                <div className="mt-1 text-xs text-green-600">
                                  {batchProgress.current === batchProgress.total
                                    ? 'Done! Redirecting...'
                                    : 'Creating channels in parallel...'}
                                </div>
                              </div>
                            )}
                        </>
                      )}

                    {/* 根据批量创建开关显示不同的密钥输入界面 - 排除 Vertex AI API Key 模式（已在上方单独处理） */}
                    {form.watch('batch_create') &&
                    channelId === 'create' &&
                    !(
                      form.watch('type') === '48' &&
                      form.watch('vertex_key_type') === 'api_key'
                    ) ? (
                      <div className="space-y-4">
                        <FormField
                          control={form.control}
                          name="batch_keys"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>
                                {zh ? '批量密钥' : 'Batch keys'}
                              </FormLabel>
                              <FormControl>
                                <Textarea
                                  className="h-auto max-h-64 min-h-32 resize-none overflow-auto"
                                  placeholder={
                                    zh
                                      ? '每行填写一个密钥'
                                      : 'Enter one key per line.'
                                  }
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Vertex AI 批量JSON文件上传提示 */}
                        {form.watch('type') === '48' && (
                          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 dark:border-blue-800 dark:bg-blue-950">
                            <div className="text-sm text-blue-700 dark:text-blue-300">
                              💡 <strong>Vertex AI tip</strong>: Use the
                              &quot;Vertex AI JSON file upload&quot; section
                              above to upload multiple JSON files in batch.
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      form.watch('type') !== '33' &&
                      form.watch('type') !== '41' &&
                      form.watch('type') !== '48' && (
                        <FormField
                          control={form.control}
                          name="key"
                          render={({ field }) => {
                            // 检查当前渠道是否为多密钥聚合渠道
                            const isMultiKey = (channelData as any)
                              ?.multi_key_info?.is_multi_key;

                            return (
                              <FormItem>
                                <FormLabel>
                                  {isMultiKey
                                    ? zh
                                      ? '密钥管理'
                                      : 'Key management'
                                    : zh
                                    ? 'API 密钥'
                                    : 'API key'}
                                  {isMultiKey && (
                                    <span className="ml-2 text-xs text-blue-600">
                                      {zh
                                        ? '多密钥聚合渠道'
                                        : '(Multi-key aggregate channel)'}
                                    </span>
                                  )}
                                </FormLabel>
                                <FormControl>
                                  {isMultiKey ? (
                                    <div className="space-y-3">
                                      <Textarea
                                        className="h-auto max-h-48 min-h-24 resize-none overflow-auto"
                                        placeholder={
                                          zh
                                            ? '留空保留现有密钥。导入时每行一个，请核对追加或覆盖模式。'
                                            : 'Leave blank to keep existing keys. Enter one new key per line and check the import mode.'
                                        }
                                        {...field}
                                      />

                                      {/* Vertex AI 多密钥JSON文件上传提示 */}
                                      {form.watch('type') === '48' && (
                                        <div className="rounded-lg border border-green-200 bg-green-50 p-3 dark:border-green-800 dark:bg-green-950">
                                          <div className="text-sm text-green-700 dark:text-green-300">
                                            💡 <strong>Vertex AI tip</strong>:
                                            Use the &quot;Vertex AI JSON file
                                            upload&quot; section above to upload
                                            multiple JSON files.
                                            <br />
                                            🔧 Keys will be processed according
                                            to the current edit mode (
                                            {form.watch('batch_import_mode') ===
                                            0
                                              ? 'overwrite'
                                              : 'append'}
                                            ).
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <Input
                                      type="password"
                                      autoComplete="new-password"
                                      spellCheck={false}
                                      placeholder={type2secretPrompt(
                                        form.watch('type')
                                      )}
                                      {...field}
                                    />
                                  )}
                                </FormControl>
                                {isMultiKey && (
                                  <FormDescription>
                                    {zh
                                      ? '追加模式保留已有密钥，覆盖模式将替换全部已有密钥。'
                                      : 'Append keeps existing keys. Overwrite replaces them.'}
                                  </FormDescription>
                                )}
                                <FormMessage />
                              </FormItem>
                            );
                          }}
                        />
                      )
                    )}
                  </>

                  {form.watch('type') === '37' && (
                    <FormField
                      control={form.control}
                      name="user_id"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{zh ? '账号 ID' : 'Account ID'}</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Enter Account ID, e.g. d8d7c61dbc334c32d3ced580e4bf42b4"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                  {/* 多密钥配置选项 - 只在多密钥渠道时显示 */}
                  {((channelData as any)?.multi_key_info?.is_multi_key ||
                    form.watch('aggregate_mode')) && (
                    <div className="grid grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="key_selection_mode"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>
                              {zh ? '密钥选择方式' : 'Key selection mode'}
                            </FormLabel>
                            <Select
                              onValueChange={(value) =>
                                field.onChange(parseInt(value))
                              }
                              value={field.value?.toString()}
                            >
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue placeholder="Select key selection mode" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="0">
                                  {zh ? '轮询' : 'Round-robin'}
                                </SelectItem>
                                <SelectItem value="1">
                                  {zh ? '随机' : 'Random'}
                                </SelectItem>
                              </SelectContent>
                            </Select>
                            <div className="text-[0.8rem] text-muted-foreground">
                              {field.value === 0
                                ? zh
                                  ? '依次轮询各密钥。'
                                  : 'Use keys in order.'
                                : zh
                                ? '随机选择一个密钥。'
                                : 'Pick a key at random.'}
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="batch_import_mode"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>
                              {zh ? '密钥编辑模式' : 'Key edit mode'}
                            </FormLabel>
                            <Select
                              onValueChange={(value) =>
                                field.onChange(parseInt(value))
                              }
                              value={field.value?.toString()}
                            >
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue placeholder="Select key edit mode" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="0">
                                  {zh ? '覆盖' : 'Overwrite'}
                                </SelectItem>
                                <SelectItem value="1">
                                  {zh ? '追加' : 'Append'}
                                </SelectItem>
                              </SelectContent>
                            </Select>
                            <div className="text-[0.8rem] text-muted-foreground">
                              {field.value === 0
                                ? zh
                                  ? '修改时覆盖原有密钥。'
                                  : 'Overwrites existing keys on edit.'
                                : zh
                                ? '修改时追加新密钥。'
                                : 'Appends to existing keys on edit.'}
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  )}
                </section>
              </div>{' '}
              {/* 特殊类型配置 */}
              {(form.watch('type') === '18' ||
                form.watch('type') === '21' ||
                form.watch('type') === '17' ||
                form.watch('type') === '34' ||
                form.watch('type') === '40') && (
                <div className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
                  <h3
                    id="channel-special"
                    className="mb-4 scroll-mt-20 border-b pb-3 text-base font-semibold"
                  >
                    {zh ? '渠道专属配置' : 'Special configuration'}
                  </h3>
                  <div className="space-y-4">
                    {form.watch('type') === '18' && (
                      <FormField
                        control={form.control}
                        name="other"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Spark model version</FormLabel>
                            <FormControl>
                              <Textarea
                                className="h-auto max-h-24 min-h-16 resize-none overflow-auto border-gray-300 focus:border-gray-500"
                                placeholder="Enter Spark model version (from the API URL), e.g. v2.1"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}

                    {form.watch('type') === '21' && (
                      <FormField
                        control={form.control}
                        name="other"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Knowledge base ID</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Enter knowledge base ID, e.g. 123456"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}

                    {form.watch('type') === '17' && (
                      <FormField
                        control={form.control}
                        name="other"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Plugin parameter</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Enter plugin parameter (the value of the X-DashScope-Plugin request header)"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}

                    {form.watch('type') === '34' && (
                      <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-950">
                        <div className="mb-2 flex items-center gap-2">
                          <span className="text-blue-600">ℹ️</span>
                          <span className="font-medium text-blue-800 dark:text-blue-200">
                            Coze configuration notes
                          </span>
                        </div>
                        <p className="text-sm text-blue-700 dark:text-blue-300">
                          For Coze, the model name is the Bot ID. You can add a{' '}
                          <code className="rounded bg-blue-100 px-1 dark:bg-blue-900">
                            bot-
                          </code>
                          prefix, e.g.
                          <code className="rounded bg-blue-100 px-1 dark:bg-blue-900">
                            bot-123456
                          </code>
                        </p>
                      </div>
                    )}

                    {form.watch('type') === '40' && (
                      <div className="rounded-lg border border-green-200 bg-green-50 p-4 dark:border-green-800 dark:bg-green-950">
                        <div className="mb-2 flex items-center gap-2">
                          <span className="text-green-600">ℹ️</span>
                          <span className="font-medium text-green-800 dark:text-green-200">
                            Doubao configuration notes
                          </span>
                        </div>
                        <p className="text-sm text-green-700 dark:text-green-300">
                          For Doubao, you must manually go to the{' '}
                          <a
                            target="_blank"
                            href="https://console.volcengine.com/ark/region:ark+cn-beijing/endpoint"
                            className="text-green-600 underline hover:text-green-800"
                          >
                            Model inference page
                          </a>{' '}
                          to create an inference endpoint. Use the endpoint name
                          as the model name, e.g.
                          <code className="rounded bg-green-100 px-1 dark:bg-green-900">
                            ep-20240608051426-tkxvl
                          </code>
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </TabsContent>
            {showModels && (
              <TabsContent
                forceMount
                value="models"
                className="space-y-5 data-[state=inactive]:hidden"
              >
                <section className={sectionClass}>
                  <h2 id="channel-models" className={headingClass}>
                    <Layers3 />
                    {zh ? '模型配置' : 'Supported models'}
                  </h2>
                  <FormField
                    control={form.control}
                    name="models"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <div tabIndex={-1}>
                            <ChannelModelPicker
                              options={modelOptions}
                              related={relatedModels[form.watch('type')]}
                              selected={field.value ?? []}
                              onChange={field.onChange}
                              fetchModels={fetchUpstreamModels}
                              fetching={isFetchingModels}
                            />
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="customModelName"
                    render={({ field }) => {
                      function addCustom() {
                        const names = field.value
                          ?.split(',')
                          .map((model) => model.trim())
                          .filter(Boolean);
                        if (!names?.length) return;
                        form.setValue(
                          'models',
                          Array.from(new Set([...models, ...names])),
                          { shouldValidate: true, shouldDirty: true }
                        );
                        field.onChange('');
                      }
                      return (
                        <FormItem className="border-t pt-4">
                          <FormLabel>
                            {zh ? '自定义模型' : 'Custom models'}
                          </FormLabel>
                          <div className="flex items-center gap-2">
                            <div className="min-w-0 flex-1">
                              <FormControl>
                                <Input
                                  {...field}
                                  placeholder={
                                    zh
                                      ? '多个模型名称用英文逗号分隔'
                                      : 'Model names separated by commas'
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      addCustom();
                                    }
                                  }}
                                />
                              </FormControl>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={addCustom}
                            >
                              {zh ? '添加模型' : 'Add models'}
                            </Button>
                          </div>
                          <FormMessage />
                        </FormItem>
                      );
                    }}
                  />
                </section>
                <section className={sectionClass}>
                  <h2 className={headingClass}>
                    <Network />
                    {zh ? '映射与请求头' : 'Mapping and headers'}
                  </h2>
                  <FormField
                    control={form.control}
                    name="model_mapping"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <JSONEditor
                            label={zh ? '模型映射' : 'Model mapping'}
                            value={field.value || ''}
                            onChange={field.onChange}
                            placeholder={`Optional. Rewrites model names in request bodies. Format: JSON string.\nExample:\n${JSON.stringify(
                              MODEL_MAPPING_EXAMPLE,
                              null,
                              2
                            )}`}
                            template={MODEL_MAPPING_EXAMPLE}
                            templateLabel={zh ? '填入模板' : 'Fill template'}
                            keyPlaceholder={
                              zh ? '请求模型名称' : 'Requested model name'
                            }
                            valuePlaceholder={
                              zh ? '上游模型名称' : 'Actual model name to use'
                            }
                            extraText={
                              form.watch('type') === '51'
                                ? 'Claude aliases are converted to Vercel model IDs automatically. Add a mapping to override the default target.'
                                : zh
                                ? '将请求模型名映射为上游实际使用的模型名。'
                                : 'Keys are the requested model name, values are the replacement.'
                            }
                            channelModels={form.watch('models') || []}
                            onAddModels={(models) => {
                              const currentModels =
                                form.getValues('models') || [];
                              const merged = Array.from(
                                new Set([...currentModels, ...models])
                              );
                              form.setValue('models', merged, {
                                shouldValidate: true
                              });
                            }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="header_override"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <JSONEditor
                            label={
                              zh ? '自定义请求头' : 'Custom request headers'
                            }
                            value={field.value || ''}
                            onChange={field.onChange}
                            placeholder={`Optional. Add or override HTTP headers for forwarded requests. Format: JSON string.\nExample:\n${JSON.stringify(
                              {
                                'X-Custom-Header': 'custom-value',
                                Authorization: 'Bearer {api_key}'
                              },
                              null,
                              2
                            )}\n\nSupported variable: {api_key} is replaced with the actual API key.`}
                            template={{
                              'X-Custom-Header': 'custom-value',
                              Authorization: 'Bearer {api_key}'
                            }}
                            templateLabel={zh ? '填入模板' : 'Fill template'}
                            keyPlaceholder={zh ? '请求头名称' : 'Header name'}
                            valuePlaceholder={zh ? '请求头值' : 'Header value'}
                            extraText={
                              zh
                                ? '渠道请求头的优先级最高，将覆盖客户端发送的同名请求头。'
                                : 'Channel-level headers take the highest priority and will override any headers from the client.'
                            }
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </section>
              </TabsContent>
            )}
            <TabsContent
              forceMount
              value="routing"
              className="data-[state=inactive]:hidden"
            >
              <div className={columnLayout}>
                <section className={sectionClass}>
                  <h2 className={headingClass} id="channel-routing">
                    <Route />
                    {zh ? '流量分配与计费' : 'Routing and billing'}
                  </h2>
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="priority"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{zh ? '优先级' : 'Priority'}</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min="0"
                              placeholder="0"
                              {...field}
                              value={field.value ?? ''}
                              onChange={(e) => {
                                const value = e.target.value;
                                field.onChange(
                                  value === '' ? undefined : parseInt(value)
                                );
                              }}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="weight"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{zh ? '权重' : 'Weight'}</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min="0"
                              placeholder="0"
                              {...field}
                              value={field.value ?? ''}
                              onChange={(e) => {
                                const value = e.target.value;
                                field.onChange(
                                  value === '' ? undefined : parseInt(value)
                                );
                              }}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={form.control}
                    name="discount"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t.channelForm.discountLabel}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min="0.01"
                            max="1"
                            step="0.01"
                            placeholder={t.channelForm.discountPlaceholder}
                            {...field}
                            value={field.value ?? 1}
                            onChange={(e) => {
                              const value = e.target.value;
                              const parsed = parseFloat(value);
                              field.onChange(
                                value === '' || isNaN(parsed) ? 1 : parsed
                              );
                            }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="billing_tag"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t.channelForm.billingTagLabel}</FormLabel>
                        <FormControl>
                          <Input
                            placeholder={t.channelForm.billingTagPlaceholder}
                            list="channel-billing-tag-options"
                            autoComplete="off"
                            {...field}
                            value={field.value || ''}
                          />
                        </FormControl>
                        <datalist id="channel-billing-tag-options">
                          {billingTagOptions.map((tag) => (
                            <option key={tag} value={tag} />
                          ))}
                        </datalist>
                        <FormDescription>
                          {t.channelForm.billingTagHint}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </section>
                <section className={sectionClass}>
                  <h2 className={headingClass}>
                    <ShieldCheck />
                    {zh ? '可用性与检测' : 'Availability and testing'}
                  </h2>
                  {(['auto_disabled', 'auto_enabled'] as const).map((name) => (
                    <FormField
                      key={name}
                      control={form.control}
                      name={name}
                      render={({ field }) => (
                        <FormItem className="flex items-center justify-between gap-4 space-y-0">
                          <div className="space-y-1">
                            <FormLabel>
                              {name === 'auto_disabled'
                                ? zh
                                  ? '自动禁用'
                                  : 'Auto-disable'
                                : zh
                                ? '自动恢复'
                                : 'Auto-enable'}
                            </FormLabel>
                            <FormDescription>
                              {name === 'auto_disabled'
                                ? zh
                                  ? '渠道出现符合禁用条件的错误时自动停用。'
                                  : 'Disable the channel when a qualifying error occurs.'
                                : zh
                                ? '自动禁用的渠道通过定时测试后恢复使用。'
                                : 'Restore auto-disabled channels after a successful scheduled test.'}
                            </FormDescription>
                          </div>
                          <FormControl>
                            <Switch
                              checked={field.value}
                              onCheckedChange={field.onChange}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  ))}
                  <FormField
                    control={form.control}
                    name="test_model"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{zh ? '测试模型' : 'Test model'}</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            value={field.value ?? ''}
                            placeholder="gpt-4o"
                          />
                        </FormControl>
                        <FormDescription>
                          {zh
                            ? '定时测试时使用。留空则选择首个支持的模型。'
                            : 'Scheduled tests default to the first supported model.'}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {['14', '33', '51'].includes(form.watch('type')) && (
                    <FormField
                      control={form.control}
                      name="support_count_tokens"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-800 dark:bg-blue-950/30">
                          <div className="space-y-0.5">
                            <FormLabel className="text-base">
                              {zh
                                ? '支持 Token 计数'
                                : 'Support token counting'}
                            </FormLabel>
                            <div className="text-[0.8rem] text-muted-foreground">
                              {zh
                                ? '启用前请确认上游支持 /v1/messages/count_tokens 请求。'
                                : 'Make sure the upstream supports /v1/messages/count_tokens.'}
                            </div>
                          </div>
                          <FormControl>
                            <Checkbox
                              checked={field.value}
                              onCheckedChange={field.onChange}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  )}

                  {['14', '33', '48', '51'].includes(form.watch('type')) && (
                    <FormField
                      control={form.control}
                      name="beta_filter_mode"
                      render={({ field }) => (
                        <FormItem className="rounded-lg border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
                          <div className="space-y-0.5">
                            <FormLabel className="text-base">
                              {zh
                                ? 'Beta 标记过滤模式'
                                : 'Beta flag filter mode'}
                            </FormLabel>
                            <div className="text-[0.8rem] text-muted-foreground">
                              Filter incompatible beta flags from clients to
                              prevent 400 errors from upstream.
                            </div>
                          </div>
                          <FormControl>
                            <Select
                              value={field.value || ''}
                              onValueChange={field.onChange}
                            >
                              <SelectTrigger>
                                <SelectValue
                                  placeholder={
                                    zh
                                      ? '不过滤（透传）'
                                      : 'No filter (pass through)'
                                  }
                                />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">
                                  {zh
                                    ? '不过滤（透传）'
                                    : 'No filter (pass through)'}
                                </SelectItem>
                                <SelectItem value="bedrock">
                                  {zh
                                    ? '兼容 AWS Bedrock'
                                    : 'Filter for AWS Bedrock compatibility'}
                                </SelectItem>
                                <SelectItem value="vertex">
                                  {zh
                                    ? '兼容 Vertex AI'
                                    : 'Filter for Vertex AI compatibility'}
                                </SelectItem>
                                <SelectItem value="bedrock_vertex">
                                  {zh
                                    ? '兼容 Bedrock 和 Vertex AI（最严格）'
                                    : 'Bedrock + Vertex AI compatible (strictest)'}
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  )}
                </section>
              </div>
            </TabsContent>
            <TabsContent
              forceMount
              value="patrol"
              className="data-[state=inactive]:hidden"
            >
              <section className={sectionClass}>
                <h2 className={headingClass} id="channel-patrol">
                  <Radio />
                  {zh ? '上游模型巡检' : 'Upstream model checks'}
                </h2>
                {[
                  {
                    label: zh ? '开启上游巡检' : 'Enable upstream checks',
                    description: zh
                      ? '定期检查上游新增或移除的模型。'
                      : 'Periodically check the upstream for added and removed models.',
                    checked: upstreamCheckEnabled,
                    change: setUpstreamCheckEnabled
                  },
                  {
                    label: zh ? '自动添加新模型' : 'Auto-sync new models',
                    description: zh
                      ? '将新发现的模型添加到本渠道。'
                      : 'Add newly detected models to this channel.',
                    checked: upstreamAutoSyncEnabled,
                    change: setUpstreamAutoSyncEnabled
                  },
                  {
                    label: zh
                      ? '自动移除下线模型'
                      : 'Auto-remove discontinued models',
                    description: zh
                      ? '从本渠道移除上游不再提供的模型。'
                      : 'Remove models no longer offered by the upstream.',
                    checked: upstreamAutoDeleteEnabled,
                    change: setUpstreamAutoDeleteEnabled
                  }
                ]
                  .slice(0, upstreamCheckEnabled ? 3 : 1)
                  .map((item) => (
                    <label
                      key={item.label}
                      className="flex cursor-pointer items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <span className="text-sm font-medium">
                          {item.label}
                        </span>
                        <p className="text-muted-foreground">
                          {item.description}
                        </p>
                      </div>
                      <Switch
                        checked={item.checked}
                        onCheckedChange={item.change}
                        aria-label={item.label}
                      />
                    </label>
                  ))}
                {/* 手动检测 - 仅编辑模式 */}
                {channelId && channelId !== 'create' && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isDetecting}
                        onClick={handleDetectUpstream}
                        className="border-indigo-300 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-600 dark:text-indigo-300"
                      >
                        {isDetecting
                          ? zh
                            ? '检测中…'
                            : 'Scanning...'
                          : zh
                          ? '立即检测'
                          : 'Scan now'}
                      </Button>
                      {upstreamDetectResult?.lastCheckTime ? (
                        <span className="text-xs text-muted-foreground">
                          Last scanned:
                          {new Date(
                            upstreamDetectResult.lastCheckTime * 1000
                          ).toLocaleString()}
                        </span>
                      ) : null}
                    </div>

                    {/* 检测结果展示 */}
                    {upstreamDetectResult &&
                      (upstreamDetectResult.addModels.length > 0 ||
                        upstreamDetectResult.removeModels.length > 0) && (
                        <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-4 dark:border-yellow-700 dark:bg-yellow-950/40">
                          <div className="mb-3 font-medium text-yellow-800 dark:text-yellow-200">
                            Pending changes
                          </div>
                          <div className="space-y-3">
                            {upstreamDetectResult.addModels.length > 0 && (
                              <div>
                                <div className="mb-1 flex items-center justify-between">
                                  <span className="text-sm font-medium text-green-700 dark:text-green-400">
                                    ➕ New models (
                                    {upstreamDetectResult.addModels.length})
                                  </span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isApplyingUpstream}
                                    onClick={() =>
                                      handleApplyUpstream(
                                        upstreamDetectResult.addModels,
                                        [],
                                        []
                                      )
                                    }
                                    className="h-6 border-green-300 px-2 text-xs text-green-700 hover:bg-green-50 dark:border-green-600 dark:text-green-300"
                                  >
                                    {zh ? '全部添加' : 'Add all'}
                                  </Button>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {upstreamDetectResult.addModels
                                    .slice(0, 12)
                                    .map((m) => (
                                      <span
                                        key={m}
                                        className="rounded bg-green-100 px-2 py-0.5 text-xs text-green-800 dark:bg-green-900 dark:text-green-200"
                                      >
                                        {m}
                                      </span>
                                    ))}
                                  {upstreamDetectResult.addModels.length >
                                    12 && (
                                    <span className="text-xs text-muted-foreground">
                                      +
                                      {upstreamDetectResult.addModels.length -
                                        12}{' '}
                                      more
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                            {upstreamDetectResult.removeModels.length > 0 && (
                              <div>
                                <div className="mb-1 flex items-center justify-between">
                                  <span className="text-sm font-medium text-red-600 dark:text-red-400">
                                    {zh ? '待移除模型' : 'Models to remove'} (
                                    {upstreamDetectResult.removeModels.length})
                                  </span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isApplyingUpstream}
                                    onClick={() =>
                                      handleApplyUpstream(
                                        [],
                                        upstreamDetectResult.removeModels,
                                        []
                                      )
                                    }
                                    className="h-6 border-red-300 px-2 text-xs text-red-600 hover:bg-red-50 dark:border-red-600 dark:text-red-400"
                                  >
                                    {zh ? '全部移除' : 'Remove all'}
                                  </Button>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {upstreamDetectResult.removeModels
                                    .slice(0, 12)
                                    .map((m) => (
                                      <span
                                        key={m}
                                        className="rounded bg-red-100 px-2 py-0.5 text-xs text-red-700 dark:bg-red-900 dark:text-red-300"
                                      >
                                        {m}
                                      </span>
                                    ))}
                                  {upstreamDetectResult.removeModels.length >
                                    12 && (
                                    <span className="text-xs text-muted-foreground">
                                      +
                                      {upstreamDetectResult.removeModels
                                        .length - 12}{' '}
                                      more
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                            {upstreamDetectResult.addModels.length > 0 &&
                              upstreamDetectResult.removeModels.length > 0 && (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={isApplyingUpstream}
                                  onClick={() =>
                                    handleApplyUpstream(
                                      upstreamDetectResult.addModels,
                                      upstreamDetectResult.removeModels,
                                      []
                                    )
                                  }
                                  className="bg-indigo-600 text-white hover:bg-indigo-700"
                                >
                                  {isApplyingUpstream
                                    ? 'Applying...'
                                    : zh
                                    ? '应用全部变更'
                                    : 'Apply all (add + remove)'}
                                </Button>
                              )}
                          </div>
                        </div>
                      )}

                    {upstreamDetectResult &&
                      upstreamDetectResult.addModels.length === 0 &&
                      upstreamDetectResult.removeModels.length === 0 &&
                      upstreamDetectResult.lastCheckTime > 0 && (
                        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-700 dark:border-green-700 dark:bg-green-950/30 dark:text-green-300">
                          {zh
                            ? '模型列表已与上游同步'
                            : 'Model list is up to date.'}
                        </div>
                      )}
                  </div>
                )}
              </section>
            </TabsContent>
          </Tabs>
        </form>
      </Form>
      {/* 获取上游模型列表弹窗 */}
      <ModelSelectModal
        open={modelSelectModalOpen}
        models={fetchedModels}
        selected={form.getValues('models') || []}
        loading={isFetchingModels}
        onConfirm={handleModelSelectConfirm}
        onCancel={() => setModelSelectModalOpen(false)}
      />
    </div>
  );
}
