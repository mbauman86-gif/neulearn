import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "./useAuth";
import { FAITH_OPTIONS } from "@shared/faithFilter";
import { isFaithMode } from "@shared/quietHill";

// null: unknown or not yet loaded. Fail closed for a signed-in child.
type State = { allowed: boolean; hidden: boolean; childId?: string };
const FaithVisibility = createContext<State>({ allowed: true, hidden: false });

export function FaithVisibilityProvider({ children }: { children: ReactNode }) {
  const { child } = useAuth();
  const { data, isError } = useQuery<{ faithMode?: string } | null>({
    queryKey: ["faith-visibility", child?.id],
    enabled: !!child?.id,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const res = await fetch("/api/children/" + child!.id + "/settings", { credentials: "include" });
      if (!res.ok) throw new Error("Could not load settings");
      return res.json();
    },
  });
  const allowed = !child || (!isError && isFaithMode(data?.faithMode));
  const hidden = !!child && data?.faithMode === "VALUES_ONLY";
  return <FaithVisibility.Provider value={{ allowed, hidden, childId: child?.id }}>{children}</FaithVisibility.Provider>;
}

export function useFaithVisibility() {
  return useContext(FaithVisibility);
}

export function FaithOptionDescriptions() {
  return (
    <dl className="space-y-2 rounded-md border p-3 text-sm" data-testid="faith-option-descriptions">
      {FAITH_OPTIONS.map((o) => (
        <div key={o.value}>
          <dt className="font-medium inline">{o.label}: </dt>
          <dd className="inline text-muted-foreground">{o.description}</dd>
        </div>
      ))}
    </dl>
  );
}
