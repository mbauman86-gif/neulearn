import {
  Angry, Apple, Armchair, Blocks, BookOpen, CheckCheck, Clock, Cookie, Ear, Eye, EyeOff, Footprints,
  Frown, Gift, Hand, HandCoins, HandHelping, Heart, HeartHandshake, Laugh, Megaphone, MessageCircle,
  MessageCircleOff, MessagesSquare, Package, Pencil, Pointer, RefreshCw, Sparkles,
  ThumbsDown, Trash2, UserRound, Users, Wind, type LucideIcon,
} from "lucide-react";

const RULES: Array<[RegExp, LucideIcon]> = [
  [/pick .*up|pick them/, HandHelping],
  [/make fun|laugh/, Laugh],
  [/point and whisper|whisper/, MessagesSquare],
  [/walk|run away|leave|go away|other way/, Footprints],
  [/ignore|nothing|let others|quiet/, EyeOff],
  [/take turns|share/, RefreshCw],
  [/try again|again/, RefreshCw],
  [/breath/, Wind],
  [/help.*clean|clean up/, Sparkles],
  [/put .*away|tidy/, Package],
  [/throw|mess/, Trash2],
  [/hide|secret/, EyeOff],
  [/yell|shout|stop/, Megaphone],
  [/blame/, Pointer],
  [/grab/, Hand],
  [/take a crayon|crayon/, Pencil],
  [/take them|steal/, Hand],
  [/play|join|together/, Users],
  [/sit with/, Armchair],
  [/thank|grateful/, Gift],
  [/want more|snack|cookie/, Cookie],
  [/yuck/, ThumbsDown],
  [/sorry|tell|truth|say|ask/, MessageCircle],
  [/lie|pretend/, MessageCircleOff],
  [/listen/, Ear],
  [/wait|patient/, Clock],
  [/give/, HandCoins],
  [/hug/, HeartHandshake],
  [/angry|mad|hit|push/, Angry],
  [/sad|cry|give up/, Frown],
  [/help|care|kind|nice|love/, Heart],
  [/read|book/, BookOpen],
  [/block|build/, Blocks],
  [/food|apple|eat/, Apple],
  [/look|watch/, Eye],
  [/finish|chore|done/, CheckCheck],
];

export function characterIconName(option: string): string {
  const s = option.trim().toLowerCase();
  const found = RULES.find(([re]) => re.test(s));
  return found ? found[0].source : "choice";
}

export function CharacterIcon({ option, className = "" }: { option: string; className?: string }) {
  const s = option.trim().toLowerCase();
  const Icon = RULES.find(([re]) => re.test(s))?.[1] ?? UserRound;
  return (
    <span className={"flex shrink-0 items-center justify-center rounded-2xl bg-kp-sun-light text-kp-ink " + className} aria-hidden data-testid="character-answer-icon" data-icon={characterIconName(option)}>
      <Icon className="h-[72%] w-[72%]" strokeWidth={2.3} />
    </span>
  );
}

export const CHARACTER_TAP_HINT = "Look at the pictures. Tap once to hear, tap again to choose.";

export function CharacterTapHint() {
  return (
    <div className="flex items-center justify-center gap-2 rounded-full bg-kp-cream px-4 py-2 font-kp text-[17px] font-bold text-kp-ink shadow-sm sm:text-[20px]" data-testid="character-tap-hint">
      <Pointer size={28} aria-hidden />
      <Ear size={32} className="text-kp-ocean-deep" aria-hidden />
      <span aria-hidden>1</span>
      <Pointer size={28} aria-hidden />
      <CheckCheck size={32} className="text-kp-leaf-deep" aria-hidden />
      <span aria-hidden>2</span>
      <span className="text-left">Tap once to hear, tap again to choose</span>
    </div>
  );
}
