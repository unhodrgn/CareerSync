import { createBrowserRouter } from 'react-router';
import RequireRole from '@/auth/RequireRole';
import BrowseLayout from '@/components/layout/BrowseLayout';
import RouteError from '@/components/common/RouteError';
import CompanyLayout from '@/components/layout/CompanyLayout';
import PublicLayout from '@/components/layout/PublicLayout';
import SeekerLayout from '@/components/layout/SeekerLayout';
import ApplicantComparison from '@/pages/company/ApplicantComparison';
import AiCandidates from '@/pages/company/AiCandidates';
import Applicants from '@/pages/company/Applicants';
import CompanyInterviews from '@/pages/company/Interviews';
import CompanyProfile from '@/pages/company/CompanyProfile';
import JobEditor from '@/pages/company/JobEditor';
import CompanyJobList from '@/pages/company/JobList';
import SentOffers from '@/pages/company/SentOffers';
import Talent from '@/pages/company/Talent';
import CompanyPublic from '@/pages/public/CompanyPublic';
import Consent from '@/pages/public/Consent';
import Home from '@/pages/public/Home';
import JobDetail from '@/pages/public/JobDetail';
import BrowseJobs from '@/pages/public/BrowseJobs';
import Login from '@/pages/public/Login';
import NotFound from '@/pages/public/NotFound';
import Register from '@/pages/public/Register';
import Applications from '@/pages/seeker/Applications';
import Cv from '@/pages/seeker/Cv';
import Dashboard from '@/pages/seeker/Dashboard';
import SeekerInterviews from '@/pages/seeker/Interviews';
import JobPrep from '@/pages/seeker/JobPrep';
import Offers from '@/pages/seeker/Offers';
import RecommendedJobs from '@/pages/seeker/RecommendedJobs';
import Settings from '@/pages/seeker/Settings';
import { paths } from './paths';
import type { RouteHandle } from './title';

const title = (key: NonNullable<RouteHandle['title']>): RouteHandle => ({ title: key });

const pageError = <RouteError inShell />;
const standaloneError = <RouteError />;

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      { path: paths.home, element: <Home /> },
      { path: paths.login, element: <Login />, handle: title('page.public.login.title'), errorElement: standaloneError },
      { path: paths.register, element: <Register />, handle: title('page.public.register.title'), errorElement: standaloneError },
      {
        element: <RequireRole />,
        errorElement: standaloneError,
        children: [{ path: paths.consent, element: <Consent />, handle: title('page.public.consent.title') }],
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
          { path: paths.jobs, element: <BrowseJobs />, handle: title('page.public.jobList.title') },
          { path: paths.jobDetail, element: <JobDetail />, handle: title('page.public.jobDetail.title') },
          { element: <RequireRole />, children: [{ path: paths.companyPublic, element: <CompanyPublic />, handle: title('page.public.companyPublic.title') }] },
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
              { path: paths.seeker.recommended, element: <Dashboard />, handle: title('m6.nav.dashboard') },
              { path: paths.seeker.jobs, element: <RecommendedJobs />, handle: title('m6.nav.aiJobs') },
              { path: paths.seeker.interviews, element: <SeekerInterviews />, handle: title('page.seeker.interviews.title') },
              { path: paths.seeker.cv, element: <Cv />, handle: title('m6.nav.aiCvAnalysis') },
              { path: paths.seeker.applications, element: <Applications />, handle: title('page.seeker.applications.title') },
              { path: paths.seeker.offers, element: <Offers />, handle: title('page.seeker.offers.title') },
              { path: paths.seeker.preferences, element: <Settings initialTab="preferences" />, handle: title('page.seeker.preferences.title') },
              { path: paths.seeker.account, element: <Settings initialTab="account" />, handle: title('page.seeker.account.title') },
              { path: paths.seeker.settings, element: <Settings />, handle: title('page.seeker.settings.title') },
              { path: paths.seeker.jobPrep, element: <JobPrep />, handle: title('page.seeker.jobPrep.title') },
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
              { path: paths.company.jobs, element: <CompanyJobList />, handle: title('m6.nav.dashboard') },
              { path: paths.company.candidates, element: <AiCandidates />, handle: title('page.company.aiCandidates.title') },
              { path: paths.company.interviews, element: <CompanyInterviews />, handle: title('page.company.interviews.title') },
              { path: paths.company.candidatesList, element: <Applicants />, handle: title('m6.nav.candidates') },
              { path: paths.company.criteria, element: <JobEditor />, handle: title('page.company.criteria.title') },
              { path: paths.company.jobNew, element: <JobEditor />, handle: title('page.company.jobEditor.title') },
              { path: paths.company.jobEdit, element: <JobEditor />, handle: title('jobTabs.edit') },
              { path: paths.company.applicantComparison, element: <ApplicantComparison />, handle: title('compare.title') },
              { path: paths.company.applicants, element: <Applicants />, handle: title('page.company.applicants.title') },
              { path: paths.company.talent, element: <Talent />, handle: title('page.company.talent.title') },
              { path: paths.company.offers, element: <SentOffers />, handle: title('page.company.sentOffers.title') },
              { path: paths.company.profile, element: <CompanyProfile />, handle: title('page.company.companyProfile.title') },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFound />, handle: title('page.public.notFound.title') },
]);
