import { matchPath } from 'react-router';
import type { ComponentType, SVGProps } from 'react';
import {
  BriefcaseIcon,
  ClipboardCheckIcon,
  DocumentIcon,
  GridIcon,
  InboxIcon,
  SlidersIcon,
  SparkleIcon,
  UsersIcon,
  VideoIcon,
} from '@/components/common/icons';
import { t, type MessageKey } from '@/i18n';
import { paths } from '@/routes/paths';
import type { Role } from '@/types/common';

export const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

export interface SidebarItem {
  to: string;
  label: MessageKey;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  end?: boolean;
  badge?: 'offers';
  accent?: 'ai';
  match?: (pathname: string, search: string) => boolean;
}

export interface SidebarGroup {
  id: string;
  label?: MessageKey;
  items: SidebarItem[];
}

export const SIDEBAR_GROUPS: Record<Role, SidebarGroup[]> = {
  seeker: [
    {
      id: 'overview',
      items: [
        {
          to: paths.seeker.recommended,
          label: 'm6.nav.dashboard',
          icon: GridIcon,
          end: true,
        },
      ],
    },
    {
      id: 'jobs',
      label: 'm6.sidebar.groupJobs',
      items: [
        {
          to: paths.seeker.jobs,
          label: 'm6.nav.aiJobs',
          icon: SparkleIcon,
          accent: 'ai',
          match: (p) => p === paths.seeker.jobs || Boolean(matchPath(paths.seeker.jobPrep, p)),
        },
        {
          to: paths.jobs,
          label: 'm6.sidebar.browseJobs',
          icon: BriefcaseIcon,
          match: (p) => under(p, '/jobs') || under(p, '/companies'),
        },
        {
          to: paths.seeker.applications,
          label: 'm6.nav.applications',
          icon: ClipboardCheckIcon,
          match: (p) => under(p, paths.seeker.applications),
        },
        {
          to: paths.seeker.offers,
          label: 'm6.nav.offers',
          icon: InboxIcon,
          badge: 'offers',
          match: (p) => under(p, paths.seeker.offers),
        },
      ],
    },
    {
      id: 'ai',
      label: 'm6.sidebar.groupAiPrep',
      items: [
        {
          to: paths.seeker.cv,
          label: 'm6.nav.aiCvAnalysis',
          icon: DocumentIcon,
          match: (p) => under(p, paths.seeker.cv),
        },
        {
          to: paths.seeker.interviews,
          label: 'm6.nav.aiInterviews',
          icon: VideoIcon,
          match: (p) => under(p, paths.seeker.interviews),
        },
      ],
    },
  ],
  company: [
    {
      id: 'overview',
      items: [
        {
          to: paths.company.jobs,
          label: 'm6.nav.dashboard',
          icon: GridIcon,
          match: (p) => p === paths.company.jobs,
        },
      ],
    },
    {
      id: 'hiring',
      label: 'm6.sidebar.groupHiring',
      items: [
        {
          to: paths.company.candidatesList,
          label: 'm6.nav.candidates',
          icon: UsersIcon,
          match: (p) => under(p, paths.company.candidatesList) || p.includes('/applicants'),
        },
        {
          to: paths.company.candidates,
          label: 'm6.nav.talentPool',
          icon: SparkleIcon,
          accent: 'ai',
          match: (p) => under(p, paths.company.candidates) || under(p, paths.company.offers) || p.endsWith('/talent'),
        },
        {
          to: paths.company.interviews,
          label: 'm6.nav.aiInterviews',
          icon: VideoIcon,
          match: (p) => under(p, paths.company.interviews),
        },
        {
          to: paths.company.criteria,
          label: 'm6.nav.criteriaJobs',
          icon: SlidersIcon,
          match: (p) =>
            under(p, paths.company.criteria) || (p.startsWith('/company/jobs/') && p.endsWith('/edit')) || p === paths.company.jobNew,
        },
      ],
    },
  ],
};

/** The top bar title for a page of the signed-in shell. */
export function headerMetaFor(role: Role, pathname: string): { title: string } {
  // Public browsing pages share the shell; name the page itself instead of the dashboard fallback
  if (pathname === paths.jobs) return { title: t('m6.sidebar.browseJobs') };
  if (under(pathname, '/jobs')) return { title: t('page.public.jobDetail.title') };
  if (under(pathname, '/companies')) return { title: t('page.public.companyPublic.title') };
  if (role === 'company') {
    if (pathname === paths.company.jobs) {
      return { title: '' };
    }
    if (under(pathname, paths.company.candidatesList) || pathname.includes('/applicants')) {
      if (pathname.includes('/compare')) {
        return { title: t('compare.title') };
      }
      return { title: t('m6.nav.candidates') };
    }
    if (under(pathname, paths.company.candidates) || under(pathname, paths.company.offers) || pathname.endsWith('/talent')) {
      return { title: t('m6.nav.talentPool') };
    }
    if (under(pathname, paths.company.interviews)) {
      return { title: t('m6.nav.aiInterviews') };
    }
    if (under(pathname, paths.company.criteria)) {
      return { title: t('m6.nav.criteriaJobs') };
    }
    if (pathname === paths.company.jobNew) {
      return { title: t('editor.newTitle') };
    }
    if (pathname.startsWith('/company/jobs/') && pathname.endsWith('/edit')) {
      return { title: t('jobTabs.edit') };
    }
    if (under(pathname, paths.company.profile)) {
      return { title: t('m6.nav.settings') };
    }
    return { title: t('m6.nav.dashboard') };
  }

  if (pathname === paths.seeker.recommended) {
    return { title: '' };
  }
  if (matchPath(paths.seeker.jobPrep, pathname)) {
    return { title: t('page.seeker.jobPrep.title') };
  }
  if (under(pathname, paths.seeker.jobs)) {
    return { title: t('m6.nav.aiJobs') };
  }
  if (under(pathname, paths.seeker.cv)) {
    return { title: t('m6.nav.aiCvAnalysis') };
  }
  if (under(pathname, paths.seeker.applications)) {
    return { title: t('m6.nav.applications') };
  }
  if (under(pathname, paths.seeker.offers)) {
    return { title: t('m6.nav.offers') };
  }
  if (under(pathname, paths.seeker.interviews)) {
    return { title: t('m6.nav.aiInterviews') };
  }
  if (under(pathname, paths.seeker.settings) || under(pathname, paths.seeker.account) || under(pathname, paths.seeker.preferences)) {
    return { title: t('m6.nav.settings') };
  }
  return { title: t('m6.nav.dashboard') };
}
