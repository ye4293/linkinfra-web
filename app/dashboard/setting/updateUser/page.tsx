import { redirect } from 'next/navigation';

// 保留旧的个人设置链接。
export default function PersonalSettingsPage() {
  redirect('/dashboard/profile');
}
