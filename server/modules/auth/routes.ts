import { Router } from "express";
import bcrypt from "bcrypt";
import { storage } from "../../storage";
import { requireAuth } from "../../core/auth/requireAuth";
import { insertUserSchema } from "@shared/schema";

// Parent + child authentication and parent-impersonation-of-child. Moved
// out of routes.ts verbatim (ARCHITECTURE.md §2.2: "auth — self-contained.
// Extract first.") — handler bodies unchanged, location only.
export const authRouter = Router();

// Round 8: the light grown-up touch and picture-first sibling answers both need the
// child's own reading stage client side. Read from this child's own settings only, so
// no other child's data is ever exposed.
async function readingStageOf(childId: string): Promise<string> {
  const settings = await storage.getChildSettings(childId);
  return settings?.readingStage ?? "pre_reader";
}

  // Parent authentication routes
authRouter.post("/api/auth/signup", async (req, res) => {
    try {
      const data = insertUserSchema.parse(req.body);
      
      // Check if user already exists
      const existingUser = await storage.getUserByEmail(data.email);
      if (existingUser) {
        return res.status(400).json({ error: "Email already registered" });
      }

      // Hash password
      const passwordHash = await bcrypt.hash(data.password, 10);
      
      // Create user
      const user = await storage.createUser(data.email, passwordHash);
      
      // Store in session. A child session left on this device ends here.
      delete req.session.childId;
      delete req.session.impersonation;
      req.session.userId = user.id;
      req.session.role = user.role;
      
      // Explicitly save session before responding
      req.session.save((err: any) => {
        if (err) {
          console.error('[AUTH] Session save error:', err);
          return res.status(500).json({ error: "Session error" });
        }
        res.json({ 
          user: { id: user.id, email: user.email, role: user.role }
        });
      });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

authRouter.post("/api/auth/login", async (req, res) => {
    try {
      const { email, password } = req.body;
      
      // Find user
      const user = await storage.getUserByEmail(email);
      if (!user) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      // Verify password
      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      // Store in session. A child session left on this device ends here.
      delete req.session.childId;
      delete req.session.impersonation;
      req.session.userId = user.id;
      req.session.role = user.role;
      
      // Explicitly save session before responding
      req.session.save((err: any) => {
        if (err) {
          console.error('[AUTH] Session save error:', err);
          return res.status(500).json({ error: "Session error" });
        }
        res.json({ 
          user: { id: user.id, email: user.email, role: user.role }
        });
      });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

authRouter.post("/api/auth/logout", requireAuth, (req: any, res) => {
    req.session.destroy((err: any) => {
      if (err) {
        console.error('[AUTH] Error destroying session:', err);
        return res.status(500).json({ error: "Failed to logout" });
      }
      res.clearCookie('connect.sid');
      res.json({ success: true });
    });
  });

  // Get current user
authRouter.get("/api/auth/me", requireAuth, async (req: any, res) => {
    // Check if parent is impersonating a child
    if (req.session.impersonation) {
      const child = await storage.getChildById(req.session.impersonation.childId);
      if (!child) {
        // Clear invalid impersonation
        delete req.session.impersonation;
        delete req.session.childId;
        return res.status(404).json({ error: "Child not found" });
      }
      return res.json({
        id: child.id,
        name: child.name,
        grade: child.grade,
        readingStage: await readingStageOf(child.id),
        parentId: child.parentId,
        role: "CHILD",
        impersonatedByParentId: req.session.impersonation.parentUserId
      });
    }

    if (req.session.userId) {
      const user = await storage.getUserById(req.session.userId);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }
      return res.json({ id: user.id, email: user.email, role: user.role });
    }
    
    if (req.session.childId) {
      const child = await storage.getChildById(req.session.childId);
      if (!child) {
        return res.status(404).json({ error: "Child not found" });
      }
      return res.json({
        id: child.id,
        name: child.name,
        grade: child.grade,
        readingStage: await readingStageOf(child.id),
        parentId: child.parentId,
        role: "CHILD"
      });
    }

    return res.status(404).json({ error: "Session invalid" });
  });

  // Child authentication
authRouter.post("/api/auth/child/login", async (req, res) => {
    try {
      const { username, pin } = req.body;
      
      const child = await storage.getChildByUsername(username);
      if (!child) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      const valid = await bcrypt.compare(pin, child.pinHash);
      if (!valid) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      // Clear any prior parent session on a shared family tablet before storing child session
      delete req.session.userId;
      delete req.session.impersonation;
      req.session.childId = child.id;
      req.session.role = "CHILD";
      const readingStage = await readingStageOf(child.id);

      // Explicitly save session before responding
      req.session.save((err: any) => {
        if (err) {
          console.error('[AUTH] Session save error:', err);
          return res.status(500).json({ error: "Session error" });
        }
        res.json({
          child: {
            id: child.id,
            name: child.name,
            grade: child.grade,
            readingStage,
            parentId: child.parentId
          }
        });
      });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  // Parent impersonation - allows parent to view child portal without logging out
authRouter.post("/api/parent/impersonate/:childId", requireAuth, async (req: any, res) => {
    try {
      // Ensure requester is a parent (has userId)
      if (!req.session.userId) {
        return res.status(403).json({ error: "Only parents can impersonate children" });
      }

      const childId = req.params.childId;
      
      // Verify the child belongs to this parent
      const child = await storage.getChildById(childId);
      if (!child) {
        return res.status(404).json({ error: "Child not found" });
      }
      
      if (child.parentId !== req.session.userId) {
        return res.status(403).json({ error: "You can only view your own children's accounts" });
      }

      // Set impersonation state (keep parent's userId and role intact)
      req.session.impersonation = {
        parentUserId: req.session.userId,
        childId: childId,
        startedAt: new Date().toISOString()
      };
      // Note: Keep userId and role="PARENT" so parent APIs still work

      res.json({
        child: {
          id: child.id,
          name: child.name,
          grade: child.grade,
          readingStage: await readingStageOf(child.id),
          parentId: child.parentId
        },
        impersonating: true
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Stop impersonation - return to parent view
authRouter.post("/api/parent/impersonation/stop", requireAuth, async (req: any, res) => {
    try {
      if (!req.session.impersonation) {
        return res.status(400).json({ error: "Not currently impersonating" });
      }

      const parentUserId = req.session.impersonation.parentUserId;
      
      // Clear impersonation state (userId and role are already set to parent)
      delete req.session.impersonation;

      const user = await storage.getUserById(parentUserId);
      if (!user) {
        return res.status(404).json({ error: "Parent user not found" });
      }

      res.json({ 
        user: { id: user.id, email: user.email, role: user.role },
        success: true
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });
