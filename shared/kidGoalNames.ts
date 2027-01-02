// Short, plain names for year-end goals.
export const KID_GOAL_NAMES: Record<string, string> = {
  "Count to 100 fluently": "Count to 100",
  "Add and subtract within 10": "Add and take away to 10",
  "Add and subtract within 20 fluently": "Add and take away to 20",
  "Understand place value": "Tens and ones",
  "Add and subtract within 100 fluently": "Add and take away to 100",
  "Understand foundations of multiplication": "Count equal groups",
  "Master multiplication and division facts": "Multiply and share",
  "Understand fractions as numbers": "Explore fractions",
  "Know all letter sounds": "Hear letter sounds",
  "Read emergent reader texts": "Read little books",
  "Decode words with common patterns": "Sound out new words",
  "Read grade-level text fluently": "Read stories smoothly",
  "Show kindness and self-control": "Be kind and calm",
  "Practice honesty and patience": "Tell the truth and wait",
  "Multiply and divide multi-digit numbers": "Multiply and divide big numbers",
  "Understand fractions and decimals": "Fractions and decimals",
  "Find main ideas and themes in grade 4 texts": "Find the main idea",
  "Practice responsibility and perseverance": "Take care and keep trying",
  "Add, subtract, multiply and divide fractions and decimals": "Calculate with fractions and decimals",
  "Use volume and coordinate graphs": "Volume and graph points",
  "Evaluate arguments and compare texts": "Compare texts and arguments",
  "Stand for truth and serve others": "Tell the truth and help others",
  "Use ratios, rates and expressions": "Ratios and expressions",
  "Read and write with evidence": "Read and write with evidence",
  "Explore cells, weather and matter": "Cells, weather and matter",
  "Show integrity and respect": "Do right and show respect",
  "Solve proportions, equations and probability": "Proportions, equations and chance",
  "Analyze how texts develop ideas": "See how texts build ideas",
  "Understand ecosystems, Earth and reactions": "Ecosystems, Earth and reactions",
  "Show courage": "Show courage",
  "Take responsibility and show courage": "Take responsibility and be brave",
  "Work with linear equations and the Pythagorean theorem": "Lines, equations and triangles",
  "Compare accounts and evaluate reasoning": "Compare accounts and reasons",
  "Explore heredity, space and motion": "Heredity, space and motion",
  "Persevere and steward resources": "Keep going and use things wisely"
};

export function kidGoalName(title?: string): string {
  const raw = (title ?? "").replace(/_/g, " ").trim();
  if (KID_GOAL_NAMES[raw]) return KID_GOAL_NAMES[raw];
  return raw || "Learning goal";
}
