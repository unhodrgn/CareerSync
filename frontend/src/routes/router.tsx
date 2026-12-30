import { cloneElement, lazy, Suspense, type ReactElement } from 'react';
import { createBrowserRouter } from 'react-router';
import RequireRole from '@/auth/RequireRole';
import BrowseLayout from '@/components/layout/BrowseLayout';
import RouteError from '@/components/common/RouteError';
import { Loading } from '@/components/common/States';
import CompanyLayout from '@/components/layout/CompanyLayout';
import PublicLayout from '@/components/layout/PublicLayout';
import SeekerLayout from '@/components/layout/SeekerLayout';
import { useLocale, type MessageKey } from '@/i18n';
import Home from '@/pages/public/Home';
import { paths } from './paths';
import type { RouteHandle } from './title';

const ApplicantComparison = lazy(() => import('@/pages/company/ApplicantComparison'));
const AiCandidates = lazy(() => import('@/pages/company/AiCandidates'));
const Applicants = lazy(() => import('@/pages/company/Applicants'));
const CompanyInterviews = lazy(() => import('@/pages/company/Interviews'));
const CompanyProfile = lazy(() => import('@/pages/company/CompanyProfile'));
const JobEditor = lazy(() => import('@/pages/company/JobEditor'));
const CompanyJobList = lazy(() => import('@/pages/company/JobList'));
const Talent = lazy(() => import('@/pages/company/Talent'));
const CompanyPublic = lazy(() => import('@/pages/public/CompanyPublic'));
const Consent = lazy(() => import('@/pages/public/Consent'));
const JobDetail = lazy(() => import('@/pages/public/JobDetail'));
const BrowseJobs = lazy(() => import('@/pages/public/BrowseJobs'));
const Login = lazy(() => import('@/pages/public/Login'));
const NotFound = lazy(() => import('@/pages/public/NotFound'));
const Register = lazy(() => import('@/pages/public/Register'));
const Applications = lazy(() => import('@/pages/seeker/Applications'));
const Cv = lazy(() => import('@/pages/seeker/Cv'));
const Dashboard = lazy(() => import('@/pages/seeker/Dashboard'));
const SeekerInterviews = lazy(() => import('@/pages/seeker/Interviews'));
const JobPrep = lazy(() => import('@/pages/seeker/JobPrep'));
const Offers = lazy(() => import('@/pages/seeker/Offers'));
const RecommendedJobs = lazy(() => import('@/pages/seeker/RecommendedJobs'));
const Settings = lazy(() => import('@/pages/seeker/Settings'));

// Clones the static route element when locale changes so every page re-renders with updated t() calls without remounting.
function LocalePage({ element }: { element: ReactElement }) {
  useLocale();
  return cloneElement(element);
}

const withSuspense = (node: ReactElement) => (
  <Suspense fallback={<Loading rows={6} branded />}>
    <LocalePage element={node} />
  </Suspense>
);

const page = (title: MessageKey, description: MessageKey): RouteHandle => ({ title, description });

const pageError = <RouteError inShell />;
const standaloneError = <RouteError />;

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      { path: paths.home, element: <LocalePage element={<Home />} />, handle: page('landingSaas.hero.title', 'meta.home') },
      {
        path: paths.login,
        element: withSuspense(<Login />),
        handle: page('page.public.login.title', 'meta.login'),
        errorElement: standaloneError,
      },
      {
        path: paths.register,
        element: withSuspense(<Register />),
        handle: page('page.public.register.title', 'meta.register'),
        errorElement: standaloneError,
      },
      {
        element: <RequireRole />,
        errorElement: standaloneError,
        children: [{ path: paths.consent, element: withSuspense(<Consent />), handle: page('page.public.consent.title', 'meta.consent') }],
      },
    ],
  },
  {
    element: <BrowseLayout />,
    errorElement: standaloneError,
    children: [
      {
        errorElement: pageError,
        children: [
          { path: paths.jobs, element: withSuspense(<BrowseJobs />), handle: page('page.public.jobList.title', 'meta.jobs') },
          { path: paths.jobDetail, element: withSuspense(<JobDetail />), handle: page('page.public.jobDetail.title', 'meta.job') },
          {
            element: <RequireRole />,
            children: [
              {
                path: paths.companyPublic,
                element: withSuspense(<CompanyPublic />),
                handle: page('page.public.companyPublic.title', 'meta.company'),
              },
            ],
          },
        ],
      },
    ],
  },
  {
    element: <RequireRole role="seeker" />,
    errorElement: standaloneError,
    children: [
      {
        element: <SeekerLayout />,
        children: [
          {
            errorElement: pageError,
            children: [
              { path: paths.seeker.recommended, element: withSuspense(<Dashboard />), handle: page('m6.nav.dashboard', 'meta.sDashboard') },
              { path: paths.seeker.jobs, element: withSuspense(<RecommendedJobs />), handle: page('m6.nav.aiJobs', 'meta.sJobs') },
              {
                path: paths.seeker.interviews,
                element: withSuspense(<SeekerInterviews />),
                handle: page('page.seeker.interviews.title', 'meta.sInterviews'),
              },
              { path: paths.seeker.cv, element: withSuspense(<Cv />), handle: page('m6.nav.aiCvAnalysis', 'meta.sCv') },
              {
                path: paths.seeker.applications,
                element: withSuspense(<Applications />),
                handle: page('page.seeker.applications.title', 'meta.sApplications'),
              },
              { path: paths.seeker.offers, element: withSuspense(<Offers />), handle: page('page.seeker.offers.title', 'meta.sOffers') },
              {
                path: paths.seeker.preferences,
                element: withSuspense(<Settings initialTab="preferences" />),
                handle: page('page.seeker.preferences.title', 'meta.sPreferences'),
              },
              {
                path: paths.seeker.account,
                element: withSuspense(<Settings initialTab="account" />),
                handle: page('page.seeker.account.title', 'meta.sAccount'),
              },
              {
                path: paths.seeker.settings,
                element: withSuspense(<Settings />),
                handle: page('page.seeker.settings.title', 'meta.sSettings'),
              },
              { path: paths.seeker.jobPrep, element: withSuspense(<JobPrep />), handle: page('page.seeker.jobPrep.title', 'meta.sPrep') },
            ],
          },
        ],
      },
    ],
  },
  {
    element: <RequireRole role="company" />,
    errorElement: standaloneError,
    children: [
      {
        element: <CompanyLayout />,
        children: [
          {
            errorElement: pageError,
            children: [
              { path: paths.company.jobs, element: withSuspense(<CompanyJobList />), handle: page('m6.nav.dashboard', 'meta.cDashboard') },
              {
                path: paths.company.candidates,
                element: withSuspense(<AiCandidates />),
                handle: page('m6.nav.talentPool', 'meta.cTalentPool'),
              },
              {
                path: paths.company.interviews,
                element: withSuspense(<CompanyInterviews />),
                handle: page('page.company.interviews.title', 'meta.cInterviews'),
              },
              {
                path: paths.company.candidatesList,
                element: withSuspense(<Applicants />),
                handle: page('m6.nav.candidates', 'meta.cCandidates'),
              },
              {
                path: paths.company.criteria,
                element: withSuspense(<JobEditor />),
                handle: page('page.company.criteria.title', 'meta.cCriteria'),
              },
              {
                path: paths.company.jobNew,
                element: withSuspense(<JobEditor />),
                handle: page('page.company.jobEditor.title', 'meta.cJobNew'),
              },
              { path: paths.company.jobEdit, element: withSuspense(<JobEditor />), handle: page('jobTabs.edit', 'meta.cJobEdit') },
              {
                path: paths.company.applicantComparison,
                element: withSuspense(<ApplicantComparison />),
                handle: page('compare.title', 'meta.cCompare'),
              },
              {
                path: paths.company.applicants,
                element: withSuspense(<Applicants />),
                handle: page('page.company.applicants.title', 'meta.cApplicants'),
              },
              { path: paths.company.talent, element: withSuspense(<Talent />), handle: page('page.company.talent.title', 'meta.cTalent') },
              {
                path: paths.company.offers,
                element: withSuspense(<AiCandidates initialTab="offers" />),
                handle: page('page.company.sentOffers.title', 'meta.cOffers'),
              },
              {
                path: paths.company.profile,
                element: withSuspense(<CompanyProfile />),
                handle: page('page.company.companyProfile.title', 'meta.cProfile'),
              },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: withSuspense(<NotFound />), handle: page('page.public.notFound.title', 'meta.notFound') },
]);
