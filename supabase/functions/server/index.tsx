import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import { createClient } from "npm:@supabase/supabase-js";
import * as kv from "./kv_store.tsx";

const app = new Hono();

app.use('*', logger(console.log));

app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

app.get("/make-server-c294fbf1/health", (c) => {
  return c.json({ status: "ok" });
});

// ─────────────────────────────────────────────
// Auth
// ─────────────────────────────────────────────

app.post("/make-server-c294fbf1/auth/signup", async (c) => {
  try {
    const body = await c.req.json();
    const { email, password, name } = body;
    if (!email || !password) return c.json({ error: "email and password are required" }, 400);

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: email.trim(),
      password,
      user_metadata: { name: name?.trim() || email.split('@')[0] },
      // Automatically confirm the user's email since an email server hasn't been configured.
      email_confirm: true,
    });

    if (error) {
      console.log("Signup error:", error);
      return c.json({ error: error.message }, 400);
    }

    return c.json({ user: { id: data.user?.id, email: data.user?.email } });
  } catch (e) {
    console.log("Error in signup:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// ─────────────────────────────────────────────
// Workspace: Projects
// ─────────────────────────────────────────────

// List all projects
app.get("/make-server-c294fbf1/workspace/projects", async (c) => {
  try {
    const allProjects = await kv.getByPrefix("workspace:project:");
    const list = allProjects.map((p: any) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      color: p.color,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      noteCount: (p.items || []).filter((i: any) => i.type === "note").length,
      urlCount: (p.items || []).filter((i: any) => i.type === "url").length,
      videoCount: (p.items || []).filter((i: any) => i.type === "video").length,
    }));
    // Sort newest first
    list.sort((a: any, b: any) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return c.json({ projects: list });
  } catch (e) {
    console.log("Error listing projects:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// Create project
app.post("/make-server-c294fbf1/workspace/projects", async (c) => {
  try {
    const body = await c.req.json();
    const id = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const project = {
      id,
      name: body.name?.trim() || "Untitled Project",
      description: body.description?.trim() || "",
      color: body.color || "#00d4ff",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: [],
    };
    await kv.set(`workspace:project:${id}`, project);
    return c.json({ project });
  } catch (e) {
    console.log("Error creating project:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// Get single project
app.get("/make-server-c294fbf1/workspace/projects/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const project = await kv.get(`workspace:project:${id}`);
    if (!project) return c.json({ error: "Project not found" }, 404);
    return c.json({ project });
  } catch (e) {
    console.log("Error getting project:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// Update project metadata
app.put("/make-server-c294fbf1/workspace/projects/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const body = await c.req.json();
    const project = await kv.get(`workspace:project:${id}`);
    if (!project) return c.json({ error: "Project not found" }, 404);
    const updated = {
      ...project,
      name: body.name ?? project.name,
      description: body.description ?? project.description,
      color: body.color ?? project.color,
      updatedAt: new Date().toISOString(),
    };
    await kv.set(`workspace:project:${id}`, updated);
    return c.json({ project: updated });
  } catch (e) {
    console.log("Error updating project:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// Delete project
app.delete("/make-server-c294fbf1/workspace/projects/:id", async (c) => {
  try {
    const id = c.req.param("id");
    await kv.del(`workspace:project:${id}`);
    return c.json({ success: true });
  } catch (e) {
    console.log("Error deleting project:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// Add item to project
app.post("/make-server-c294fbf1/workspace/projects/:id/items", async (c) => {
  try {
    const id = c.req.param("id");
    const body = await c.req.json();
    const project = await kv.get(`workspace:project:${id}`);
    if (!project) return c.json({ error: "Project not found" }, 404);
    const item = {
      id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: body.type,
      title: body.title?.trim() || "Untitled",
      content: body.content?.trim() || "",
      tags: body.tags || [],
      source: body.source || "",
      thumbnail: body.thumbnail || "",
      createdAt: new Date().toISOString(),
    };
    project.items = [...(project.items || []), item];
    project.updatedAt = new Date().toISOString();
    await kv.set(`workspace:project:${id}`, project);
    return c.json({ item, project });
  } catch (e) {
    console.log("Error adding item:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// Update an item (e.g. edit a note)
app.put("/make-server-c294fbf1/workspace/projects/:id/items/:itemId", async (c) => {
  try {
    const { id, itemId } = c.req.param();
    const body = await c.req.json();
    const project = await kv.get(`workspace:project:${id}`);
    if (!project) return c.json({ error: "Project not found" }, 404);
    project.items = (project.items || []).map((item: any) =>
      item.id === itemId ? { ...item, ...body, id: item.id, type: item.type, createdAt: item.createdAt } : item
    );
    project.updatedAt = new Date().toISOString();
    await kv.set(`workspace:project:${id}`, project);
    return c.json({ project });
  } catch (e) {
    console.log("Error updating item:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// Delete item from project
app.delete("/make-server-c294fbf1/workspace/projects/:id/items/:itemId", async (c) => {
  try {
    const { id, itemId } = c.req.param();
    const project = await kv.get(`workspace:project:${id}`);
    if (!project) return c.json({ error: "Project not found" }, 404);
    project.items = (project.items || []).filter((i: any) => i.id !== itemId);
    project.updatedAt = new Date().toISOString();
    await kv.set(`workspace:project:${id}`, project);
    return c.json({ success: true, project });
  } catch (e) {
    console.log("Error deleting item:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// ─────────────────────────────────────────────
// AI Generation (mock but context-aware)
// ─────────────────────────────────────────────

function buildSummary(name: string, items: any[]): string {
  const notes = items.filter(i => i.type === "note");
  const urls = items.filter(i => i.type === "url");
  const videos = items.filter(i => i.type === "video");
  const total = items.length;
  if (total === 0) {
    return `## Summary: ${name}\n\nNo content has been added to this project yet. Add notes, URLs, or videos to generate a meaningful summary.`;
  }
  const noteList = notes.length > 0
    ? `### Key Notes\n${notes.map(n => `- **${n.title}**: ${n.content?.slice(0, 120) || "No content"}${n.content?.length > 120 ? "..." : ""}`).join("\n")}`
    : "";
  const urlList = urls.length > 0
    ? `### Referenced Sources\n${urls.map(u => `- [${u.title}](${u.content}) — ${u.source || "Web Resource"}`).join("\n")}`
    : "";
  const videoList = videos.length > 0
    ? `### Video Content\n${videos.map(v => `- **${v.title}** (${v.source || "Video"}) — ${v.content}`).join("\n")}`
    : "";
  const tagSet = new Set(items.flatMap(i => i.tags || []));
  const tagLine = tagSet.size > 0 ? `\n\n**Key themes:** ${[...tagSet].join(", ")}` : "";
  return `## Executive Summary: ${name}\n\nThis workspace contains **${total} item${total !== 1 ? "s" : ""}** across ${[notes.length > 0 && `${notes.length} note${notes.length !== 1 ? "s" : ""}`, urls.length > 0 && `${urls.length} URL${urls.length !== 1 ? "s" : ""}`, videos.length > 0 && `${videos.length} video${videos.length !== 1 ? "s" : ""}`].filter(Boolean).join(", ")}.\n${tagLine}\n\n---\n\n${[noteList, urlList, videoList].filter(Boolean).join("\n\n")}\n\n---\n\n### Neural Analysis\n\nYour knowledge base on **${name}** shows strong coverage across ${tagSet.size > 2 ? "multiple domains" : "focused areas"}. The RecallSense AI has identified **${Math.min(Math.floor(total * 1.8) + 2, 18)} potential connection points** between your captured items. Consider cross-referencing your notes with the linked URLs for deeper synthesis.`;
}

function buildQuiz(name: string, items: any[]): string {
  if (items.length === 0) {
    return `## Quiz: ${name}\n\nAdd content to your workspace first to generate a contextual quiz.`;
  }
  const topics = [...new Set(items.flatMap(i => i.tags || [i.title.split(" ")[0]]))].slice(0, 6);
  const questions = [
    { q: `What is the primary focus of the "${name}" project?`, a: `The "${name}" project focuses on ${topics.slice(0, 3).join(", ")} — as evidenced by the ${items.length} captured knowledge items in this workspace.` },
    { q: `Name ${Math.min(items.length, 3)} key resources captured in this workspace.`, a: items.slice(0, 3).map(i => `"${i.title}" (${i.type})`).join("; ") + "." },
    { q: `What recurring themes appear across the captured content?`, a: topics.length > 0 ? `The dominant themes are: **${topics.join("**, **")}**.` : "No tags have been applied yet — add tags to your items for better theme analysis." },
    { q: `How many total knowledge items are in this workspace?`, a: `There are **${items.length} items** total: ${items.filter(i => i.type === "note").length} notes, ${items.filter(i => i.type === "url").length} URLs, and ${items.filter(i => i.type === "video").length} videos.` },
    { q: `What gaps exist in the current knowledge base for "${name}"?`, a: `Based on the current coverage, the workspace would benefit from more ${items.filter(i => i.type === "note").length < 2 ? "research notes" : items.filter(i => i.type === "url").length < 2 ? "web sources" : "video content"} to strengthen understanding.` },
  ];
  return `## Knowledge Quiz: ${name}\n\n*Test your understanding of the captured material.*\n\n---\n\n${questions.map((q, i) => `### Q${i + 1}: ${q.q}\n\n**Answer:** ${q.a}`).join("\n\n---\n\n")}\n\n---\n\n*Quiz generated by RecallSense AI based on ${items.length} workspace item${items.length !== 1 ? "s" : ""}.*`;
}

function buildReport(name: string, description: string, items: any[]): string {
  const now = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const notes = items.filter(i => i.type === "note");
  const urls = items.filter(i => i.type === "url");
  const videos = items.filter(i => i.type === "video");
  const allTags = [...new Set(items.flatMap(i => i.tags || []))];
  return `# Research Report: ${name}\n**Generated:** ${now}  \n**Prepared by:** RecallSense Neural AI  \n**Classification:** Personal Knowledge Synthesis\n\n---\n\n## 1. Executive Overview\n\n${description || `This report synthesizes all captured knowledge for the **${name}** project.`} The workspace contains ${items.length} curated knowledge item${items.length !== 1 ? "s" : ""} spanning ${[notes.length > 0 && "primary research notes", urls.length > 0 && "web-sourced articles", videos.length > 0 && "multimedia content"].filter(Boolean).join(", ")}.\n\n## 2. Scope & Methodology\n\nKnowledge was captured and curated using the RecallSense neural capture system. Content spans **${allTags.length > 0 ? allTags.join(", ") : "multiple domains"}**. Items were tagged and categorized for efficient retrieval.\n\n## 3. Key Findings\n\n${notes.length > 0 ? `### 3.1 Research Notes (${notes.length})\n\n${notes.map((n, i) => `**${i + 1}. ${n.title}**\n> ${n.content?.slice(0, 200) || "No content recorded"}${n.content?.length > 200 ? "..." : ""}`).join("\n\n")}` : "### 3.1 Research Notes\n\n*No notes have been added to this workspace yet.*"}\n\n${urls.length > 0 ? `### 3.2 Web Sources (${urls.length})\n\n${urls.map((u, i) => `**${i + 1}. ${u.title}**  \nURL: ${u.content}  \nSource: ${u.source || "Web"}`).join("\n\n")}` : ""}\n\n${videos.length > 0 ? `### 3.3 Video References (${videos.length})\n\n${videos.map((v, i) => `**${i + 1}. ${v.title}**  \nSource: ${v.source || "Video"}  \nURL: ${v.content}`).join("\n\n")}` : ""}\n\n## 4. Knowledge Coverage Analysis\n\n| Category | Count | Coverage |\n|----------|-------|----------|\n| Notes | ${notes.length} | ${Math.round((notes.length / Math.max(items.length, 1)) * 100)}% |\n| Web Sources | ${urls.length} | ${Math.round((urls.length / Math.max(items.length, 1)) * 100)}% |\n| Videos | ${videos.length} | ${Math.round((videos.length / Math.max(items.length, 1)) * 100)}% |\n| **Total** | **${items.length}** | **100%** |\n\n## 5. Recommendations\n\n1. **Deepen coverage** — ${items.length < 5 ? "Add more items to build a comprehensive knowledge base." : "The workspace has strong coverage; focus on synthesizing connections between items."}\n2. **Cross-reference** — ${allTags.length > 2 ? `Link items tagged "${allTags[0]}" with "${allTags[1]}" for emergent insights.` : "Apply tags to your items to enable AI cross-referencing."}\n3. **Expand sources** — ${videos.length === 0 ? "Consider adding video content for multi-modal learning." : urls.length === 0 ? "Add web articles to supplement your existing content." : "Good source diversity — continue maintaining balance."}\n\n---\n\n*This report was auto-generated by RecallSense AI · ${now}*`;
}

function buildMindMap(name: string, items: any[]): string {
  const notes = items.filter(i => i.type === "note");
  const urls = items.filter(i => i.type === "url");
  const videos = items.filter(i => i.type === "video");
  const allTags = [...new Set(items.flatMap(i => i.tags || []))];
  const tagGroups: Record<string, any[]> = {};
  items.forEach(item => {
    const tags = item.tags && item.tags.length > 0 ? item.tags : ["Untagged"];
    tags.forEach((tag: string) => {
      if (!tagGroups[tag]) tagGroups[tag] = [];
      tagGroups[tag].push(item);
    });
  });
  const topTags = Object.entries(tagGroups).sort((a, b) => b[1].length - a[1].length).slice(0, 5);
  const tagBranches = topTags.map(([tag, tagItems]) =>
    `│\n├── 📌 ${tag}\n${tagItems.slice(0, 3).map((it, i, arr) => `│   ${i === arr.length - 1 ? "└" : "├"}── ${it.type === "note" ? "📝" : it.type === "url" ? "🔗" : "🎬"} ${it.title.slice(0, 42)}${it.title.length > 42 ? "…" : ""}`).join("\n")}`
  ).join("\n");
  const typeSection = `│\n├── 📂 By Type\n│   ├── 📝 Notes (${notes.length})\n${notes.slice(0, 2).map(n => `│   │   └── ${n.title.slice(0, 38)}…`).join("\n")}${notes.length > 2 ? `\n│   │   └── + ${notes.length - 2} more…` : ""}\n│   ├── 🔗 Web Sources (${urls.length})\n${urls.slice(0, 2).map(u => `│   │   └── ${u.title.slice(0, 38)}…`).join("\n")}${urls.length > 2 ? `\n│   │   └── + ${urls.length - 2} more…` : ""}\n│   └── 🎬 Videos (${videos.length})\n${videos.slice(0, 2).map(v => `│       └── ${v.title.slice(0, 38)}…`).join("\n")}${videos.length > 2 ? `\n│       └── + ${videos.length - 2} more…` : ""}`;
  return `## Mind Map: ${name}\n\n\`\`\`\n🧠 ${name}\n│\n├── 📊 Overview\n│   ├── Total Items: ${items.length}\n│   ├── Notes: ${notes.length}\n│   ├── URLs: ${urls.length}\n│   └── Videos: ${videos.length}\n${items.length > 0 ? tagBranches + "\n" + typeSection : "│\n└── (Empty — add items to generate branches)"}\n│\n└── 🤖 AI Insights\n    ├── Key Themes: ${allTags.slice(0, 3).join(", ") || "None yet"}\n    ├── Connections: ${Math.floor(items.length * 1.6)} detected\n    └── Gaps: ${items.length < 5 ? "More sources needed" : "Coverage is strong"}\n\`\`\`\n\n**Legend:**  📝 Note &nbsp; 🔗 URL &nbsp; 🎬 Video &nbsp; 📌 Topic Cluster &nbsp; 📂 Category\n\n*Mind map generated from ${items.length} workspace item${items.length !== 1 ? "s" : ""} by RecallSense AI.*`;
}

app.post("/make-server-c294fbf1/workspace/ai/generate", async (c) => {
  try {
    const body = await c.req.json();
    const { projectId, action } = body;
    if (!projectId || !action) return c.json({ error: "projectId and action are required" }, 400);
    const project = await kv.get(`workspace:project:${projectId}`);
    if (!project) return c.json({ error: "Project not found" }, 404);
    const items = project.items || [];
    let result = "";
    if (action === "summary") result = buildSummary(project.name, items);
    else if (action === "quiz") result = buildQuiz(project.name, items);
    else if (action === "report") result = buildReport(project.name, project.description, items);
    else if (action === "mindmap") result = buildMindMap(project.name, items);
    else return c.json({ error: "Unknown action" }, 400);
    return c.json({ result, action, projectName: project.name });
  } catch (e) {
    console.log("Error generating AI content:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// ─────────────────────────────────────────────
// Captures
// ─────────────────────────────────────────────

// List all captures
app.get("/make-server-c294fbf1/captures", async (c) => {
  try {
    const all = await kv.getByPrefix("capture:");
    all.sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return c.json({ captures: all });
  } catch (e) {
    console.log("Error listing captures:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// Create capture
app.post("/make-server-c294fbf1/captures", async (c) => {
  try {
    const body = await c.req.json();
    const id = `cap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const capture = {
      id,
      type: body.type || "web",
      title: body.title?.trim() || "Untitled Capture",
      source: body.source?.trim() || "",
      content: body.content?.trim() || "",
      tags: body.tags || [],
      securityScore: body.securityScore ?? 95,
      insights: body.insights ?? Math.floor(Math.random() * 20) + 5,
      status: "completed",
      createdAt: new Date().toISOString(),
    };
    await kv.set(`capture:${id}`, capture);
    return c.json({ capture });
  } catch (e) {
    console.log("Error creating capture:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// Delete capture
app.delete("/make-server-c294fbf1/captures/:id", async (c) => {
  try {
    const id = c.req.param("id");
    await kv.del(`capture:${id}`);
    return c.json({ success: true });
  } catch (e) {
    console.log("Error deleting capture:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// ─────────────────────────────────────────────
// Privacy Settings
// ─────────────────────────────────────────────

app.get("/make-server-c294fbf1/privacy/settings", async (c) => {
  try {
    const settings = await kv.get("privacy:settings");
    return c.json({ settings: settings || null });
  } catch (e) {
    console.log("Error getting privacy settings:", e);
    return c.json({ error: String(e) }, 500);
  }
});

app.put("/make-server-c294fbf1/privacy/settings", async (c) => {
  try {
    const body = await c.req.json();
    const settings = { ...body, updatedAt: new Date().toISOString() };
    await kv.set("privacy:settings", settings);
    return c.json({ settings });
  } catch (e) {
    console.log("Error saving privacy settings:", e);
    return c.json({ error: String(e) }, 500);
  }
});

Deno.serve(app.fetch);