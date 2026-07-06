import { Router } from "express";
import { storage } from "../../storage";
import { requireAuth } from "../../core/auth/requireAuth";
import { requireFlag } from "../../core/safety/flags";

// Parent community: profiles, discovery, groups, posts, connections, DMs.
// Found live and ungated (ARCHITECTURE.md §0) — no consent gate, no
// identity verification, no moderation pipeline. Dead behind COMMUNITY_ENABLED
// until Wall B is real AND external counsel has signed off (BUILD-PLAN.md Slice 5).
// Handler bodies are unchanged from routes.ts — this is a location move, not a rewrite.
export const communityRouter = Router();

communityRouter.use(requireFlag("COMMUNITY_ENABLED", "Community"));

// Get current parent's community profile
communityRouter.get("/profile", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }
    const profile = await storage.getParentProfile(req.session.userId);
    res.json({ profile });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Create or update parent community profile
communityRouter.post("/profile", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const existing = await storage.getParentProfile(req.session.userId);

    if (existing) {
      const profile = await storage.updateParentProfile(req.session.userId, req.body);
      res.json({ profile });
    } else {
      const profile = await storage.createParentProfile({
        userId: req.session.userId,
        firstName: req.body.firstName,
        ...req.body,
      });
      res.json({ profile });
    }
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Discover families by location/interests
communityRouter.get("/discover", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const { state, city, limit, offset } = req.query;
    const families = await storage.discoverFamilies({
      userId: req.session.userId,
      state: state as string,
      city: city as string,
      limit: limit ? parseInt(limit as string) : undefined,
      offset: offset ? parseInt(offset as string) : undefined,
    });

    res.json({ families });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get families connected via buddy links
communityRouter.get("/buddy-families", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const families = await storage.getFamiliesWithBuddyConnections(req.session.userId);
    res.json({ families });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get community groups (with optional filters)
communityRouter.get("/groups", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const { groupType, state, city, limit, offset } = req.query;
    const groups = await storage.getCommunityGroups({
      groupType: groupType as string,
      state: state as string,
      city: city as string,
      userId: req.session.userId,
      limit: limit ? parseInt(limit as string) : undefined,
      offset: offset ? parseInt(offset as string) : undefined,
    });

    res.json({ groups });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get user's joined groups
communityRouter.get("/my-groups", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const groups = await storage.getUserGroups(req.session.userId);
    res.json({ groups });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get a specific group
communityRouter.get("/groups/:groupId", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const group = await storage.getCommunityGroup(req.params.groupId);
    if (!group) {
      return res.status(404).json({ error: "Group not found" });
    }

    const membership = await storage.getGroupMembership(group.id, req.session.userId);
    const members = await storage.getGroupMembers(group.id, "ACTIVE");

    res.json({ group, membership, memberCount: members.length });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Create a new community group
communityRouter.post("/groups", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const { name, description, groupType, city, state, topics, isPrivate, requiresApproval } = req.body;

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    const group = await storage.createCommunityGroup({
      name,
      slug: `${slug}-${Date.now().toString(36)}`,
      description,
      groupType: groupType || "VIRTUAL",
      city,
      state,
      topics,
      isPrivate: isPrivate ?? false,
      requiresApproval: requiresApproval ?? true,
      createdBy: req.session.userId,
    });

    // Add creator as ACTIVE ADMIN member directly (bypass approval requirement)
    await storage.addGroupCreatorAsMember(group.id, req.session.userId);

    res.json({ group });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Join a group
communityRouter.post("/groups/:groupId/join", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const existing = await storage.getGroupMembership(req.params.groupId, req.session.userId);
    if (existing) {
      return res.status(400).json({ error: "Already a member or pending" });
    }

    const membership = await storage.joinGroup(req.params.groupId, req.session.userId);
    res.json({ membership });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Leave a group
communityRouter.post("/groups/:groupId/leave", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    await storage.leaveGroup(req.params.groupId, req.session.userId);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get group posts
communityRouter.get("/groups/:groupId/posts", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const membership = await storage.getGroupMembership(req.params.groupId, req.session.userId);
    if (!membership || membership.status !== "ACTIVE") {
      return res.status(403).json({ error: "Must be a group member to view posts" });
    }

    const { postType, sortBy, limit, offset } = req.query;
    const posts = await storage.getGroupPosts(req.params.groupId, {
      postType: postType as string,
      sortBy: sortBy as 'new' | 'active' | 'helpful',
      limit: limit ? parseInt(limit as string) : undefined,
      offset: offset ? parseInt(offset as string) : undefined,
    });

    res.json({ posts });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Create a post in a group
communityRouter.post("/groups/:groupId/posts", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const membership = await storage.getGroupMembership(req.params.groupId, req.session.userId);
    if (!membership || membership.status !== "ACTIVE") {
      return res.status(403).json({ error: "Must be a group member to post" });
    }

    const { postType, title, content, resourceUrl } = req.body;
    const post = await storage.createGroupPost({
      groupId: req.params.groupId,
      authorId: req.session.userId,
      postType,
      title,
      content,
      resourceUrl,
    });

    res.json({ post });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get a specific post with replies
communityRouter.get("/posts/:postId", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const post = await storage.getGroupPost(req.params.postId);
    if (!post) {
      return res.status(404).json({ error: "Post not found" });
    }

    const membership = await storage.getGroupMembership(post.groupId, req.session.userId);
    if (!membership || membership.status !== "ACTIVE") {
      return res.status(403).json({ error: "Must be a group member to view posts" });
    }

    const replies = await storage.getPostReplies(req.params.postId);
    const hasVoted = await storage.hasVoted(req.session.userId, req.params.postId);

    res.json({ post, replies, hasVoted });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Add a reply to a post
communityRouter.post("/posts/:postId/replies", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const post = await storage.getGroupPost(req.params.postId);
    if (!post) {
      return res.status(404).json({ error: "Post not found" });
    }

    const membership = await storage.getGroupMembership(post.groupId, req.session.userId);
    if (!membership || membership.status !== "ACTIVE") {
      return res.status(403).json({ error: "Must be a group member to reply" });
    }

    const { content } = req.body;
    const reply = await storage.createPostReply({
      postId: req.params.postId,
      authorId: req.session.userId,
      content,
    });

    res.json({ reply });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Toggle helpful vote on a post
communityRouter.post("/posts/:postId/helpful", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const result = await storage.toggleHelpfulVote(req.session.userId, req.params.postId);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get parent connections
communityRouter.get("/connections", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const { status } = req.query;
    const connections = await storage.getParentConnections(req.session.userId, status as string);
    res.json({ connections });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get pending connection requests
communityRouter.get("/connections/pending", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const requests = await storage.getPendingConnectionRequests(req.session.userId);
    res.json({ requests });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Send a connection request
communityRouter.post("/connections", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const { receiverId, connectionSource, sourceId, message } = req.body;

    const existing = await storage.getConnectionBetween(req.session.userId, receiverId);
    if (existing) {
      return res.status(400).json({ error: "Connection already exists" });
    }

    const receiverProfile = await storage.getParentProfile(receiverId);
    if (!receiverProfile?.allowConnectionRequests) {
      return res.status(403).json({ error: "This parent is not accepting connection requests" });
    }

    const connection = await storage.sendConnectionRequest({
      requesterId: req.session.userId,
      receiverId,
      connectionSource,
      sourceId,
      message,
    });

    res.json({ connection });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Respond to a connection request
communityRouter.post("/connections/:connectionId/respond", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const connection = await storage.getParentConnection(req.params.connectionId);
    if (!connection || connection.receiverId !== req.session.userId) {
      return res.status(404).json({ error: "Connection request not found" });
    }

    const { accept } = req.body;
    const updated = await storage.respondToConnectionRequest(req.params.connectionId, accept);
    res.json({ connection: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get messages for a connection
communityRouter.get("/connections/:connectionId/messages", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const connection = await storage.getParentConnection(req.params.connectionId);
    if (!connection) {
      return res.status(404).json({ error: "Connection not found" });
    }

    if (connection.requesterId !== req.session.userId && connection.receiverId !== req.session.userId) {
      return res.status(403).json({ error: "Not authorized to view these messages" });
    }

    if (connection.status !== "ACTIVE") {
      return res.status(403).json({ error: "Connection not active" });
    }

    const messages = await storage.getMessages(req.params.connectionId);
    res.json({ messages });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Send a message in a connection
communityRouter.post("/connections/:connectionId/messages", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const connection = await storage.getParentConnection(req.params.connectionId);
    if (!connection) {
      return res.status(404).json({ error: "Connection not found" });
    }

    if (connection.requesterId !== req.session.userId && connection.receiverId !== req.session.userId) {
      return res.status(403).json({ error: "Not authorized" });
    }

    if (connection.status !== "ACTIVE") {
      return res.status(403).json({ error: "Connection not active" });
    }

    const { content } = req.body;
    const message = await storage.sendMessage({
      connectionId: req.params.connectionId,
      senderId: req.session.userId,
      content,
    });

    res.json({ message });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Ensure state group exists (auto-create)
communityRouter.post("/ensure-state-group", requireAuth, async (req: any, res) => {
  try {
    if (!req.session.userId) {
      return res.status(403).json({ error: "Parent access only" });
    }

    const { state } = req.body;
    if (!state) {
      return res.status(400).json({ error: "State is required" });
    }

    const group = await storage.ensureStateGroup(state);
    res.json({ group });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
