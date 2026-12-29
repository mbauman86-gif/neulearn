/**
 * Quiet Hill's built-in verses, for days with no written devotional. Scripture is from the
 * Berean Standard Bible, which is dedicated to the public domain. Some entries quote only
 * part of a verse.
 */
export const QUIET_HILL_TRANSLATION = "BSB";

export interface QuietHillActivity {
  readonly prompt: string;
  readonly picture: "sun" | "heart" | "lantern" | "tree" | "hug" | "flower" | "friends" | "water" | "smile" | "map";
  readonly taps: readonly string[];
}

export interface QuietHillVerse {
  readonly scriptureReference: string;
  readonly scriptureText: string;
  readonly title: string;
  readonly explanation: string;
  readonly reflection: string;
  readonly prayerPrompt: string;
  readonly activity: QuietHillActivity;
}

export interface QuietHillDay extends QuietHillVerse {
  readonly key: string;
  readonly source: "devotional" | "built-in";
  readonly translation: string | null;
}

export const QUIET_HILL_VERSES: readonly QuietHillVerse[] = [
  {
    "scriptureReference": "Psalm 118:24",
    "scriptureText": "This is the day that the LORD has made; we will rejoice and be glad in it.",
    "title": "A happy new day",
    "explanation": "God made today. It is a gift, and we can be glad.",
    "reflection": "What is one happy thing about today?",
    "prayerPrompt": "Dear God, thank You for this new day. Amen.",
    "activity": {
      "prompt": "Tap each one and say thank you for today.",
      "picture": "sun",
      "taps": [
        "Thank you for the sun.",
        "Thank you for my family.",
        "Thank you for today."
      ]
    }
  },
  {
    "scriptureReference": "1 John 4:19",
    "scriptureText": "We love because He first loved us.",
    "title": "God loved us first",
    "explanation": "God loved you before you could do anything at all. That is why we can love others.",
    "reflection": "Who can you show love to today?",
    "prayerPrompt": "Dear God, thank You for loving me first. Amen.",
    "activity": {
      "prompt": "Tap each heart to share God's love.",
      "picture": "heart",
      "taps": [
        "God loves me.",
        "I can love my family.",
        "I can love my friends."
      ]
    }
  },
  {
    "scriptureReference": "Psalm 56:3",
    "scriptureText": "When I am afraid, I put my trust in You.",
    "title": "Brave with God",
    "explanation": "When something feels scary, you can talk to God. He is right there with you.",
    "reflection": "What helps you feel brave?",
    "prayerPrompt": "Dear God, help me trust You when I feel afraid. Amen.",
    "activity": {
      "prompt": "Tap each lantern to light up the dark.",
      "picture": "lantern",
      "taps": [
        "God is with me.",
        "I can trust God.",
        "I can be brave."
      ]
    }
  },
  {
    "scriptureReference": "Psalm 23:1",
    "scriptureText": "The LORD is my shepherd; I shall not want.",
    "title": "My good shepherd",
    "explanation": "A shepherd takes care of the sheep. God takes care of you like that.",
    "reflection": "How does God take care of you?",
    "prayerPrompt": "Dear God, thank You for taking care of me. Amen.",
    "activity": {
      "prompt": "Tap each one to remember how God cares for you.",
      "picture": "tree",
      "taps": [
        "God gives me food.",
        "God gives me a home.",
        "God watches over me."
      ]
    }
  },
  {
    "scriptureReference": "Ephesians 4:32",
    "scriptureText": "Be kind and tenderhearted to one another, forgiving each other just as in Christ God forgave you.",
    "title": "Be kind to each other",
    "explanation": "God is kind to us and forgives us. We can be kind and forgive too.",
    "reflection": "Who needs a kind word today?",
    "prayerPrompt": "Dear God, help me be kind and forgiving. Amen.",
    "activity": {
      "prompt": "Tap each one to share a kind thing.",
      "picture": "hug",
      "taps": [
        "A kind word.",
        "A helping hand.",
        "I forgive you."
      ]
    }
  },
  {
    "scriptureReference": "Psalm 119:105",
    "scriptureText": "Your word is a lamp to my feet and a light to my path.",
    "title": "A light for my path",
    "explanation": "God's Word is like a lamp. It shows us the way to go.",
    "reflection": "Where do you need God's light today?",
    "prayerPrompt": "Dear God, let Your Word light my way. Amen.",
    "activity": {
      "prompt": "Tap each lantern to light the path.",
      "picture": "lantern",
      "taps": [
        "God's Word shows the way.",
        "I can listen to God.",
        "I can follow God's way."
      ]
    }
  },
  {
    "scriptureReference": "1 Thessalonians 5:18",
    "scriptureText": "Give thanks in every circumstance, for this is God's will for you in Christ Jesus.",
    "title": "Say thank you",
    "explanation": "We can thank God on happy days and on hard days too.",
    "reflection": "What can you thank God for right now?",
    "prayerPrompt": "Dear God, thank You for being good every day. Amen.",
    "activity": {
      "prompt": "Tap each flower and say thank you.",
      "picture": "flower",
      "taps": [
        "Thank you, God.",
        "Thank you for my friends.",
        "Thank you for loving me."
      ]
    }
  },
  {
    "scriptureReference": "Psalm 147:4",
    "scriptureText": "He determines the number of the stars; He calls them each by name.",
    "title": "God knows every star",
    "explanation": "God made all the stars and knows each one. He knows you by name too.",
    "reflection": "How does it feel that God knows your name?",
    "prayerPrompt": "Dear God, thank You for knowing me. Amen.",
    "activity": {
      "prompt": "Tap each one to remember God knows it by name.",
      "picture": "sun",
      "taps": [
        "God made the sky.",
        "God knows every star.",
        "God knows my name."
      ]
    }
  },
  {
    "scriptureReference": "Matthew 19:14",
    "scriptureText": "Let the little children come to Me, and do not hinder them! For the kingdom of heaven belongs to such as these.",
    "title": "Jesus loves children",
    "explanation": "Jesus wanted children to come close to Him. He loves you too.",
    "reflection": "What would you like to tell Jesus?",
    "prayerPrompt": "Dear Jesus, thank You for loving me. Amen.",
    "activity": {
      "prompt": "Tap each one to come close to Jesus.",
      "picture": "friends",
      "taps": [
        "Jesus loves children.",
        "I can come to Jesus.",
        "Jesus loves me."
      ]
    }
  },
  {
    "scriptureReference": "John 3:16",
    "scriptureText": "For God so loved the world that He gave His one and only Son, that everyone who believes in Him shall not perish but have eternal life.",
    "title": "God's biggest gift",
    "explanation": "God loves the whole world so much that He sent His Son, Jesus.",
    "reflection": "What is the best gift you know?",
    "prayerPrompt": "Dear God, thank You for sending Jesus. Amen.",
    "activity": {
      "prompt": "Tap each heart to remember God's big love.",
      "picture": "heart",
      "taps": [
        "God loves the world.",
        "God sent Jesus.",
        "God loves me."
      ]
    }
  },
  {
    "scriptureReference": "1 Peter 5:7",
    "scriptureText": "Cast all your anxiety on Him, because He cares for you.",
    "title": "Give God your worries",
    "explanation": "When you feel worried, you can give that worry to God. He cares about you.",
    "reflection": "Is there a worry you can give to God?",
    "prayerPrompt": "Dear God, I give You my worries. Amen.",
    "activity": {
      "prompt": "Tap each one to give a worry to God.",
      "picture": "water",
      "taps": [
        "God cares for me.",
        "I can tell God my worries.",
        "God holds them for me."
      ]
    }
  },
  {
    "scriptureReference": "Psalm 139:14",
    "scriptureText": "I praise You, for I am fearfully and wonderfully made.",
    "title": "Wonderfully made",
    "explanation": "God made you with great care. You are wonderfully made.",
    "reflection": "What is something special about you?",
    "prayerPrompt": "Dear God, thank You for making me. Amen.",
    "activity": {
      "prompt": "Tap each one to thank God for how He made you.",
      "picture": "smile",
      "taps": [
        "God made my smile.",
        "God made my hands.",
        "God made me wonderful."
      ]
    }
  },
  {
    "scriptureReference": "Joshua 1:9",
    "scriptureText": "Be strong and courageous. Do not be afraid; do not be discouraged, for the LORD your God is with you wherever you go.",
    "title": "God goes with you",
    "explanation": "Wherever you go, God is with you. You are never alone.",
    "reflection": "Where will you go with God today?",
    "prayerPrompt": "Dear God, thank You for going with me everywhere. Amen.",
    "activity": {
      "prompt": "Tap each one to remember God is there.",
      "picture": "friends",
      "taps": [
        "God is at home.",
        "God is outside.",
        "God is with me everywhere."
      ]
    }
  },
  {
    "scriptureReference": "John 13:34",
    "scriptureText": "Love one another. As I have loved you, so you also must love one another.",
    "title": "Love one another",
    "explanation": "Jesus loves us, and He asks us to love each other the same way.",
    "reflection": "How can you love someone today?",
    "prayerPrompt": "Dear Jesus, help me love others like You do. Amen.",
    "activity": {
      "prompt": "Tap each one to share love.",
      "picture": "heart",
      "taps": [
        "I can share.",
        "I can help.",
        "I can be gentle."
      ]
    }
  }
];

/** The activity that goes with a written devotional. */
export const DEFAULT_QUIET_HILL_ACTIVITY: QuietHillActivity = {
  prompt: "Tap each lantern to say thank you to God.",
  picture: "lantern",
  taps: ["Thank you, God.", "Thank you for today.", "Thank you for loving me."],
};

export const isFaithMode = (mode: string | null | undefined): boolean =>
  mode === "FAITH_FORWARD" || mode === "FULL_DISCIPLESHIP";

/** One verse a day, walking through the whole set. */
export function quietHillVerseFor(date: string): QuietHillVerse {
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  const n = QUIET_HILL_VERSES.length;
  return QUIET_HILL_VERSES[((day % n) + n) % n];
}
