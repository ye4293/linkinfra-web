import { searchParamsCache } from '@/lib/searchparams';
import { AuditListingPage } from '@/sections/audit/views/listing-page';
import { SearchParams } from 'nuqs/parsers';
import React from 'react';

type pageProps = {
  searchParams: SearchParams;
};

export const metadata = {
  title: 'Audit log'
};

// 审计日志：谁、从哪里、对什么做了什么、结果如何。
// 数据在浏览器里取（经过本站的代理 app/api/audit/events），后端只让管理员和 root 访问；
// 非管理员直接打开会看到无权限的提示。
export default async function Page({ searchParams }: pageProps) {
  searchParamsCache.parse(searchParams);

  return <AuditListingPage />;
}
