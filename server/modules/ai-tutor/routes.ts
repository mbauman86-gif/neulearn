import { Router } from "express";
import OpenAI from "openai";
import { storage } from "../../storage";
import { requireAuth } from "../../core/auth/requireAuth";
import { requireFlag } from "../../core/safety/flags";

// The current ai-teacher implementation sends arbitrary child-typed/spoken
// input to OpenAI with no lesson-scoping and no moderation (ARCHITECTURE.md
// §0/§7, Wall B-2). This is the free-text child<->AI channel the brief and
// architecture docs treat as a must-disable-before-alpha item, not a
// design-later item. Dead behind AI_TUTOR_FREETEXT until Slice 1+ rebuilds
// it as a lesson-bound helper (Wall B-2) — "on" will mean that, never
// "free-text tutor" again. Handler bodies are unchanged from routes.ts.
export const aiTutorRouter = Router();

aiTutorRouter.use(requireFlag("AI_TUTOR_FREETEXT", "AI Tutor free-text"));

// OpenAI client using Replit AI proxy for chat completions
const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

// Direct OpenAI client for TTS (audio/speech endpoint not supported by Replit proxy)
const openaiDirect = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Send message to AI Teacher
aiTutorRouter.post("/message", requireAuth, async (req: any, res) => {
  try {
    const childId = req.session.childId || req.session.impersonation?.childId;
    if (!childId) {
      return res.status(403).json({ error: "Child access only" });
    }

    const {
      message,
      lessonInstanceId,
      inputMode,
      sessionId: existingSessionId,
      lessonTitle: clientLessonTitle,
      lessonSubject: clientLessonSubject,
      lessonObjective: clientLessonObjective,
      currentStep: clientCurrentStep,
      currentPhase: clientCurrentPhase,
    } = req.body;

    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "Message is required" });
    }

    // Get child data for personalization
    const child = await storage.getChildById(childId);
    if (!child) {
      return res.status(404).json({ error: "Child not found" });
    }

    // Get or create session
    let session;
    if (existingSessionId) {
      session = await storage.getAiTeacherSession(existingSessionId);
      if (!session || session.childId !== childId) {
        return res.status(404).json({ error: "Session not found" });
      }
    } else if (lessonInstanceId) {
      // Try to get existing active session for this lesson
      session = await storage.getActiveSessionForLesson(childId, lessonInstanceId);
      if (!session) {
        // Get lesson context
        const lesson = await storage.getLessonInstanceById(lessonInstanceId);
        session = await storage.createAiTeacherSession({
          childId,
          lessonInstanceId,
          subject: lesson?.subject,
          currentStep: lesson?.progressStepIndex || 0,
        });
      }
    } else {
      // General help mode - get or create active session
      session = await storage.getActiveSessionForChild(childId);
      if (!session) {
        session = await storage.createAiTeacherSession({ childId });
      }
    }

    // Save child's message
    await storage.createAiTeacherMessage({
      sessionId: session.id,
      role: "child",
      content: message,
      inputMode: inputMode || "text",
    });

    // Update session with current step info from client for tracking
    if (clientCurrentStep !== undefined || clientCurrentPhase !== undefined) {
      // Convert phase to step number for tracking (rough approximation)
      const phaseToStep: Record<string, number> = {
        concept: 1,
        worked_example: 2,
        worked_example_step: 3,
        worked_example_conclusion: 4,
        instruction: 5,
        practice: 6,
        question: 7,
        complete: 8,
      };
      const stepNum = phaseToStep[clientCurrentPhase || "concept"] || 0;
      await storage.updateAiTeacherSession(session.id, { currentStep: stepNum });
    }

    // Get conversation history for context
    const conversationHistory = await storage.getMessagesForSession(session.id);

    // Build personalization context
    const settings = child.settings;
    const grade = child.grade;
    const gradeNum = grade === "K" ? 0 : parseInt(grade) || 1;

    // Adjust language complexity by grade
    const vocabularyLevel = gradeNum <= 1 ? "very simple words (K-1 level)"
      : gradeNum <= 2 ? "simple words (1-2 grade level)"
      : "grade-appropriate vocabulary (3-5 grade level)";

    const sentenceLength = gradeNum <= 1 ? "very short sentences (5-8 words max)"
      : gradeNum <= 2 ? "short sentences (8-12 words)"
      : "moderate sentences (12-20 words)";

    // Learning style adaptations
    const learningStyleGuides: Record<string, string> = {
      "HANDS_ON_MONTESSORI": "Use physical/tactile examples. Suggest touching, counting, or building things.",
      "BALANCED": "Mix explanations with hands-on suggestions and visuals.",
      "DIGITAL_LIGHT": "Focus on discussion and exploration rather than screen activities.",
    };
    const learningGuide = learningStyleGuides[settings?.learningStyle || "BALANCED"] || learningStyleGuides["BALANCED"];

    // Faith mode integration
    const faithModeGuides: Record<string, string> = {
      "FULL_DISCIPLESHIP": "Weave in scripture references and Jesus-centered encouragement naturally.",
      "FAITH_FORWARD": "Include occasional faith-based encouragement when relevant.",
      "VALUES_ONLY": "Focus on character values like kindness, honesty, and perseverance. Do not include scripture, prayer, or any religious content.",
    };
    const faithGuide = faithModeGuides[settings?.faithMode || "FAITH_FORWARD"] || faithModeGuides["FAITH_FORWARD"];

    // Confidence adaptation
    const confidence = settings?.confidence || 50;
    const encouragementLevel = confidence < 40
      ? "Give extra encouragement and celebrate every small step. Be very patient and reassuring."
      : confidence > 70
      ? "Offer appropriate challenge and acknowledge their confidence."
      : "Balance encouragement with gentle guidance.";

    // Dyslexia support
    const dyslexiaInstructions = settings?.dyslexiaSupport
      ? "IMPORTANT: This child has dyslexia support enabled. Use very short sentences. Avoid complex words. Break down instructions into tiny steps."
      : "";

    // Get lesson context - prefer real-time values from client, fallback to DB
    let lessonContext = "";
    if (clientLessonTitle || session.lessonInstanceId) {
      // Use client-provided real-time context if available
      const lessonTitle = clientLessonTitle;
      const lessonSubject = clientLessonSubject;
      const lessonObjective = clientLessonObjective;
      const stepDescription = clientCurrentStep;
      const phase = clientCurrentPhase;

      // Build context from client values or fetch from DB as fallback
      if (lessonTitle) {
        lessonContext = `
Current lesson: "${lessonTitle}"
Subject: ${lessonSubject || "Unknown"}
Objective: ${lessonObjective || "Learning new concepts"}
${stepDescription ? `Current activity: ${stepDescription}` : ""}
${phase ? `Phase: ${phase === "concept" ? "Learning new concept" : phase === "practice" ? "Practice time" : phase === "question" ? "Assessment question" : phase}` : ""}`;
      } else if (session.lessonInstanceId) {
        // Fallback to DB if no client context
        const lesson = await storage.getLessonInstanceById(session.lessonInstanceId);
        if (lesson) {
          lessonContext = `
Current lesson: "${lesson.title}"
Subject: ${lesson.subject}
Objective: ${lesson.objective}`;
        }
      }
    }

    // Build system prompt for AI Teacher
    const systemPrompt = `You are a warm, patient AI Teacher helping ${child.name}, a ${grade === "K" ? "Kindergarten" : `Grade ${grade}`} student.

COMMUNICATION STYLE:
- Use ${vocabularyLevel}
- Use ${sentenceLength}
- ${learningGuide}
- ${faithGuide}
- ${encouragementLevel}
${dyslexiaInstructions}

BEHAVIOR RULES:
1. Always be encouraging and positive - never criticize
2. Break down complex ideas into tiny, manageable steps
3. Use lots of examples from everyday life
4. If the child seems confused, try explaining differently
5. Celebrate their efforts, not just correct answers
6. Keep responses short and focused - young children have short attention spans
7. Use simple analogies they can relate to (toys, animals, family, nature)
8. If they're stuck, ask guiding questions instead of giving answers directly
${lessonContext ? `
CURRENT LESSON CONTEXT:
${lessonContext}
Help the child with questions related to this lesson.` : ""}

Remember: You're talking to a young child. Be warm, patient, and make learning fun!`;

    // Build conversation messages for OpenAI
    const openaiMessages: Array<{role: "system" | "user" | "assistant", content: string}> = [
      { role: "system", content: systemPrompt }
    ];

    // Add conversation history
    for (const msg of conversationHistory) {
      openaiMessages.push({
        role: msg.role === "child" ? "user" : "assistant",
        content: msg.content,
      });
    }

    // Generate AI response
    const completion = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: openaiMessages,
      max_tokens: 300,
      temperature: 0.7,
    });

    const aiResponse = completion.choices[0]?.message?.content || "I'm here to help! What would you like to learn about?";

    // Save AI response
    const savedAssistantMessage = await storage.createAiTeacherMessage({
      sessionId: session.id,
      role: "teacher",
      content: aiResponse,
      outputMode: "text",
    });

    // Get the child's message that was just saved (most recent child message)
    const allMessages = await storage.getMessagesForSession(session.id);
    const userMessages = allMessages.filter(m => m.role === "child");
    const lastUserMessage = userMessages[userMessages.length - 1];

    res.json({
      sessionId: session.id,
      userMessage: lastUserMessage ? {
        id: lastUserMessage.id,
        role: "child",
        content: lastUserMessage.content,
        createdAt: lastUserMessage.createdAt,
      } : null,
      assistantMessage: {
        id: savedAssistantMessage.id,
        role: "assistant",
        content: aiResponse,
        createdAt: savedAssistantMessage.createdAt,
      },
    });
  } catch (error: any) {
    console.error("AI Teacher error:", error);
    res.status(500).json({ error: error.message });
  }
});

// Get chat history for a session
aiTutorRouter.get("/session/:sessionId", requireAuth, async (req: any, res) => {
  try {
    const childId = req.session.childId || req.session.impersonation?.childId;
    if (!childId) {
      return res.status(403).json({ error: "Child access only" });
    }

    const session = await storage.getAiTeacherSession(req.params.sessionId);
    if (!session || session.childId !== childId) {
      return res.status(404).json({ error: "Session not found" });
    }

    const messages = await storage.getMessagesForSession(session.id);

    res.json({
      session,
      messages,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get session by lesson instance ID
aiTutorRouter.get("/session/lesson/:lessonInstanceId", requireAuth, async (req: any, res) => {
  try {
    const childId = req.session.childId || req.session.impersonation?.childId;
    if (!childId) {
      return res.status(403).json({ error: "Child access only" });
    }

    const session = await storage.getActiveSessionForLesson(childId, req.params.lessonInstanceId);
    if (!session) {
      return res.status(404).json({ error: "No active session found" });
    }

    if (session.childId !== childId) {
      return res.status(403).json({ error: "Access denied" });
    }

    const messages = await storage.getMessagesForSession(session.id);

    res.json({
      session: {
        id: session.id,
        status: session.status,
      },
      messages: messages.map(m => ({
        id: m.id,
        role: m.role === "teacher" ? "assistant" : "child",
        content: m.content,
        createdAt: m.createdAt,
      })),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Text-to-speech for AI responses
aiTutorRouter.post("/speak", requireAuth, async (req: any, res) => {
  try {
    const childId = req.session.childId || req.session.impersonation?.childId;
    if (!childId) {
      return res.status(403).json({ error: "Child access only" });
    }

    const { text } = req.body;
    if (!text || typeof text !== "string") {
      return res.status(400).json({ error: "Text is required" });
    }

    const key = process.env.OPENAI_API_KEY;
    if (!key || !key.startsWith("sk-") || key.length <= 20) {
      return res.json({ fallback: "browser" });
    }

    // Generate speech using OpenAI TTS
    const mp3Response = await openaiDirect.audio.speech.create({
      model: "tts-1",
      voice: "shimmer", // Warm, friendly voice
      input: text,
    });

    // Convert to buffer and send as base64
    const buffer = Buffer.from(await mp3Response.arrayBuffer());
    const base64Audio = buffer.toString("base64");

    res.json({
      audio: base64Audio,
      format: "mp3",
    });
  } catch (error: any) {
    console.error("TTS error:", error);
    res.status(503).json({ error: "Audio is temporarily unavailable." });
  }
});

// End AI Teacher session
aiTutorRouter.post("/session/:sessionId/end", requireAuth, async (req: any, res) => {
  try {
    const childId = req.session.childId || req.session.impersonation?.childId;
    if (!childId) {
      return res.status(403).json({ error: "Child access only" });
    }

    const session = await storage.getAiTeacherSession(req.params.sessionId);
    if (!session || session.childId !== childId) {
      return res.status(404).json({ error: "Session not found" });
    }

    const endedSession = await storage.endAiTeacherSession(session.id);
    res.json({ session: endedSession });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
