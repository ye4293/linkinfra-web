import type { NavItem } from '@/types';

export type User = {
  id: number;
  name: string;
  company: string;
  role: string;
  verified: boolean;
  status: string;
};
export const users: User[] = [
  {
    id: 1,
    name: 'Candice Schiner',
    company: 'Dell',
    role: 'Frontend Developer',
    verified: false,
    status: 'Active'
  },
  {
    id: 2,
    name: 'John Doe',
    company: 'TechCorp',
    role: 'Backend Developer',
    verified: true,
    status: 'Active'
  },
  {
    id: 3,
    name: 'Alice Johnson',
    company: 'WebTech',
    role: 'UI Designer',
    verified: true,
    status: 'Active'
  },
  {
    id: 4,
    name: 'David Smith',
    company: 'Innovate Inc.',
    role: 'Fullstack Developer',
    verified: false,
    status: 'Inactive'
  },
  {
    id: 5,
    name: 'Emma Wilson',
    company: 'TechGuru',
    role: 'Product Manager',
    verified: true,
    status: 'Active'
  },
  {
    id: 6,
    name: 'James Brown',
    company: 'CodeGenius',
    role: 'QA Engineer',
    verified: false,
    status: 'Active'
  },
  {
    id: 7,
    name: 'Laura White',
    company: 'SoftWorks',
    role: 'UX Designer',
    verified: true,
    status: 'Active'
  },
  {
    id: 8,
    name: 'Michael Lee',
    company: 'DevCraft',
    role: 'DevOps Engineer',
    verified: false,
    status: 'Active'
  },
  {
    id: 9,
    name: 'Olivia Green',
    company: 'WebSolutions',
    role: 'Frontend Developer',
    verified: true,
    status: 'Active'
  },
  {
    id: 10,
    name: 'Robert Taylor',
    company: 'DataTech',
    role: 'Data Analyst',
    verified: false,
    status: 'Active'
  }
];

export type Product = {
  photo_url: string;
  name: string;
  description: string;
  created_at: string;
  price: number;
  id: number;
  category: string;
  updated_at: string;
};

export type ConsoleLink = Required<
  Pick<NavItem, 'href' | 'title' | 'icon' | 'roles'>
> &
  Pick<NavItem, 'mainAccountOnly' | 'requiresTeam'>;

export type NavGroup = { title: string; items: ConsoleLink[] };

const allRoles = [1, 10, 100];
const admins = [10, 100];
const root = [100];

export const navItems: NavGroup[] = [
  {
    title: 'Overview',
    items: [
      {
        title: 'Dashboard',
        href: '/dashboard',
        icon: 'dashboard',
        roles: allRoles
      },
      {
        title: 'Usage',
        href: '/dashboard/log',
        icon: 'usage',
        roles: allRoles
      },
      {
        title: 'Statistics',
        href: '/dashboard/statistics',
        icon: 'chart',
        roles: allRoles
      }
    ]
  },
  {
    title: 'Build',
    items: [
      {
        title: 'Playground',
        href: '/dashboard/playground',
        icon: 'playground',
        roles: allRoles
      },
      { title: 'Keys', href: '/dashboard/token', icon: 'key', roles: allRoles },
      {
        title: 'Images',
        href: '/dashboard/image',
        icon: 'images',
        roles: allRoles
      },
      {
        title: 'Videos',
        href: '/dashboard/video',
        icon: 'video',
        roles: allRoles
      }
    ]
  },
  {
    title: 'Finance',
    items: [
      {
        title: 'Top up',
        href: '/dashboard/topup',
        icon: 'wallet',
        roles: allRoles,
        mainAccountOnly: true
      },
      {
        title: 'Orders & receipts',
        href: '/dashboard/orders',
        icon: 'receipt',
        roles: allRoles,
        mainAccountOnly: true
      },
      {
        title: 'Referrals',
        href: '/dashboard/referrals',
        icon: 'gift',
        roles: allRoles,
        mainAccountOnly: true
      }
    ]
  },
  {
    title: 'Account',
    items: [
      {
        title: 'Team',
        href: '/dashboard/team',
        icon: 'team',
        roles: allRoles,
        mainAccountOnly: true,
        requiresTeam: true
      },
      {
        title: 'Profile',
        href: '/dashboard/profile',
        icon: 'user',
        roles: allRoles
      },
      {
        title: 'Security',
        href: '/dashboard/security',
        icon: 'shield',
        roles: allRoles
      },
      {
        title: 'Access tokens',
        href: '/dashboard/access-tokens',
        icon: 'accessToken',
        roles: allRoles
      }
    ]
  },
  {
    title: 'Administration',
    items: [
      {
        title: 'Channel',
        href: '/dashboard/channel',
        icon: 'channel',
        roles: admins
      },
      {
        title: 'User',
        href: '/dashboard/user',
        icon: 'accounts',
        roles: admins
      },
      {
        title: 'Audit log',
        href: '/dashboard/audit',
        icon: 'audit',
        roles: admins
      }
    ]
  },
  {
    title: 'Settings',
    items: [
      {
        title: 'System settings',
        href: '/dashboard/setting',
        icon: 'setting',
        roles: root
      },
      {
        title: 'Payment settings',
        href: '/dashboard/setting/payment',
        icon: 'billing',
        roles: root
      },
      {
        title: 'Groups & model pricing',
        href: '/dashboard/setting/pricing',
        icon: 'pricing',
        roles: root
      },
      {
        title: 'Discount settings',
        href: '/dashboard/setting/discount',
        icon: 'discount',
        roles: root
      },
      {
        title: 'Model settings',
        href: '/dashboard/setting/model',
        icon: 'model',
        roles: root
      }
    ]
  },
  {
    title: 'Support',
    items: [
      {
        title: 'Getting started',
        href: '/getting-started',
        icon: 'guide',
        roles: allRoles
      },
      { title: 'API docs', href: '/docs', icon: 'docs', roles: allRoles }
    ]
  }
];

export function isCurrentLink(path: string, href: string) {
  if (href === '/dashboard' || href === '/dashboard/setting')
    return path === href;
  return path === href || path.startsWith(href + '/');
}
