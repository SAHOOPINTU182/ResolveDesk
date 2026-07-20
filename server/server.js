import http from "http";
import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import { Server } from "socket.io";
import OpenAI from "openai";
import registerExtendedRoutes from "./extendedRoutes.js";

dotenv.config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "http://localhost:5173", methods: ["GET", "POST"] } });
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/resolvedesk";
const apiKey = process.env.OPENAI_API_KEY?.trim();
const openai = apiKey && apiKey.startsWith("sk-") ? new OpenAI({ apiKey }) : null;

app.use(cors());
app.use(express.json());

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true },
  password: { type: String, required: true, minlength: 8 },
  role: { type: String, enum: ["Customer", "Support Agent", "Supervisor", "Admin"], default: "Customer" },
}, { timestamps: true });

const chatMessageSchema = new mongoose.Schema({
  sessionId: { type: String, required: true },
  sender: { type: String, enum: ["user", "assistant"], required: true },
  content: { type: String, required: true },
  escalated: { type: Boolean, default: false },
}, { timestamps: true });

const User = mongoose.model("User", userSchema);
const ticketSchema = new mongoose.Schema({
  customerId: { type: String, required: true },
  customerName: { type: String, required: true },
  subject: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  category: { type: String, enum: ["Delivery issue", "Returns & exchanges", "Billing", "Product help", "Order change", "Other"], default: "Other" },
  priority: { type: String, enum: ["Low", "Medium", "High", "Urgent"], default: "Medium" },
  status: { type: String, enum: ["Open", "In Progress", "Resolved", "Escalated"], default: "Open" },
  source: { type: String, enum: ["form", "chat"], default: "form" },
  assignedAgent: { type: String, default: "Unassigned" },
  slaDueAt: { type: Date },
  internalNotes: [{ author: String, content: String, createdAt: { type: Date, default: Date.now } }],
  activity: [{ type: String, message: String, actor: String, createdAt: { type: Date, default: Date.now } }],
  replies: [{ content: String, sentBy: String, sentAt: { type: Date, default: Date.now } }],
  ai: {
    category: { type: String, default: "Other" },
    priority: { type: String, default: "Medium" },
    sentiment: { type: String, default: "Neutral" },
    confidence: { type: Number, default: 0 },
    summary: { type: String, default: "" },
    escalated: { type: Boolean, default: false },
    mode: { type: String, default: "rules" },
    draftReply: { type: String, default: "" },
  },
}, { timestamps: true });

const Ticket = mongoose.model("Ticket", ticketSchema);
const ChatMessage = mongoose.model("ChatMessage", chatMessageSchema);

app.get("/api/health", (_, res) => res.json({ status: "ok", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected", ai: openai ? "configured" : "demo mode" }));
const validCategories = ["Delivery issue", "Returns & exchanges", "Billing", "Product help", "Order change", "Other"];
const validPriorities = ["Low", "Medium", "High", "Urgent"];

function slaDueDate(priority, createdAt = new Date()) {
  const hours = { Low: 72, Medium: 24, High: 8, Urgent: 2 }[priority] || 24;
  return new Date(new Date(createdAt).getTime() + hours * 60 * 60 * 1000);
}

function addActivity(ticket, type, message, actor = "System") {
  ticket.activity.push({ type, message, actor });
}

function emitDashboardUpdate() {
  io.emit("dashboard:updated");
}

function fallbackTriage(subject, description) {
  const text = `${subject} ${description}`.toLowerCase();
  let category = "Other";
  if (/deliver|delivery|package|shipment|tracking|order.*arriv/.test(text)) category = "Delivery issue";
  else if (/return|exchange|wrong size|replace/.test(text)) category = "Returns & exchanges";
  else if (/charg|bill|payment|refund|card|invoice/.test(text)) category = "Billing";
  else if (/address|cancel|change.*order|modify.*order/.test(text)) category = "Order change";
  else if (/product|care|size guide|material|colour|color/.test(text)) category = "Product help";

  const urgent = /fraud|charged twice|duplicate charge|legal|unsafe|urgent|immediately/.test(text);
  const high = urgent || /not delivered.*week|missing|angry|very disappointed|refund/.test(text);
  const priority = urgent ? "Urgent" : high ? "High" : category === "Product help" ? "Low" : "Medium";
  const sentiment = /angry|upset|frustrat|disappointed|not delivered|missing|charged twice/.test(text) ? "Frustrated" : /thanks|thank you|great|love/.test(text) ? "Positive" : "Neutral";
  const confidence = category === "Other" ? 58 : 82;
  return { category, priority, sentiment, confidence, summary: `${category}: ${description.slice(0, 140)}`, escalated: priority === "Urgent" || confidence < 65, mode: "rules" };
}

async function triageTicket(subject, description) {
  const fallback = fallbackTriage(subject, description);
  if (!openai) return fallback;

  try {
    const response = await openai.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-5",
      store: false,
      input: `You triage customer-support tickets for an online retailer. Return ONLY valid JSON with: category, priority, sentiment, confidence, summary. Categories: ${validCategories.join(", ")}. Priorities: ${validPriorities.join(", ")}. Sentiment: Positive, Neutral, or Frustrated. confidence is an integer 0-100. summary is one sentence with no invented details.\n\nSubject: ${subject}\nDescription: ${description}`,
    });
    const parsed = JSON.parse(response.output_text.replace(/```json|```/g, "").trim());
    const category = validCategories.includes(parsed.category) ? parsed.category : fallback.category;
    const priority = validPriorities.includes(parsed.priority) ? parsed.priority : fallback.priority;
    const confidence = Math.min(100, Math.max(0, Number(parsed.confidence) || fallback.confidence));
    return { category, priority, sentiment: ["Positive", "Neutral", "Frustrated"].includes(parsed.sentiment) ? parsed.sentiment : fallback.sentiment, confidence, summary: String(parsed.summary || fallback.summary).slice(0, 220), escalated: priority === "Urgent" || confidence < 65, mode: "openai" };
  } catch (error) {
    console.error("AI triage failed; using rule-based triage:", error.message);
    return fallback;
  }
}
app.get("/api/tickets", async (req, res) => {
  try {
    const { userId, role } = req.query;
    const query = role === "Customer" ? { customerId: userId } : {};
    const tickets = await Ticket.find(query).sort({ createdAt: -1 });
    res.json(tickets);
  } catch {
    res.status(500).json({ message: "Could not load tickets." });
  }
});

app.get("/api/dashboard/overview", async (req, res) => {
  try {
    const { userId, role, name } = req.query;
    const scope = role === "Customer" ? { customerId: userId } : role === "Support Agent" ? { assignedAgent: name } : {};
    const tickets = await Ticket.find(scope).sort({ updatedAt: -1 }).lean();
    const active = tickets.filter((ticket) => ticket.status !== "Resolved");
    const resolved = tickets.filter((ticket) => ticket.status === "Resolved");
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const resolvedToday = resolved.filter((ticket) => new Date(ticket.updatedAt) >= today);
    const overdue = active.filter((ticket) => ticket.slaDueAt && new Date(ticket.slaDueAt) < new Date());
    const slaAttainment = active.length ? Math.round(((active.length - overdue.length) / active.length) * 100) : 100;
    const aiResolved = resolved.filter((ticket) => ticket.ai?.draftReply || ticket.resolution?.source === "AI approved").length;
    const escalated = tickets.filter((ticket) => ticket.status === "Escalated").length;
    const csat = mongoose.models.CsatSurvey ? await mongoose.models.CsatSurvey.aggregate([{ $group: { _id: null, average: { $avg: "$rating" }, responses: { $sum: 1 } } }]) : [];
    const users = role === "Admin" ? await User.countDocuments({ active: { $ne: false } }) : 0;
    res.json({
      metrics: { total: tickets.length, active: active.length, resolved: resolved.length, resolvedToday: resolvedToday.length, assigned: tickets.length, awaitingReply: active.filter((ticket) => !ticket.replies?.length).length, overdue: overdue.length, slaAttainment, aiResolutionRate: resolved.length ? Math.round((aiResolved / resolved.length) * 100) : 0, escalated, csat: Math.round((csat[0]?.average || 0) * 10) / 10, csatResponses: csat[0]?.responses || 0, activeUsers: users },
      recentTickets: tickets.slice(0, 4),
    });
  } catch {
    res.status(500).json({ message: "Could not load dashboard data." });
  }
});

app.post("/api/tickets", async (req, res) => {
  try {
    const { customerId, customerName, subject, description, source = "form" } = req.body;
    if (!customerId || !customerName || !subject || !description) return res.status(400).json({ message: "Please complete the required ticket fields." });
    const ai = await triageTicket(subject, description);
    const priority = validPriorities.includes(req.body.priority) ? req.body.priority : ai.priority;
    const status = ai.escalated ? "Escalated" : "Open";
    const ticket = await Ticket.create({ customerId, customerName, subject, description, category: ai.category, priority, status, source, ai, slaDueAt: slaDueDate(priority), activity: [{ type: "created", message: `Ticket created with ${priority.toLowerCase()} priority.`, actor: customerName }, ...(ai.escalated ? [{ type: "escalated", message: "AI triage escalated this ticket for human review.", actor: "ResolveDesk AI" }] : [])] });
    emitDashboardUpdate();
    res.status(201).json({ message: ai.escalated ? "Ticket created and escalated for human review." : "Ticket created and triaged by AI.", ticket });
  } catch {
    res.status(500).json({ message: "Could not create the ticket." });
  }
});

function fallbackDraft(ticket) {
  const name = ticket.customerName.split(" ")[0] || "there";
  if (ticket.category === "Delivery issue") return `Hi ${name}, I’m sorry your order has not arrived. Please share your order number so I can check the delivery status and help with the next step.`;
  if (ticket.category === "Returns & exchanges") return `Hi ${name}, I can help with your return or exchange. Please send your order number and the item details, and I’ll guide you through the next step.`;
  if (ticket.category === "Billing") return `Hi ${name}, I’m sorry for the billing issue. Please share your order number so we can review the payment details and resolve this for you.`;
  return `Hi ${name}, thanks for contacting ResolveDesk. I’m reviewing your request and will help you with the next best step. Could you share your order number if you have one?`;
}

async function createDraftReply(ticket) {
  if (!openai) return fallbackDraft(ticket);
  try {
    const response = await openai.responses.create({ model: process.env.OPENAI_MODEL || "gpt-5", store: false, input: `Write a warm, concise customer-support reply (maximum 90 words). Do not invent refunds, delivery dates, or policy details. Ask for an order number where useful.\nTicket category: ${ticket.category}\nPriority: ${ticket.priority}\nCustomer issue: ${ticket.description}` });
    return response.output_text?.trim() || fallbackDraft(ticket);
  } catch (error) { console.error("AI draft failed; using fallback:", error.message); return fallbackDraft(ticket); }
}

app.post("/api/tickets/:id/draft", async (req, res) => {
  try {
    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ message: "Ticket not found." });
    ticket.ai.draftReply = await createDraftReply(ticket);
    addActivity(ticket, "draft_generated", "AI reply draft generated for agent review.", "ResolveDesk AI");
    await ticket.save();
    emitDashboardUpdate();
    res.json({ message: "AI reply draft generated.", ticket });
  } catch { res.status(500).json({ message: "Could not generate a draft reply." }); }
});
app.patch("/api/tickets/:id", async (req, res) => {
  try {
    const { status, assignedAgent, reply, resolvedBy } = req.body;
    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ message: "Ticket not found." });
    const actor = resolvedBy || assignedAgent || "Support Agent";
    if (["Open", "In Progress", "Resolved", "Escalated"].includes(status) && status !== ticket.status) {
      addActivity(ticket, "status_changed", `Status changed from ${ticket.status} to ${status}.`, actor);
      ticket.status = status;
    }
    if (assignedAgent && assignedAgent !== ticket.assignedAgent) {
      addActivity(ticket, "assigned", `Assigned to ${assignedAgent}.`, actor);
      ticket.assignedAgent = assignedAgent;
    }
    if (reply) {
      ticket.replies.push({ content: reply, sentBy: actor });
      ticket.resolution = { content: reply, sentBy: actor, source: "AI approved", sentAt: new Date() };
      addActivity(ticket, "reply_sent", "An approved reply was sent to the customer.", actor);
    }
    await ticket.save();
    emitDashboardUpdate();
    res.json({ message: "Ticket updated.", ticket });
  } catch {
    res.status(500).json({ message: "Could not update the ticket." });
  }
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password, role = "Customer" } = req.body;
    if (!name || !email || !password) return res.status(400).json({ message: "Name, email, and password are required." });
    if (!["Customer", "Support Agent", "Supervisor", "Admin"].includes(role)) return res.status(400).json({ message: "Please select a valid role." });
    if (password.length < 8) return res.status(400).json({ message: "Password must contain at least 8 characters." });
    if (await User.findOne({ email: email.toLowerCase() })) return res.status(409).json({ message: "An account already exists with this email." });
    const user = await User.create({ name, email, password: await bcrypt.hash(password, 12), role });
    res.status(201).json({ message: "Account created successfully.", user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch { res.status(500).json({ message: "Could not create the account." }); }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email?.toLowerCase() });
    if (!user || !(await bcrypt.compare(password || "", user.password))) return res.status(401).json({ message: "Invalid email or password." });
    res.json({ message: `Welcome back, ${user.name}!`, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch { res.status(500).json({ message: "Could not sign in. Please try again." }); }
});

function shouldEscalate(text) {
  return /fraud|charged twice|legal|lawsuit|unsafe|angry|urgent|human agent|speak to (a )?person/i.test(text);
}

function demoReply(text, escalate) {
  if (escalate) return "I understand this needs extra attention. I have marked this conversation for a human support specialist, who will review it shortly.";
  if (/deliver|package|order|ship/i.test(text)) return "I can help with your order or delivery question. Please share your order number and I will check the next best step for you.";
  if (/return|exchange|size/i.test(text)) return "I can help with a return or exchange. Please tell me your order number and the item you would like to return.";
  if (/refund|payment|charge|bill/i.test(text)) return "I understand this is about payment or a refund. Please share your order number so our billing team can verify the details.";
  return "Thanks for your message. I can help with deliveries, returns, billing, product questions, and account support. Could you share a little more detail?";
}

async function generateReply(text, history, escalate) {
  if (!openai) return demoReply(text, escalate);
  const recent = history.slice(-8).map((item) => `${item.sender === "user" ? "Customer" : "Assistant"}: ${item.content}`).join("\n");
  const response = await openai.responses.create({
    model: process.env.OPENAI_MODEL || "gpt-5",
    store: false,
    input: `You are ResolveDesk AI, a concise, warm customer-support assistant for an online store. Answer in 2-4 sentences. Do not invent order details, refunds, or policies. Ask for the order number when needed. If the customer needs a human, say you will escalate.\n\nConversation:\n${recent}\nCustomer: ${text}\nEscalate to human: ${escalate ? "yes" : "no"}`,
  });
  return response.output_text || demoReply(text, escalate);
}

registerExtendedRoutes(app, emitDashboardUpdate);

io.on("connection", (socket) => {
  socket.on("chat:message", async ({ text, history = [] }) => {
    const content = String(text || "").trim();
    if (!content) return;

    const sessionId = socket.id;
    const escalated = shouldEscalate(content);
    socket.emit("chat:typing", true);

    try {
      await ChatMessage.create({ sessionId, sender: "user", content });
    } catch (error) {
      console.error("Could not save customer chat message:", error.message);
    }

    let reply;
    try {
      reply = await generateReply(content, history, escalated);
    } catch (error) {
      console.error("OpenAI chat request failed; using support fallback:", error.message);
      reply = demoReply(content, escalated);
    }

    try {
      await ChatMessage.create({ sessionId, sender: "assistant", content: reply, escalated });
    } catch (error) {
      console.error("Could not save AI chat message:", error.message);
    }

    socket.emit("chat:reply", { id: `${Date.now()}-assistant`, content: reply, escalated, createdAt: new Date().toISOString() });
    socket.emit("chat:typing", false);
  });
});
mongoose.connect(MONGO_URI).then(() => { console.log("MongoDB connected"); server.listen(PORT, () => console.log(`API and live chat running at http://localhost:${PORT}`)); }).catch((error) => { console.error("MongoDB connection failed:", error.message); process.exit(1); });






