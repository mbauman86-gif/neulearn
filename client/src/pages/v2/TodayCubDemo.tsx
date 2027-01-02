/**
 * TodayCubDemo — preview route for Ari's Island, mounted at `/v2/preview/today-cub`.
 *
 * Mock data only, no sign in, so the island can be looked at on any device.
 */
import { useState } from "react";
import { useNarration } from "@/lib/useNarration";
import { IslandHome } from "@/components/v2/World/IslandHome";
import type { IslandPlace } from "@/components/v2/World/IslandScene";
import { flowerSizes } from "@shared/places";

const PLACES: IslandPlace[] = [
  {
    subject: "MATH",
    name: "Number Hills",
    growth: {
      flowerSizes: flowerSizes(26),
      trees: [
        { skillId: "m1", stage: "fruit" }, { skillId: "m2", stage: "tall" }, { skillId: "m3", stage: "tall" },
        { skillId: "m4", stage: "young" }, { skillId: "m5", stage: "young" }, { skillId: "m6", stage: "sprout" },
      ],
    },
    items: [
      { id: "math-1", section: "core", title: "Count to ten", skillName: "Count to 10", subject: "MATH" },
      { id: "math-2", section: "review", title: "Shapes", skillName: "Shapes", subject: "MATH" },
    ],
  },
  {
    subject: "READING",
    name: "Story Woods",
    growth: { flowerSizes: flowerSizes(9), trees: [{ skillId: "r1", stage: "tall" }, { skillId: "r2", stage: "young" }, { skillId: "r3", stage: "sprout" }] },
    items: [{ id: "reading-1", section: "core", title: "Find rhyming words", skillName: "Rhyming Words", subject: "READING" }],
  },
  { subject: "CHARACTER", name: "Kindness Garden", growth: { flowerSizes: flowerSizes(4), trees: [{ skillId: "c1", stage: "young" }] }, items: [] },
  { subject: "SCIENCE", name: "Wonder Pond", growth: { flowerSizes: flowerSizes(3), trees: [{ skillId: "s1", stage: "sprout" }] }, items: [] },
];

export default function TodayCubDemo() {
  const { speak, isTalking } = useNarration();
  const [line, setLine] = useState("Tap a picture to go there.");
  const say = (text: string) => {
    setLine(text);
    speak(text);
  };

  return (
    <IslandHome
      scene={{
        places: PLACES,
        quietHill: { item: null },
        treasures: ["kite", "windmill", "rainbow", "boat", "bunny", "fountain"].map((id) => ({ id, sparkles: 0 })),
        ariItemId: "math-1",
        ariMood: isTalking ? "talk" : "wave",
        invitation: null,
        homecoming: null,
        opening: null,
        onOpenItem: () => say("This is a preview."),
        onHearItem: (item) => say(`${item.title}.`),
        onOpenGate: () => say("This is a preview."),
        onHearGate: (subject) => say(`Let's start in ${PLACES.find((p) => p.subject === subject)?.name ?? "this place"}.`),
        onQuietHill: () => say("This is a preview."),
      }}
      line={line}
      isTalking={isTalking}
      effectsMuted={false}
      flag="normal"
      peek={null}
      helpTarget={null}
      faithLens={null}
      onHearAgain={() => say(line)}
      onToggleEffects={() => undefined}
      onHelp={() => say("Tap a picture to go there.")}
      onRest={() => say("This is a preview.")}
      onChest={() => say("This is a preview.")}
      onFlag={() => say("This is a preview.")}
    />
  );
}
