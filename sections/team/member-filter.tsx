'use client';

import { useQueryState } from 'nuqs';
import { useCallback, useMemo } from 'react';
import { useText } from '@/components/locale-text';
import { DataTableSingleFilterBox } from '@/components/ui/table/data-table-single-filter-box';
import { searchParams } from '@/lib/searchparams';
import { TeamMember } from '@/lib/team';
import { memberLabel } from './hooks';

/**
 * 按成员筛选，值是成员账号的 id，存在地址栏的 member 参数里（成员列表里的“查看用量”
 * 就是带着它跳过来的）。不是数字的值当作没有筛选。
 */
export function useMemberFilter() {
  const [raw, setRaw] = useQueryState(
    'member',
    searchParams.member.withOptions({ shallow: true }).withDefault('')
  );
  const [, setPage] = useQueryState(
    'page',
    searchParams.page.withOptions({ shallow: true }).withDefault(1)
  );
  const member = /^\d+$/.test(raw) ? raw : '';
  const setMember = useCallback(
    (value: string | null) => {
      // 换了成员之后回到第一页
      void setPage(1);
      return setRaw(value);
    },
    [setPage, setRaw]
  );
  return { member, setMember };
}

export function MemberFilter({
  members,
  member,
  setMember
}: {
  members: TeamMember[];
  member: string;
  setMember: (value: string | null) => Promise<URLSearchParams>;
}) {
  const tr = useText();
  const options = useMemo(() => {
    const list = members.map((item) => ({
      value: String(item.id),
      label: memberLabel(item)
    }));
    // 地址栏里的成员不在列表里（已经删除的成员）：仍然给它一个可以取消的选项
    if (member && !list.some((option) => option.value === member))
      list.unshift({
        value: member,
        label: tr('Member #{id}', { id: member })
      });
    return list;
  }, [members, member, tr]);

  return (
    <DataTableSingleFilterBox
      filterKey="member"
      title={tr('Member')}
      options={options}
      setFilterValue={(value) =>
        setMember(typeof value === 'function' ? value(member) : value)
      }
      filterValue={member}
    />
  );
}
