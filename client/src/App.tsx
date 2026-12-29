import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "./lib/useAuth";
import { DyslexiaProvider } from "./lib/useDyslexiaMode";
import { Route, Switch, Redirect } from "wouter";
import ParentLogin from "./components/ParentLogin";
import ChildLogin from "./components/ChildLogin";
import { ChildShell } from "./components/ChildShell";
import ParentLayout from "./components/ParentLayout";
import HomePage from "./pages/parent/HomePage";
import SkillEvidencePage from "./pages/parent/SkillEvidencePage";
import LessonsPage from "./pages/parent/LessonsPage";
import CommunityPage from "./pages/parent/CommunityPage";
import BillingPage from "./pages/parent/settings/BillingPage";
import ProfilePage from "./pages/parent/settings/ProfilePage";
import PlanView from "./components/PlanView";
import TaskDetail from "./components/TaskDetail";
import AdaptiveLessonPage from "./pages/AdaptiveLessonPage";
import LessonPlayerCubDemo from "./pages/v2/LessonPlayerCubDemo";
import TodayCubDemo from "./pages/v2/TodayCubDemo";
import V2TodayPage from "./pages/v2/TodayPage";
import V2LessonPage from "./pages/v2/LessonPage";

function Loading() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
        <p className="mt-4 text-muted-foreground">Loading...</p>
      </div>
    </div>
  );
}

function ProtectedParentRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <Loading />;
  if (!user) return <Redirect to="/parent/login" />;
  return <ParentLayout>{children}</ParentLayout>;
}

function ProtectedChildRoute({ children }: { children: React.ReactNode }) {
  const { child, isLoading } = useAuth();
  if (isLoading) return <Loading />;
  if (!child) return <Redirect to="/child/login" />;
  return (
    <DyslexiaProvider>
      <ChildShell>{children}</ChildShell>
    </DyslexiaProvider>
  );
}

function Router() {
  return (
    <Switch>
      {/* Root redirect based on auth state */}
      <Route path="/">
        {() => {
          const { user, child, isLoading } = useAuth();
          if (isLoading) return <Loading />;
          if (user) return <Redirect to="/parent/dashboard" />;
          if (child) return <Redirect to="/v2/child/today" />;
          return <Redirect to="/parent/login" />;
        }}
      </Route>

      {/* Parent authentication */}
      <Route path="/parent/login">
        {() => {
          const { user, isLoading } = useAuth();
          if (isLoading) return <Loading />;
          if (user) return <Redirect to="/parent/dashboard" />;
          return <ParentLogin />;
        }}
      </Route>

      {/* Child authentication — narrated even before login (ARCHITECTURE.md §5.1:
          "wrapping every child-facing screen, login included"). */}
      <Route path="/child/login">
        {() => {
          const { child, isLoading } = useAuth();
          if (isLoading) return <Loading />;
          if (child) return <Redirect to="/v2/child/today" />;
          return (
            <ChildShell>
              <ChildLogin />
            </ChildShell>
          );
        }}
      </Route>

      {/* Parent dashboard (protected) */}
      <Route path="/parent/dashboard">
        {() => (
          <ProtectedParentRoute>
            <HomePage />
          </ProtectedParentRoute>
        )}
      </Route>

      {/* Parent Lessons page */}
      <Route path="/parent/lessons">
        {() => (
          <ProtectedParentRoute>
            <LessonsPage />
          </ProtectedParentRoute>
        )}
      </Route>

      {/* Parent Community page */}
      <Route path="/parent/community">
        {() => (
          <ProtectedParentRoute>
            <CommunityPage />
          </ProtectedParentRoute>
        )}
      </Route>

      {/* Parent Settings - Billing */}
      <Route path="/parent/settings/billing">
        {() => (
          <ProtectedParentRoute>
            <BillingPage />
          </ProtectedParentRoute>
        )}
      </Route>

      {/* Parent Settings - Profile */}
      <Route path="/parent/settings/profile">
        {() => (
          <ProtectedParentRoute>
            <ProfilePage />
          </ProtectedParentRoute>
        )}
      </Route>

      <Route path="/parent/child/:childId/skills/:skillId">
        {() => (
          <ProtectedParentRoute>
            <SkillEvidencePage />
          </ProtectedParentRoute>
        )}
      </Route>

      {/* Plan view (protected) */}
      <Route path="/parent/child/:childId/plans">
        {() => (
          <ProtectedParentRoute>
            <PlanView />
          </ProtectedParentRoute>
        )}
      </Route>

      {/* Legacy Tier 0 home — redirects to the narrated v2 Today screen so a
          pre-reader never lands on a silent, text-dependent surface. */}
      <Route path="/child/home">
        {() => <Redirect to="/v2/child/today" />}
      </Route>

      {/* Task detail (protected) - wrapped with DyslexiaProvider */}
      <Route path="/child/task/:taskId">
        {() => (
          <ProtectedChildRoute>
            <TaskDetail />
          </ProtectedChildRoute>
        )}
      </Route>

      {/* Adaptive lesson (protected) - wrapped with DyslexiaProvider */}
      <Route path="/child/lesson/:lessonId">
        {() => (
          <ProtectedChildRoute>
            <AdaptiveLessonPage />
          </ProtectedChildRoute>
        )}
      </Route>

      {/* Legacy social surfaces — community is gated behind COMMUNITY_ENABLED
          and these screens are text-dependent, so both redirect to v2 Today. */}
      <Route path="/child/social">
        {() => <Redirect to="/v2/child/today" />}
      </Route>
      <Route path="/child/buddy/:childId">
        {() => <Redirect to="/v2/child/today" />}
      </Route>

      {/* v2 visual rebuild — preview routes (no auth required during alpha review).
          See client/src/components/v2/README.md for migration plan. Wrapped in
          ChildShell because LessonPlayerCub/AssessmentQuestion now read narration
          from context (Slice 1 promotion) instead of instantiating their own. */}
      <Route path="/v2/preview/lesson-cub">
        {() => (
          <ChildShell>
            <LessonPlayerCubDemo />
          </ChildShell>
        )}
      </Route>
      <Route path="/v2/preview/today-cub">
        {() => (
          <ChildShell>
            <TodayCubDemo />
          </ChildShell>
        )}
      </Route>

      {/* Production v2 routes — auth-required, real data. Son-test alpha runs through
          these. Currently always Cub register; switches on grade once Wise lands. */}
      <Route path="/v2/child/today">
        {() => (
          <ProtectedChildRoute>
            <V2TodayPage />
          </ProtectedChildRoute>
        )}
      </Route>
      <Route path="/v2/child/lesson/:lessonId">
        {() => (
          <ProtectedChildRoute>
            <V2LessonPage />
          </ProtectedChildRoute>
        )}
      </Route>

      {/* Fallback */}
      <Route>
        {() => <Redirect to="/" />}
      </Route>
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
