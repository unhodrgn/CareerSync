import { cloneElement, lazy, Suspense, type ReactElement } from 'react';
import { createBrowserRouter } from 'react-router';
import RequireRole from '@/auth/RequireRole';
import BrowseLayout from '@/components/layout/BrowseLayout';
import RouteError from '@/components/common/RouteError';
import { Loading } from '@/components/common/States';
import CompanyLayout from '@/components/layout/CompanyLayout';
import PublicLayout from '@/components/layout/PublicLayout';
import SeekerLayout from '@/components/layout/SeekerLayout';
import { useLocale } from '@/i18n';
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

const title = (key: NonNullable<RouteHandle['title']>): RouteHandle => ({ title: key });

const pageError = <RouteError inShell />;
const standaloneError = <RouteError />;

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      { path: paths.home, element: <LocalePage element={<Home />} /> },
      { path: paths.login, element: withSuspense(<Login />), handle: title('page.public.login.title'), errorElement: standaloneError },
      {
        path: paths.register,
        element: withSuspense(<Register />),
        handle: title('page.public.register.title'),
        errorElement: standaloneError,
      },
      {
        element: <RequireRole />,
        errorElement: standaloneError,
        children: [{ path: paths.consent, element: withSuspense(<Consent />), handle: title('page.public.consent.title') }],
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
          { path: paths.jobs, element: withSuspense(<BrowseJobs />), handle: title('page.public.jobList.title') },
          { path: paths.jobDetail, element: withSuspense(<JobDetail />), handle: title('page.public.jobDetail.title') },
          {
            element: <RequireRole />,
            children: [
              { path: paths.companyPublic, element: withSuspense(<CompanyPublic />), handle: title('page.public.companyPublic.title') },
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
              { path: paths.seeker.recommended, element: withSuspense(<Dashboard />), handle: title('m6.nav.dashboard') },
              { path: paths.seeker.jobs, element: withSuspense(<RecommendedJobs />), handle: title('m6.nav.aiJobs') },
              { path: paths.seeker.interviews, element: withSuspense(<SeekerInterviews />), handle: title('page.seeker.interviews.title') },
              { path: paths.seeker.cv, element: withSuspense(<Cv />), handle: title('m6.nav.aiCvAnalysis') },
              { path: paths.seeker.applications, element: withSuspense(<Applications />), handle: title('page.seeker.applications.title') },
              { path: paths.seeker.offers, element: withSuspense(<Offers />), handle: title('page.seeker.offers.title') },
              {
                path: paths.seeker.preferences,
                element: withSuspense(<Settings initialTab="preferences" />),
                handle: title('page.seeker.preferences.title'),
              },
              {
                path: paths.seeker.account,
                element: withSuspense(<Settings initialTab="account" />),
                handle: title('page.seeker.account.title'),
              },
              { path: paths.seeker.settings, element: withSuspense(<Settings />), handle: title('page.seeker.settings.title') },
              { path: paths.seeker.jobPrep, element: withSuspense(<JobPrep />), handle: title('page.seeker.jobPrep.title') },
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
              { path: paths.company.jobs, element: withSuspense(<CompanyJobList />), handle: title('m6.nav.dashboard') },
              { path: paths.company.candidates, element: withSuspense(<AiCandidates />), handle: title('m6.nav.talentPool') },
              {
                path: paths.company.interviews,
                element: withSuspense(<CompanyInterviews />),
                handle: title('page.company.interviews.title'),
              },
              { path: paths.company.candidatesList, element: withSuspense(<Applicants />), handle: title('m6.nav.candidates') },
              { path: paths.company.criteria, element: withSuspense(<JobEditor />), handle: title('page.company.criteria.title') },
              { path: paths.company.jobNew, element: withSuspense(<JobEditor />), handle: title('page.company.jobEditor.title') },
              { path: paths.company.jobEdit, element: withSuspense(<JobEditor />), handle: title('jobTabs.edit') },
              { path: paths.company.applicantComparison, element: withSuspense(<ApplicantComparison />), handle: title('compare.title') },
              { path: paths.company.applicants, element: withSuspense(<Applicants />), handle: title('page.company.applicants.title') },
              { path: paths.company.talent, element: withSuspense(<Talent />), handle: title('page.company.talent.title') },
              {
                path: paths.company.offers,
                element: withSuspense(<AiCandidates initialTab="offers" />),
                handle: title('page.company.sentOffers.title'),
              },
              {
                path: paths.company.profile,
                element: withSuspense(<CompanyProfile />),
                handle: title('page.company.companyProfile.title'),
              },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: withSuspense(<NotFound />), handle: title('page.public.notFound.title') },
]);
