import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { saveDeviceRoster } from "@/lib/deviceRoster";
import ChildCard from "@/components/ChildCard";
import AddChildDialog from "@/components/AddChildDialog";
import { EditChildDialog } from "@/components/EditChildDialog";
import CreateLessonDialog from "@/components/CreateLessonDialog";
import ProgressOverviewWidget from "@/components/ProgressOverviewWidget";
import ParentChildSummary from "@/components/ParentChildSummary";
import SkillEvidenceCard from "@/components/SkillEvidenceCard";
import { BuddyApprovalSection } from "@/components/BuddyApprovalSection";
import JourneyPreviewCard from "@/components/JourneyPreviewCard";
import AdaptationCard from "@/components/AdaptationCard";
import SiblingChallengesCard from "@/components/SiblingChallengesCard";
import KidSessionsCard from "@/components/KidSessionsCard";
import CurriculumProgressWidget from "@/components/CurriculumProgressWidget";
import { useAuth } from "@/lib/useAuth";
import type { Child, RewardState, ChildSettings, AvatarTraits } from "@shared/schema";

interface ChildWithSettings extends Child {
  settings?: ChildSettings;
  rewardState?: RewardState;
  avatarTraits?: AvatarTraits;
}

interface ChildProgressSummary {
  childId: string;
  completionPercent: number;
}

export default function HomePage() {
  const [, setLocation] = useLocation();
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingChild, setEditingChild] = useState<ChildWithSettings | null>(null);
  const [creatingLessonFor, setCreatingLessonFor] = useState<ChildWithSettings | null>(null);
  const { impersonateChild } = useAuth();

  const handleViewAsChild = async (childId: string) => {
    try {
      await impersonateChild(childId);
      setLocation("/v2/child/today");
    } catch (error) {
      console.error("Failed to switch to child view:", error);
    }
  };

  const { data: children = [], isLoading } = useQuery<ChildWithSettings[]>({
    queryKey: ['/api/children'],
  });

  // Same queryKey ProgressOverviewWidget uses, so React Query dedupes the request.
  const { data: progressSummaries = [] } = useQuery<ChildProgressSummary[]>({
    queryKey: ['/api/children/progress-summary'],
  });
  const completionByChildId = new Map(progressSummaries.map((s) => [s.childId, s.completionPercent]));

  // Cache this family's tap-your-avatar login roster on the device. ChildLogin.tsx
  // (Tier 0) reads this to resolve a tapped avatar to a username without typing —
  // see client/src/lib/deviceRoster.ts and ARCHITECTURE.md §5.2.
  useEffect(() => {
    if (children.length > 0) {
      saveDeviceRoster(
        children.map((c) => ({
          id: c.id,
          name: c.name,
          username: c.username,
          avatarTraits: c.avatarTraits ?? null,
        })),
      );
    }
  }, [children]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 py-4 md:py-8">
      {children.length > 0 && (
        <section className="mb-8 grid md:grid-cols-2 gap-4" aria-label="Children at a glance" data-testid="parent-summary-section">
          {children.map((child) => (
            <ParentChildSummary key={child.id} childId={child.id} childName={child.name} />
          ))}
        </section>
      )}

      {children.length > 0 && (
        <div className="mb-8">
          <h2 className="text-2xl font-semibold mb-4">Today's Learning Journey</h2>
          <p className="text-muted-foreground mb-4">
            See what your children are working on and what's coming up next
          </p>
          <div className="grid md:grid-cols-2 gap-4">
            {children.map((child) => (
              <JourneyPreviewCard
                key={child.id}
                childId={child.id}
                childName={child.name}
              />
            ))}
          </div>
        </div>
      )}

      {children.length > 0 && (
        <div className="mb-8" data-testid="skill-evidence-section">
          <h2 className="text-2xl font-semibold mb-2">Skill Mastery</h2>
          <p className="text-muted-foreground mb-4">Open a skill to see what was done and why it has that level.</p>
          <div className="grid md:grid-cols-2 gap-6">
            {children.map((child) => (
              <SkillEvidenceCard key={child.id} childId={child.id} childName={child.name} />
            ))}
          </div>
        </div>
      )}

      {children.length > 0 && (
        <div id="sessions-section" className="mb-8 scroll-mt-4" data-testid="kid-sessions-section">
          <h2 className="text-2xl font-semibold mb-2">Sessions</h2>
          <p className="text-muted-foreground mb-4">How often each child has spent time playing in NeuLearn.</p>
          <div className="grid md:grid-cols-2 gap-6">
            {children.map((child) => (
              <KidSessionsCard key={child.id} childId={child.id} childName={child.name} />
            ))}
          </div>
        </div>
      )}

      <BuddyApprovalSection />

      {children.length > 0 && (
        <div className="mb-8" data-testid="sibling-challenges-section">
          <SiblingChallengesCard />
        </div>
      )}

      {children.length > 0 && (
        <div id="adaptation-section" className="mb-8 scroll-mt-4" data-testid="adaptation-section">
          <h2 className="text-2xl font-semibold mb-4">How NeuLearn is adapting</h2>
          <div className="grid md:grid-cols-2 gap-6">
            {children.map((child) => (
              <AdaptationCard key={child.id} childId={child.id} childName={child.name} />
            ))}
          </div>
        </div>
      )}

      {children.length > 0 && (
        <div className="mb-8">
          <h2 className="text-2xl font-semibold mb-4">Curriculum Goals</h2>
          <p className="text-muted-foreground mb-4">
            Track progress toward year-end learning objectives
          </p>
          <div className="grid md:grid-cols-2 gap-6">
            {children.map((child) => (
              <CurriculumProgressWidget
                key={child.id}
                childId={child.id}
                childName={child.name}
                grade={child.grade}
              />
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-4 mb-6 flex-wrap">
        <div>
          <h2 id="my-children" className="scroll-mt-4 text-3xl font-semibold mb-2">My Children</h2>
          <p className="text-muted-foreground">
            Manage your children's learning journey
          </p>
        </div>
        <Button
          onClick={() => setShowAddDialog(true)}
          size="lg"
          data-testid="button-add-child"
        >
          <Plus className="w-5 h-5 mr-2" />
          Add Child
        </Button>
      </div>

      {children.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-lg text-muted-foreground mb-4">
            No children added yet
          </p>
          <Button onClick={() => setShowAddDialog(true)} size="lg">
            <Plus className="w-5 h-5 mr-2" />
            Add Your First Child
          </Button>
        </div>
      ) : (
        <div className="mb-8 grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {children.map((child) => (
            <ChildCard
              key={child.id}
              name={child.name}
              grade={child.grade as "K" | "1" | "2"}
              completionPercent={completionByChildId.get(child.id) ?? 0}
              points={child.rewardState?.points || 0}
              avatarTraits={child.avatarTraits}
              onViewPlans={() => setLocation(`/parent/child/${child.id}/plans`)}
              onEditChild={() => setEditingChild(child)}
              onViewAsChild={() => handleViewAsChild(child.id)}
              onCreateLesson={() => setCreatingLessonFor(child)}
            />
          ))}
        </div>
      )}

      {children.length > 0 && <ProgressOverviewWidget />}

      <AddChildDialog
        open={showAddDialog}
        onOpenChange={setShowAddDialog}
      />

      {editingChild && (
        <EditChildDialog
          open={!!editingChild}
          onOpenChange={(open) => !open && setEditingChild(null)}
          child={editingChild}
        />
      )}

      {creatingLessonFor && (
        <CreateLessonDialog
          open={!!creatingLessonFor}
          onOpenChange={(open) => !open && setCreatingLessonFor(null)}
          childId={creatingLessonFor.id}
          childName={creatingLessonFor.name}
        />
      )}
    </div>
  );
}
