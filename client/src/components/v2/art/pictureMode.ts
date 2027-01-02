import { hasPicture } from "./pictureNames";

/**
 * Round 8: picture-first answers for a pre-reader. Numbers up to 20 always show
 * countable dots (AnswerTiles draws those itself once pictureMode is on). Word
 * options only turn picture mode on when every option has a drawing, so a child never
 * sees some tiles pictured and others not within the same question.
 */
export function answerPictureMode(options: ReadonlyArray<string>, preReader: boolean): boolean {
  if (!preReader || options.length === 0) return false;
  if (options.every((o) => /^\d{1,3}$/.test(o.trim()))) return true;
  return options.every((o) => hasPicture(o));
}
