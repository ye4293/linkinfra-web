'use client';

import { useLocale } from '@/components/providers/locale-provider';
import React, { useState, useEffect, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger
} from '@/components/ui/accordion';
import { Search, Loader2 } from 'lucide-react';

// 模型分类规则
const MODEL_CATEGORIES: Record<
  string,
  { label: string; match: (model: string) => boolean }
> = {
  openai: {
    label: 'OpenAI',
    match: (model) => {
      const m = model.toLowerCase();
      return (
        m.includes('gpt') ||
        m.includes('dall-e') ||
        m.includes('whisper') ||
        m.includes('tts-1') ||
        m.includes('text-embedding-3') ||
        m.includes('text-moderation') ||
        m.includes('babbage') ||
        m.includes('davinci') ||
        m.includes('curie') ||
        m.includes('ada') ||
        m.startsWith('o1') ||
        m.startsWith('o3') ||
        m.startsWith('o4')
      );
    }
  },
  anthropic: {
    label: 'Anthropic',
    match: (model) => model.toLowerCase().includes('claude')
  },
  gemini: {
    label: 'Gemini',
    match: (model) => {
      const m = model.toLowerCase();
      return (
        m.includes('gemini') || m.includes('gemma') || m.includes('learnlm')
      );
    }
  },
  deepseek: {
    label: 'DeepSeek',
    match: (model) => model.toLowerCase().includes('deepseek')
  },
  zhipu: {
    label: 'ZAI',
    match: (model) => {
      const m = model.toLowerCase();
      return (
        m.includes('glm') || m.includes('chatglm') || m.includes('cogview')
      );
    }
  },
  qwen: {
    label: 'Qwen',
    match: (model) => model.toLowerCase().includes('qwen')
  },
  moonshot: {
    label: 'Moonshot',
    match: (model) => {
      const m = model.toLowerCase();
      return m.includes('moonshot') || m.includes('kimi');
    }
  },
  minimax: {
    label: 'MiniMax',
    match: (model) => {
      const m = model.toLowerCase();
      return m.includes('abab') || m.includes('minimax');
    }
  },
  mistral: {
    label: 'Mistral',
    match: (model) => {
      const m = model.toLowerCase();
      return (
        m.includes('mistral') ||
        m.includes('codestral') ||
        m.includes('pixtral')
      );
    }
  },
  xai: {
    label: 'xAI',
    match: (model) => model.toLowerCase().includes('grok')
  },
  llama: {
    label: 'Llama',
    match: (model) => model.toLowerCase().includes('llama')
  },
  cohere: {
    label: 'Cohere',
    match: (model) => {
      const m = model.toLowerCase();
      return (
        m.includes('command') || m.includes('c4ai-') || m.includes('embed-')
      );
    }
  }
};

// 对模型进行分类
const categorizeModels = (models: string[]) => {
  const categorized: Record<string, { label: string; models: string[] }> = {};
  const uncategorized: string[] = [];

  models.forEach((model) => {
    let found = false;
    for (const [key, category] of Object.entries(MODEL_CATEGORIES)) {
      if (category.match(model)) {
        if (!categorized[key]) {
          categorized[key] = {
            label: category.label,
            models: []
          };
        }
        categorized[key].models.push(model);
        found = true;
        break;
      }
    }
    if (!found) {
      uncategorized.push(model);
    }
  });

  // 添加"其他"分类
  if (uncategorized.length > 0) {
    categorized['other'] = {
      label: 'Other',
      models: uncategorized
    };
  }

  return categorized;
};

interface ModelSelectModalProps {
  open: boolean;
  models: string[];
  selected: string[];
  loading?: boolean;
  onConfirm: (selectedModels: string[]) => void;
  onCancel: () => void;
}

export const ModelSelectModal: React.FC<ModelSelectModalProps> = ({
  open,
  models = [],
  selected = [],
  loading = false,
  onConfirm,
  onCancel
}) => {
  const zh = useLocale().lang === 'zh';
  const [checkedList, setCheckedList] = useState<string[]>([]);
  const [keyword, setKeyword] = useState('');
  const [preferredTab, setActiveTab] = useState('new');

  // 已选中的模型集合
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  // 过滤后的模型
  const filteredModels = useMemo(() => {
    return models.filter((m) =>
      String(m || '')
        .toLowerCase()
        .includes(keyword.toLowerCase())
    );
  }, [models, keyword]);

  // 分类模型：新获取的模型和已有模型
  const newModels = useMemo(() => {
    return filteredModels.filter((model) => !selectedSet.has(model));
  }, [filteredModels, selectedSet]);

  const existingModels = useMemo(() => {
    return filteredModels.filter((model) => selectedSet.has(model));
  }, [filteredModels, selectedSet]);

  const activeTab = !newModels.length
    ? 'existing'
    : !existingModels.length
    ? 'new'
    : preferredTab;

  // 按厂商分类
  const newModelsByCategory = useMemo(
    () => categorizeModels(newModels),
    [newModels]
  );
  const existingModelsByCategory = useMemo(
    () => categorizeModels(existingModels),
    [existingModels]
  );

  // 同步外部选中值
  useEffect(() => {
    if (open) {
      setCheckedList([...selected]);
      // 设置默认 tab
      setKeyword('');
      setActiveTab(
        models.some((model) => !selectedSet.has(model)) ? 'new' : 'existing'
      );
    }
  }, [open, selected, models, selectedSet]);

  const handleConfirm = () => {
    onConfirm(checkedList);
  };

  // 切换单个模型选中状态
  const toggleModel = (model: string) => {
    setCheckedList((prev) => {
      if (prev.includes(model)) {
        return prev.filter((m) => m !== model);
      } else {
        return [...prev, model];
      }
    });
  };

  // 分类全选/取消全选
  const handleCategoryToggle = (
    categoryModels: string[],
    isChecked: boolean
  ) => {
    setCheckedList((prev) => {
      if (isChecked) {
        const newSet = new Set(prev);
        categoryModels.forEach((model) => newSet.add(model));
        return Array.from(newSet);
      } else {
        return prev.filter((model) => !categoryModels.includes(model));
      }
    });
  };

  // 检查分类是否全选
  const isCategoryAllSelected = (categoryModels: string[]) => {
    return (
      categoryModels.length > 0 &&
      categoryModels.every((model) => checkedList.includes(model))
    );
  };

  // 检查分类是否部分选中
  const isCategoryIndeterminate = (categoryModels: string[]) => {
    const selectedCount = categoryModels.filter((model) =>
      checkedList.includes(model)
    ).length;
    return selectedCount > 0 && selectedCount < categoryModels.length;
  };

  // 渲染分类模型列表
  const renderCategoryModels = (
    modelsByCategory: Record<string, { label: string; models: string[] }>,
    keyPrefix: string
  ) => {
    const categoryEntries = Object.entries(modelsByCategory);
    if (categoryEntries.length === 0) {
      return (
        <div className="flex items-center justify-center py-8 text-muted-foreground">
          {zh ? '没有匹配的模型' : 'No models.'}
        </div>
      );
    }

    return (
      <Accordion type="multiple" defaultValue={categoryEntries.map(([k]) => k)}>
        {categoryEntries.map(([key, categoryData]) => {
          const selectedCount = categoryData.models.filter((m) =>
            checkedList.includes(m)
          ).length;

          return (
            <AccordionItem key={`${keyPrefix}-${key}`} value={key}>
              <div className="flex items-center gap-2 px-1 [&>h3]:min-w-0 [&>h3]:flex-1">
                <Checkbox
                  aria-label={categoryData.label}
                  checked={
                    isCategoryIndeterminate(categoryData.models)
                      ? 'indeterminate'
                      : isCategoryAllSelected(categoryData.models)
                  }
                  onCheckedChange={(checked) =>
                    handleCategoryToggle(categoryData.models, checked === true)
                  }
                />
                <AccordionTrigger className="min-w-0 gap-2 py-3 hover:no-underline">
                  <span className="truncate">
                    {key === 'other' && zh ? '其他' : categoryData.label}
                  </span>
                  <span className="ml-auto text-xs font-normal tabular-nums text-muted-foreground">
                    {selectedCount} / {categoryData.models.length}
                  </span>
                </AccordionTrigger>
              </div>
              <AccordionContent>
                <div className="grid grid-cols-1 gap-1 py-1 sm:grid-cols-2 lg:grid-cols-3">
                  {categoryData.models.map((model) => (
                    <label
                      key={model}
                      className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md p-2 hover:bg-muted"
                    >
                      <Checkbox
                        checked={checkedList.includes(model)}
                        onCheckedChange={() => toggleModel(model)}
                      />
                      <span className="truncate text-sm" title={model}>
                        {model}
                      </span>
                    </label>
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>
          );
        })}
      </Accordion>
    );
  };

  // 当前 tab 的模型
  const currentModels = activeTab === 'new' ? newModels : existingModels;
  const currentSelectedCount = currentModels.filter((m) =>
    checkedList.includes(m)
  ).length;

  // 全选当前 tab
  const handleSelectAllCurrent = (isChecked: boolean) => {
    handleCategoryToggle(currentModels, isChecked);
  };

  const isAllCurrentSelected =
    currentModels.length > 0 &&
    currentModels.every((m) => checkedList.includes(m));
  const isCurrentIndeterminate =
    currentSelectedCount > 0 && currentSelectedCount < currentModels.length;

  return (
    <Dialog open={open} onOpenChange={onCancel}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col overflow-auto rounded-xl p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-6 text-base">
            <span>{zh ? '选择上游模型' : 'Select models'}</span>
            <Badge variant="secondary">{models.length}</Badge>
          </DialogTitle>
        </DialogHeader>

        {/* 搜索框 */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder={zh ? '搜索模型' : 'Search models...'}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            className="pl-9"
          />
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            <span className="ml-2 text-muted-foreground">
              {zh ? '加载中…' : 'Loading...'}
            </span>
          </div>
        ) : (
          <>
            {/* Tab 切换 */}
            <Tabs
              className="flex min-h-24 flex-col"
              value={activeTab}
              onValueChange={setActiveTab}
            >
              <TabsList className="grid w-full shrink-0 grid-cols-2">
                <TabsTrigger
                  className="px-1 text-xs sm:text-sm"
                  value="new"
                  disabled={newModels.length === 0}
                >
                  {zh ? '新增模型' : 'New models'} ({newModels.length})
                </TabsTrigger>
                <TabsTrigger
                  className="px-1 text-xs sm:text-sm"
                  value="existing"
                  disabled={existingModels.length === 0}
                >
                  {zh ? '已有模型' : 'Existing models'} ({existingModels.length}
                  )
                </TabsTrigger>
              </TabsList>

              {/* 模型列表 */}
              <div className="max-h-[400px] overflow-y-auto">
                <TabsContent value="new" className="m-0">
                  {renderCategoryModels(newModelsByCategory, 'new')}
                </TabsContent>
                <TabsContent value="existing" className="m-0">
                  {renderCategoryModels(existingModelsByCategory, 'existing')}
                </TabsContent>
              </div>
            </Tabs>

            {/* 底部统计 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
              <div className="text-sm text-muted-foreground">
                {zh ? '已选' : 'Selected'} {currentSelectedCount} /{' '}
                {currentModels.length}
              </div>
              <label className="flex cursor-pointer items-center gap-2">
                <Checkbox
                  checked={
                    isCurrentIndeterminate
                      ? 'indeterminate'
                      : isAllCurrentSelected
                  }
                  onCheckedChange={(checked) =>
                    handleSelectAllCurrent(checked as boolean)
                  }
                />
                <span className="text-sm">
                  {zh ? '全选当前列表' : 'Select current list'}
                </span>
              </label>
            </div>
          </>
        )}

        <DialogFooter className="flex-row justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            {zh ? '取消' : 'Cancel'}
          </Button>
          <Button onClick={handleConfirm} disabled={loading}>
            {zh ? '确认' : 'Confirm'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ModelSelectModal;
