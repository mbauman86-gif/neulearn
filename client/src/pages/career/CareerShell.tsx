import type { ReactNode } from "react";
import { Link, Redirect, useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  careerRequest,
  CareerApiError,
  homePath,
  isFlagOff,
  type AccessRole,
  type CareerMember,
  type Competency,
} from "./careerApi";

export function useCareerMember() {
  return useQuery({
    queryKey: ["career", "me"],
    queryFn: () => careerRequest<{ member: CareerMember }>("/me").then((r) => r.member),
    staleTime: 0,
  });
}

export function CareerFrame({ children, nav }: { children: ReactNode; nav?: ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-950" data-testid="banner-sample">
        Sample data, concept only
      </div>
      {nav}
      <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">{children}</main>
    </div>
  );
}

export function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-16 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      {children && <div className="mt-2 text-muted-foreground">{children}</div>}
    </div>
  );
}

export function LoadProblem({ error }: { error: unknown }) {
  if (isFlagOff(error)) return <Message title="Career ladder is not enabled" />;
  if (error instanceof CareerApiError && error.status === 401) return <Redirect to="/career/login" />;
  return <Message title="We could not load this page">{(error as Error).message}</Message>;
}

const PAGES: Array<{ path: string; label: string; roles: AccessRole[] }> = [
  { path: "/career/ladder", label: "My ladder", roles: ["EMPLOYEE"] },
  { path: "/career/manager", label: "My team", roles: ["MANAGER", "APPROVER", "OWNER"] },
  { path: "/career/owner", label: "Overview", roles: ["APPROVER", "OWNER"] },
];

/** Wraps a signed in career page. The server enforces access. This only picks what to show. */
export function CareerPage({ path, children }: { path: string; children: ReactNode }) {
  const { data: member, error, isLoading } = useCareerMember();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();

  if (isLoading) return <CareerFrame><Message title="Loading..." /></CareerFrame>;
  if (error || !member) return <CareerFrame><LoadProblem error={error} /></CareerFrame>;

  const allowed = PAGES.filter((p) => p.roles.some((role) => member.accessRoles.includes(role)));
  if (!allowed.some((p) => p.path === path)) {
    return allowed.length > 0
      ? <Redirect to={homePath(member)} />
      : <CareerFrame><Message title="There is nothing here for your account yet" /></CareerFrame>;
  }

  const logout = async () => {
    await careerRequest("/logout", {}).catch(() => undefined);
    queryClient.removeQueries({ queryKey: ["career"] });
    setLocation("/career/login");
  };

  return (
    <CareerFrame
      nav={
        <header className="border-b">
          <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-2 px-4 py-2">
            <div className="mr-auto">
              <p className="font-semibold">{member.name}</p>
              <p className="text-sm text-muted-foreground">{member.company}</p>
            </div>
            {allowed.map((p) => (
              <Link
                key={p.path}
                href={p.path}
                className={`flex min-h-11 items-center rounded-md px-3 text-sm ${p.path === path ? "bg-muted font-semibold" : ""}`}
              >
                {p.label}
              </Link>
            ))}
            <Button variant="outline" className="min-h-11" onClick={logout} data-testid="button-career-logout">
              Log out
            </Button>
          </div>
        </header>
      }
    >
      {children}
    </CareerFrame>
  );
}

const STATE_LABELS: Record<string, string> = {
  NOT_NEEDED: "Not needed",
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  RECHECK_NEEDED: "Recheck needed",
  COMPLETE: "Complete",
};

/** The two kinds of proof, always shown apart. */
export function ProofStates({ competency }: { competency: Competency }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Badge variant={competency.knowledge.state === "COMPLETE" ? "default" : "outline"}>
        Knowing it: {STATE_LABELS[competency.knowledge.state]}
      </Badge>
      <Badge variant={competency.field.state === "COMPLETE" ? "default" : "outline"}>
        Doing it: {STATE_LABELS[competency.field.state]}
      </Badge>
    </div>
  );
}
