/**
 * Kid-facing skill names (Phase 0 polish, POL-c).
 *
 * The curriculum stores skills under adult, standards-aligned names ("Read Emergent
 * Texts", "One-to-One Correspondence", "digraph_sh"). Those names are correct for
 * parents and lesson pages, but a 5 year old on the Today screen cannot read them and
 * a text-to-speech read-aloud of "Phoneme Distinction" means nothing to them.
 *
 * kidSkillName() maps every seeded skill name (see server/seedSkills.ts,
 * server/seedSkillsV2.ts, server/seedCurriculum.ts) to a short, warm, concrete name a
 * kindergartener understands. Anything unmapped falls back to a safe rule that strips
 * underscores and never returns an empty string, and never leaks jargon tokens.
 *
 * Parent-facing surfaces must keep the internal curriculum name and must NOT call this.
 */

// Explicit kid name for every seeded skill name. Keyed by the exact `name` stored in
// the skills table. Values are deliberately plain: no underscores, no jargon
// (Emergent, Cardinality, Phoneme, Phonological, Prosody, Correspondence,
// Multisyllabic, Affixes, "Comprehension Strategies").
export const KID_SKILL_NAMES: Record<string, string> = {
  // ---- Reading: phonemic / phonological awareness ----
  "Rhyme Recognition": "Find rhyming words",
  "Rhyming Words": "Find rhyming words",
  "Syllable Counting": "Clap out word beats",
  "Beginning Sounds": "First sounds in words",
  "Ending Sounds": "Last sounds in words",
  "Middle Sounds": "Middle sounds in words",
  "Sound Isolation": "Find each sound",
  "Blend Sounds": "Blend sounds together",

  // ---- Reading: phonics / word recognition ----
  "Letter-Sound Correspondence": "Letters and their sounds",
  "Letter Names": "Letter names",
  "Consonant Sounds": "Letter sounds",
  "Short Vowel Sounds": "Short vowel sounds",
  "CVC Word Reading": "Read little words",
  "CVC Words": "Read little words",
  "Phoneme Distinction": "Long and short sounds",
  "Digraphs": "Two letters, one sound",
  "Consonant Digraphs": "Two letters, one sound",
  "Consonant Blends": "Blended letter sounds",
  "Final -e Pattern": "The magic e",
  "Vowel Teams": "Two vowels together",
  "Vowel Diphthongs": "Gliding vowel sounds",
  "Syllable Types": "Word parts",
  "Long Vowel Patterns": "Long vowel sounds",
  "Two-Syllable Words": "Words with two parts",
  "R-Controlled Vowels": "Bossy R sounds",
  "Silent Letters": "Quiet letters",
  "Multisyllabic Words": "Long words",
  "Prefixes and Suffixes": "Word beginnings and endings",
  "Latin Prefixes": "Word beginnings",
  "Latin Suffixes": "Word endings",
  "Greek Roots": "Word parts from Greek",
  "Latin Roots": "Word parts from Latin",
  "Advanced Greek Roots": "Word parts from Greek",
  "Root Words and Affixes": "Word parts",
  "Grade-Level Words": "Tricky words",
  "Compound Words": "Two words joined",

  // ---- Reading: sight words ----
  "Sight Words (Level 1)": "Words you see everywhere",
  "Sight Words (Level 2)": "More words you see everywhere",

  // ---- Reading: print concepts ----
  "Book Orientation": "How to hold a book",
  "Word Spacing": "Spaces between words",
  "Uppercase and Lowercase": "Big and little letters",

  // ---- Reading: fluency ----
  "Emergent Reader Behaviors": "Read a little book",
  "Read Emergent Texts": "Read a little book",
  "Purpose and Understanding": "Read and understand",
  "Oral Reading Fluency": "Read out loud smoothly",
  "Grade-Level Fluency": "Read smoothly",
  "Read with Accuracy": "Read it right",
  "Read with Expression": "Read with feeling",
  "Self-Correction": "Fix your own reading",
  "Fluent Reading": "Smooth reading",
  "Expression and Phrasing": "Read with feeling",
  "Reading Rate": "Just-right reading speed",
  "Prosody": "Read with feeling",
  "Reading Independence": "Read on your own",

  // ---- Reading: vocabulary ----
  "Context Clues": "Guess from the story",
  "Context Clues Advanced": "Guess from the story",
  "Word Categories": "Sorting words",
  "Multiple Meaning Words": "Words with many meanings",
  "Word Relationships": "How words go together",
  "Connotation and Denotation": "What words really mean",
  "Reference Materials": "Using a dictionary",
  "Figurative Language": "Fun word pictures",
  "Figurative Language Advanced": "Fun word pictures",

  // ---- Reading: comprehension ----
  "Story Questions": "Questions about a story",
  "Story Retelling": "Retell a story",
  "Retell Stories": "Retell a story",
  "Character Identification": "Who is in the story",
  "Story Characters": "Who is in the story",
  "Key Details": "Important parts of a story",
  "Central Message": "What a story teaches",
  "Story Elements": "Parts of a story",
  "Text-Illustration Connection": "Pictures help the words",
  "Who What Where When": "Who, what, where, when",
  "Lesson or Moral": "The lesson in a story",
  "Character Response": "How characters feel",
  "Character Responses": "How characters feel",
  "Story Structure": "Beginning, middle, end",
  "Story Sequence": "What happens first, next, last",
  "Ask and Answer Questions": "Ask and answer about a story",
  "Main Topic": "What it is mostly about",
  "Main Idea and Details": "Big idea and little parts",
  "Main Idea Summary": "Tell the big idea",
  "Text Structure": "How a book is set up",
  "Text Structure Advanced": "How a book is set up",
  "Cause and Effect": "Why things happen",
  "Compare Versions": "Compare two stories",
  "Character Traits": "What characters are like",
  "Character and Setting": "Who and where",
  "Theme": "The big idea",
  "Theme Development": "The big idea",
  "Complex Themes": "The big idea",
  "Compare Themes": "Compare big ideas",
  "Point of View": "Who is telling the story",
  "First vs Third Person": "Who tells the story",
  "Narrator Perspective": "Who is telling the story",
  "Poetry and Prose": "Poems and stories",
  "Integrate Information": "Put facts together",
  "Myths and Legends": "Old tales",
  "Literary Elements": "Parts of a story",
  "Compare Text Treatments": "Compare two stories",
  "Author Purpose": "Why the author wrote it",
  "Evaluate Arguments": "Does it make sense",
  "Compare Accounts": "Compare two tellings",
  "Multiple Sources": "Facts from many books",
  "Draw on Evidence": "Use facts from the story",

  // ---- Math: counting ----
  "Count to 10": "Count to 10",
  "Count to 20": "Count to 20",
  "Count to 50": "Count to 50",
  "Count to 100": "Count to 100",
  "Count to 120": "Count to 120",
  "Count to 1000": "Count to 1000",
  "Count Forward": "Keep counting on",
  "Count Objects to 10": "Count things to 10",
  "Count Objects to 20": "Count things to 20",
  "Write Numbers 0-10": "Write numbers to 10",
  "Write Numbers 11-20": "Write numbers 11 to 20",
  "Write Numbers 0-20": "Write numbers to 20",
  "One-to-One Correspondence": "One for each",

  // ---- Math: number sense / comparison ----
  "Compare Numbers": "More or less",
  "Compare Written Numbers": "Which number is bigger",
  "Compare Numbers to 10": "More or less to 10",
  "More and Less": "More and less",
  "One More One Less": "One more, one less",
  "Compare Two-Digit Numbers": "Compare bigger numbers",
  "Compare Three-Digit Numbers": "Compare big numbers",

  // ---- Math: operations ----
  "Addition Stories": "Adding stories",
  "Subtraction Stories": "Take away stories",
  "Addition within 5": "Add up to 5",
  "Subtraction within 5": "Take away to 5",
  "Addition within 10": "Add up to 10",
  "Subtraction within 10": "Take away to 10",
  "Addition within 10 Fluency": "Fast adding to 10",
  "Subtraction within 10 Fluency": "Fast take away to 10",
  "Addition within 20": "Add up to 20",
  "Subtraction within 20": "Take away to 20",
  "Add and Subtract within 5": "Add and take away to 5",
  "Decompose Numbers to 10": "Break numbers apart",
  "Make 10": "Make a 10",
  "Ways to Make 10": "Ways to make 10",
  "Commutative Property": "Add in any order",
  "Subtraction as Unknown Addend": "Find the missing number",
  "Missing Addend Problems": "Find the missing number",
  "Fluency within 10": "Fast adding to 10",
  "Fluency within 20": "Fast adding to 20",
  "Fluency within 100": "Fast adding to 100",
  "Fluently Add within 100": "Fast adding to 100",
  "Add within 20": "Add up to 20",
  "Subtract within 20": "Take away to 20",
  "Add within 100": "Add up to 100",
  "Add Tens": "Add tens",
  "Add Two-Digit Numbers": "Add bigger numbers",
  "Subtract Two-Digit Numbers": "Take away bigger numbers",
  "Add within 1000": "Add big numbers",
  "Subtract within 1000": "Take away big numbers",
  "Add and Subtract within 1000": "Big adding and taking away",
  "Word Problems within 20": "Math stories to 20",
  "Word Problems Two-Step": "Two-step math stories",
  "Two-Step Word Problems": "Two-step math stories",
  "Odd and Even": "Odd and even numbers",

  // ---- Math: place value ----
  "Tens and Ones": "Tens and ones",
  "Hundreds Tens Ones": "Hundreds, tens, and ones",
  "Hundreds, Tens, Ones": "Hundreds, tens, and ones",
  "Read and Write to 1000": "Numbers up to 1000",
  "Read Write Numbers to 1000": "Numbers up to 1000",

  // ---- Math: multiplication / division ----
  "Equal Groups": "Equal groups",
  "Arrays": "Rows and columns",
  "Arrays and Repeated Addition": "Rows and groups",
  "Repeated Addition": "Adding the same number",
  "Multiplication Concept": "What times means",
  "Multiply by 2, 5, 10": "Times 2, 5, and 10",
  "Multiply by 3, 4, 6": "Times 3, 4, and 6",
  "Multiply by 7, 8, 9": "Times 7, 8, and 9",
  "Multiply by One-Digit": "Times one number",
  "Multiply Two-Digit by Two-Digit": "Times bigger numbers",
  "Multiply by Multiples of 10": "Times tens",
  "Division Concept": "Sharing into groups",
  "Division Facts within 100": "Division facts",
  "Divide by One-Digit": "Divide into groups",
  "Division with Remainders": "Division with leftovers",
  "Word Problems Multiply Divide": "Times and sharing stories",

  // ---- Math: fractions / decimals ----
  "Understand Fractions": "Parts of a whole",
  "Fractions on Number Line": "Fractions on a line",
  "Equivalent Fractions": "Equal fractions",
  "Equivalent Fractions Advanced": "Equal fractions",
  "Compare Fractions": "Compare fractions",
  "Add Fractions Same Denominator": "Add fractions",
  "Subtract Fractions Same Denominator": "Take away fractions",
  "Add Fractions Unlike Denominators": "Add different fractions",
  "Subtract Fractions Unlike Denominators": "Take away different fractions",
  "Multiply Fraction by Whole Number": "Times a fraction",
  "Multiply Fractions": "Times fractions",
  "Divide Fractions": "Divide fractions",
  "Fraction Word Problems": "Fraction stories",
  "Understand Decimals": "Numbers with a dot",
  "Compare Decimals": "Compare dot numbers",
  "Read Write Decimals to Thousandths": "Tiny dot numbers",
  "Compare Decimals to Thousandths": "Compare tiny numbers",
  "Add Decimals": "Add dot numbers",
  "Subtract Decimals": "Take away dot numbers",
  "Multiply Decimals": "Times dot numbers",
  "Divide Decimals": "Divide dot numbers",

  // ---- Math: factors / patterns ----
  "Find Factor Pairs": "Number pairs",
  "Prime and Composite": "Prime numbers",
  "Multiples": "Counting by numbers",
  "Number Patterns": "Number patterns",
  "Analyze Patterns": "Find the pattern",
  "Generate Number Patterns": "Make number patterns",
  "Write Expressions": "Write math sentences",
  "Order of Operations": "Math step order",

  // ---- Math: geometry / measurement ----
  "Position Words": "Over, under, beside",
  "2D Shape Names": "Flat shape names",
  "Identify 2D Shapes": "Name flat shapes",
  "Identify 3D Shapes": "Name solid shapes",
  "Analyze Shapes": "Look closely at shapes",
  "Compare Sizes": "Big and small",
  "Defining Attributes of Shapes": "What makes each shape",
  "Compose Shapes": "Build with shapes",
  "Partition Shapes": "Share shapes into parts",
  "Identify Quadrilaterals": "Four-sided shapes",
  "Classify Triangles": "Kinds of triangles",
  "Lines and Symmetry": "Matching halves",
  "Measure Angles": "Measure corners",
  "Understand Area": "Space inside a shape",
  "Area of Rectangles": "Space in a rectangle",
  "Understand Perimeter": "Around the edge",
  "Area and Perimeter Problems": "Area and edge stories",
  "Understand Volume": "How much fits inside",
  "Calculate Volume": "Measure how much fits",
  "Coordinate Graphing": "Points on a grid",
  "Analyze Coordinate Graphs": "Reading a grid",
  "Order by Length": "Line up by size",
  "Measure with Units": "Measure with blocks",
  "Measure Length": "Measure how long",
  "Measure with Standard Units": "Measure with a ruler",
  "Word Problems with Length": "Measuring math stories",
  "Convert Measurements": "Change units",
  "Organize Data": "Sort and chart",
  "Tell Time to Hour": "Tell time by the hour",
  "Tell Time to Half Hour": "Tell time to the half hour",
  "Tell Time to 5 Minutes": "Tell time to 5 minutes",
  "Money Skills": "Counting money",
  "Count Money": "Counting money",

  // ---- Science ----
  "Living Things Need": "What living things need",
  "Humans Use Resources": "What we use from nature",
  "Weather Patterns": "Kinds of weather",
  "Severe Weather": "Big storms and safety",
  "Push and Pull": "Push and pull",
  "Motion Prediction": "How things move",
  "Ask Questions": "Ask good questions",
  "Make Observations": "Look and notice",
  "Parent and Offspring": "Animal babies and parents",
  "Animal Behaviors": "What animals do",
  "Inherited Traits": "How we look like family",
  "Sun and Moon Patterns": "The sun and moon",
  "Daylight Changes": "Day and night",
  "Sound Vibrations": "How sounds are made",
  "Light and Materials": "Light and shadows",
  "Communication with Light/Sound": "Talk with light and sound",
  "Simple Investigations": "Try an experiment",
  "Analyze Data": "Look at what we found",
  "Plant Growth": "How plants grow",
  "Seed Dispersal": "How seeds travel",
  "Habitats": "Animal homes",
  "Earth Changes": "How land changes",
  "Land and Water": "Land and water",
  "Mapping Land and Water": "Maps of land and water",
  "Material Properties": "What things are made of",
  "Testing Materials": "Testing materials",
  "Heating and Cooling": "Hot and cold changes",
  "Reversible Changes": "Changes you can undo",
  "Use Math in Science": "Counting in science",
  "Simple Explanations": "Tell why it happens",

  // ---- Character ----
  "Showing Kindness": "Being kind",
  "Sharing with Others": "Sharing with friends",
  "Kind Words": "Kind words",
  "Helping at Home": "Helping at home",
  "Helping Others": "Helping others",
  "Following Instructions": "Listening and following",
  "Respecting Adults": "Respecting grown-ups",
  "Saying Thank You": "Saying thank you",
  "Thankful Heart": "A thankful heart",
  "Telling the Truth": "Telling the truth",
  "Compassion for Others": "Caring for others",
  "Including Others": "Including everyone",
  "Encouraging Words": "Kind, cheering words",
  "Patience": "Waiting patiently",
  "Managing Emotions": "Big feelings",
  "Thinking Before Acting": "Think first",
  "Caring for Belongings": "Taking care of things",
  "Taking Care of Belongings": "Taking care of things",
  "Completing Tasks": "Finishing what you start",
  "Admitting Mistakes": "Saying sorry",
  "Keeping Promises": "Keeping promises",
  "Accepting Consequences": "Owning your choices",
  "Serving Others": "Helping others",
  "Forgiving Others": "Forgiving friends",
  "Standing Up for Others": "Standing up for friends",
  "Trying New Things": "Trying new things",
  "Standing for Truth": "Doing what's right",
  "Facing Fears": "Being brave",
  "Not Giving Up": "Not giving up",
  "Learning from Mistakes": "Learning from mistakes",
  "Celebrating Others": "Cheering for others",
  "Accepting Help": "Letting others help",

  // ---- Grades 6 to 8 (NL-11): names for ages 11 to 13 ----
  "Ratios and Unit Rates": "Ratios and unit rates",
  "Integers and Absolute Value": "Negative numbers and absolute value",
  "Expressions and One-Step Equations": "Expressions and one-step equations",
  "Area and Surface Area": "Area and surface area",
  "Mean, Median and Range": "Mean, median and range",
  "Proportions and Percent Change": "Proportions and percents",
  "Operations with Rational Numbers": "Adding and multiplying signed numbers",
  "Two-Step Equations and Inequalities": "Two-step equations and inequalities",
  "Circles, Angles and Scale Drawings": "Circles, angles and scale drawings",
  "Probability and Sampling": "Probability and samples",
  "Slope and Linear Relationships": "Slope and straight-line graphs",
  "Exponents, Roots and Scientific Notation": "Exponents, square roots and big numbers",
  "Linear Equations and Systems": "Linear equations and systems",
  "Pythagorean Theorem and Solid Volumes": "Pythagorean theorem and volumes",
  "Scatter Plots and Two-Way Tables": "Scatter plots and data tables",
  "Central Idea and Summary": "Central idea and summary",
  "Greek and Latin Roots": "Word roots from Greek and Latin",
  "Figurative Language in Context": "Figurative language",
  "Claims and Evidence": "Claims and evidence",
  "Organizing Informative Writing": "Organizing your writing",
  "Analyzing How Ideas Develop": "How ideas develop in a text",
  "Context Clues and Word Roots": "Context clues and roots",
  "Figurative and Connotative Meaning": "Figurative and connotative meaning",
  "Evaluating Arguments and Reasoning": "Evaluating arguments",
  "Writing Arguments with Reasons": "Writing arguments with reasons",
  "Analyzing Conflicting Information": "Comparing different accounts",
  "Analogies and Nuances in Word Meaning": "Word analogies and shades of meaning",
  "Irony, Puns and Verbal Irony": "Irony and wordplay",
  "Evaluating Evidence and Fallacies": "Spotting weak reasoning",
  "Research and Citing Sources": "Research and citing sources",
  "Cells and Living Systems": "Cells and body systems",
  "Weather, Climate and the Water Cycle": "Weather, climate and water",
  "Matter, Energy and Forces": "Matter, energy and forces",
  "Ecosystems and Energy Flow": "Ecosystems and food webs",
  "Plate Tectonics and Earth's Layers": "Plate tectonics and Earth's layers",
  "Atoms, Elements and Chemical Reactions": "Atoms, elements and reactions",
  "Heredity, Genes and Natural Selection": "Genes and natural selection",
  "Earth, Moon and Solar System": "Earth, the Moon and the solar system",
  "Forces, Motion and Waves": "Forces, motion and waves",
  "Integrity Under Pressure": "Integrity under pressure",
  "Respecting Differences": "Respecting differences",
  "Trusting God for Wisdom": "Trusting God for wisdom",
  "Owning Your Responsibilities": "Owning your responsibilities",
  "Courage to Stand for Others": "Courage to stand up for others",
  "Loving Others as Christ Loved": "Loving others as Christ loved",
  "Perseverance Toward Long-Term Goals": "Perseverance toward big goals",
  "Stewardship of Time and Resources": "Managing time and resources wisely",
  "Working Heartily for the Lord": "Working heartily for the Lord",

  // ---- V2 reading skills (underscore ids, see server/seedSkillsV2.ts) ----
  digraph_sh: "The sh sound",
  digraph_ch: "The ch sound",
  digraph_th: "The th sound",
  digraph_wh: "The wh sound",
  digraph_ck: "The ck sound",
  sight_words_first_25: "Words you see everywhere",
};

// Jargon tokens that must never survive into a kid-facing name, even via the fallback.
// Mirrors the assertion list in tests/characterization/kid-skill-names.test.ts.
const JARGON_PATTERN =
  /\b(emergent|cardinality|phoneme|phonological|prosody|correspondence|comprehension strategies|multisyllabic|affixes)\b/gi;

/**
 * Turns a raw/underscored skill name or fallback into a safe, kid-readable string:
 * strips underscores and standards codes, removes jargon tokens, collapses spaces.
 * Never returns an empty string.
 */
function safeFallback(raw?: string): string {
  const cleaned = (raw ?? "")
    .replace(/_/g, " ")
    .replace(JARGON_PATTERN, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : "Today's activity";
}

/**
 * Kid-friendly display name for a skill. Prefers the explicit map; otherwise cleans the
 * skill name (or the provided fallback) into something a 5 year old can read and hear.
 *
 * @param skillName internal curriculum skill name (e.g. "Read Emergent Texts", "digraph_sh")
 * @param subject   optional subject (READING/MATH/...), reserved for disambiguation
 * @param fallback  optional text to use when there is no skill name (e.g. a devotional title)
 */
export function kidSkillName(skillName?: string, subject?: string, fallback?: string): string {
  if (skillName) {
    const mapped = KID_SKILL_NAMES[skillName];
    if (mapped) return mapped;
    // Unmapped skill name: clean it rather than leak the raw/underscored internal name.
    return safeFallback(skillName);
  }
  // No skill (e.g. a devotional): keep the provided title, cleaned and never empty.
  return safeFallback(fallback);
}
