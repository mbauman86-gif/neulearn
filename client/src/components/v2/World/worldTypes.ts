/** Response of GET /api/world/:childId, as the screens use it. */
import type { PlaceSubject, TreeStage } from "@shared/places";
import type { CompetitionLevel, MotivationStyle, PlayEffects } from "@shared/play";
import type { EarnedTreasure, NewTreasure } from "@shared/treasures";

export interface PlayData {
  readonly competitionLevel: CompetitionLevel;
  readonly motivationStyle: MotivationStyle | null;
  readonly effects: PlayEffects;
  readonly challenge: { readonly available: boolean; readonly best: number; readonly total: number; readonly offersLeftToday: number };
}

export interface WorldData {
  readonly childId: string;
  readonly date: string;
  readonly places: ReadonlyArray<{
    readonly subject: PlaceSubject;
    readonly name: string;
    readonly flowers: number;
    readonly flowerSizes: ReadonlyArray<number>;
    readonly trees: ReadonlyArray<{ readonly skillId: string; readonly skillName: string; readonly stage: TreeStage }>;
    readonly visited: boolean;
  }>;
  readonly invitation: { readonly subject: PlaceSubject; readonly placeName: string } | null;
  readonly faith: { readonly showQuietHill: boolean; readonly showLensOnHome: boolean };
  readonly play: PlayData;
  readonly treasures: {
    readonly earned: ReadonlyArray<EarnedTreasure & { readonly placed: boolean }>;
    readonly catalogSize: number;
    readonly next: NewTreasure | null;
  };
}
