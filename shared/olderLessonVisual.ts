export type OlderLessonVisualKind =
  | "equation" | "ratio" | "graph" | "geometry" | "book" | "writing"
  | "flask" | "globe" | "atom" | "leaf" | "compass" | "faith";

/** Topic-matched goal visual for children in grade 5 and up. */
export function olderLessonVisualKind(subject: string, skillName: string): OlderLessonVisualKind {
  const n = (skillName ?? "").toLowerCase();
  switch (subject) {
    case "MATH":
      if (/ratio|proportion|percent|fraction|decimal/.test(n)) return "ratio";
      if (/slope|linear relationship|scatter|data|statistic|graph|plot|mean|median|probability|coordinate/.test(n)) return "graph";
      if (/area|volume|circle|angle|geometry|pythag|shape|triangle|perimeter|scale drawing/.test(n)) return "geometry";
      return "equation";
    case "READING":
      if (/writing|write|research|citing|argument/.test(n)) return "writing";
      return "book";
    case "SCIENCE":
      if (/plate|earth|tectonic|moon|solar|planet|weather|space/.test(n)) return "globe";
      if (/atom|force|motion|wave|magnet|electric/.test(n) || (/energy/.test(n) && !/ecosystem/.test(n))) return "atom";
      if (/cell|ecosystem|plant|heredity|gene|life|living|animal|body|biome/.test(n)) return "leaf";
      return "flask";
    case "CHARACTER":
      if (/\bgod\b|\blord\b|christ|bible|biblical|scripture|faith|prayer|jesus/.test(n)) return "faith";
      return "compass";
    default:
      return "book";
  }
}
