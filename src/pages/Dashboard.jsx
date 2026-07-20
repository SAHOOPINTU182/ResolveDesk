import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import LiveChat from "./LiveChat";
import TicketCenter from "./TicketCenter";
import Analytics from "./Analytics";
import KnowledgeBase from "./KnowledgeBase";

const roleContent = {
  Customer: { nav: ["My tickets", "Live chat", "Knowledge base"], eyebrow: "CUSTOMER PORTAL", title: "How can we help today?", subtitle: "Track requests, start a conversation, or find an answer in our help centre." },
  "Support Agent": { nav: ["Overview", "My inbox", "Live chat", "Knowledge base"], eyebrow: "AGENT WORKSPACE", title: "Your support queue", subtitle: "Review AI-triaged requests and help customers get answers quickly." },
  Supervisor: { nav: ["Overview", "Team inbox", "Escalations", "Analytics", "Knowledge base"], eyebrow: "SUPERVISOR OVERVIEW", title: "Support performance today", subtitle: "Monitor your team, SLA targets, and AI-assisted resolutions." },
  Admin: { nav: ["Overview", "All tickets", "Users & roles", "Analytics", "Knowledge base", "Settings"], eyebrow: "ADMIN OVERVIEW", title: "ResolveDesk command centre", subtitle: "Manage users, customer support operations, and overall service health." },
};

function relativeTime(date) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(date).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60); if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function metricsFor(role, metrics) {
  const m = metrics || {};
  if (role === "Customer") return [["My open tickets", m.active || 0, "Live from your requests"], ["Resolved tickets", m.resolved || 0, "All time"], ["Replies received", m.total ? m.total - (m.awaitingReply || 0) : 0, "Customer updates"]];
  if (role === "Support Agent") return [["Assigned tickets", m.assigned || 0, "Your queue"], ["Resolved today", m.resolvedToday || 0, "Completed today"], ["Need a reply", m.awaitingReply || 0, "Active tickets"], ["SLA attainment", `${m.slaAttainment || 0}%`, `${m.overdue || 0} overdue`]];
  if (role === "Supervisor") return [["Open tickets", m.active || 0, "Live queue"], ["SLA attainment", `${m.slaAttainment || 0}%`, `${m.overdue || 0} overdue`], ["CSAT score", m.csat ? `${m.csat} / 5` : "N/A", `${m.csatResponses || 0} responses`], ["AI resolution rate", `${m.aiResolutionRate || 0}%`, "Resolved tickets"]];
  return [["Active users", m.activeUsers || 0, "Live accounts"], ["Open tickets", m.active || 0, "Live queue"], ["SLA attainment", `${m.slaAttainment || 0}%`, `${m.overdue || 0} overdue`], ["System health", "100%", "Services online"]];
}

export default function Dashboard({ user, onLogout }) {
  const role = user?.role || "Customer";
  const config = roleContent[role] || roleContent.Customer;
  const [active, setActive] = useState(config.nav[0]);
  const [notice, setNotice] = useState("");
  const [overview, setOverview] = useState({ metrics: {}, recentTickets: [] });
  const [overviewLoading, setOverviewLoading] = useState(true);
  const displayName = user?.name || "Alex Rivera";
  const initials = displayName.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const canSeeAnalytics = role === "Supervisor" || role === "Admin";
  const metricCards = metricsFor(role, overview.metrics);
  const ticketNav = config.nav.find((item) => /ticket|inbox/i.test(item)) || config.nav[0];

  function showNotice(text) { setNotice(text); setTimeout(() => setNotice(""), 2200); }
  async function loadOverview() {
    try {
      const query = new URLSearchParams({ userId: user?.id || "", role, name: displayName });
      const response = await fetch(`/api/dashboard/overview?${query}`);
      if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("API backend is unavailable. Start the server with npm.cmd run server.");
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      setOverview(data);
    } catch (error) { showNotice(error.message || "Could not refresh dashboard data."); }
    finally { setOverviewLoading(false); }
  }

  useEffect(() => {
    loadOverview();
    const socket = io("http://localhost:5001", { transports: ["websocket", "polling"] });
    socket.on("dashboard:updated", loadOverview);
    const refresh = setInterval(loadOverview, 30000);
    return () => { socket.disconnect(); clearInterval(refresh); };
  }, [role, user?.id, displayName]);

  return <div className="desk-app">
    <aside className="desk-sidebar"><div className="desk-logo">resolve<span>desk.</span></div><p className="menu-label">{role.toUpperCase()} WORKSPACE</p>{config.nav.map((item) => <button key={item} className={`side-link ${active === item ? "active" : ""}`} onClick={() => { setActive(item); if (!/ticket|inbox|chat/i.test(item)) showNotice(`${item} selected`); }}><span>{item.includes("Inbox") || item.includes("tickets") ? "◉" : item === "Overview" ? "▦" : item === "Analytics" ? "◔" : item === "Settings" ? "⚙" : item === "Live chat" ? "◌" : "▤"}</span>{item}</button>)}<div className="sidebar-bottom"><div className="desk-profile"><div className="mini-avatar">{initials}</div><div><strong>{displayName}</strong><small>{role}</small></div><button className="logout-button" onClick={onLogout}>↪</button></div></div></aside>
    <main className="desk-main"><header className="desk-topbar"><div className="desk-search">⌕&nbsp; Search tickets, customers, orders...</div><div className="online-status"><i></i> AI systems online</div></header><section className="desk-content">{active === "Live chat" ? <LiveChat user={user} onBack={() => setActive(config.nav[0])} /> : active === "Team inbox" || active === "My inbox" || active === "All tickets" || active === "My tickets" ? <TicketCenter user={user} onBack={() => setActive(config.nav[0])} heading={active === "Team inbox" ? "Team inbox" : undefined} subtitle={active === "Team inbox" ? "Review every customer request and assign the next owner." : undefined} /> : active === "Escalations" ? <TicketCenter user={user} onBack={() => setActive(config.nav[0])} filterStatus="Escalated" heading="Escalation queue" subtitle="Urgent tickets that require supervisor review and a clear next step." /> : active === "Analytics" ? <Analytics onBack={() => setActive(config.nav[0])} /> : active === "Knowledge base" ? <KnowledgeBase onBack={() => setActive(config.nav[0])} /> : <>
      <p className="dashboard-kicker">{config.eyebrow}</p><h1>{config.title}</h1><p className="dashboard-subtitle">{config.subtitle}</p>
      <div className={`metric-grid metric-count-${metricCards.length}`}>{metricCards.map(([title, value, trend]) => <Metric key={title} title={title} value={overviewLoading ? "…" : value} trend={trend} />)}</div>
      {canSeeAnalytics && <section className="desk-card resolution-card"><div className="card-heading"><div><h2>Resolution mix</h2><p>Live ticket data · human approvals stay in control</p></div><button onClick={() => setActive("Analytics")}>View analytics →</button></div><Progress label="AI assisted" value={`${overview.metrics.aiResolutionRate || 0}%`} width={overview.metrics.aiResolutionRate || 0} color="blue" /><Progress label="Agent resolved" value={`${Math.max(0, 100 - (overview.metrics.aiResolutionRate || 0))}%`} width={Math.max(0, 100 - (overview.metrics.aiResolutionRate || 0))} color="mint" /><Progress label="Escalated" value={`${overview.metrics.escalated || 0}`} width={Math.min(100, ((overview.metrics.escalated || 0) / Math.max(1, overview.metrics.total || 0)) * 100)} color="orange" /></section>}
      {role === "Admin" && <section className="admin-summary"><article><span>♙</span><div><strong>User & role management</strong><p>{overview.metrics.activeUsers || 0} active users in the system.</p></div><button onClick={() => showNotice("User management selected")}>Manage users →</button></article><article><span>⚙</span><div><strong>System configuration</strong><p>{overview.metrics.overdue || 0} ticket{overview.metrics.overdue === 1 ? "" : "s"} currently outside SLA.</p></div><button onClick={() => showNotice("Settings selected")}>Open settings →</button></article></section>}
      <section className="desk-card ticket-card"><div className="card-heading"><div><h2>{role === "Customer" ? "My recent requests" : "Recent tickets"}</h2><p>{role === "Customer" ? "Updates on your customer-support requests" : "Latest customer conversations in your queue"}</p></div><button onClick={() => setActive(ticketNav)}>View all tickets →</button></div><div className="ticket-table"><div className="ticket-head"><span>{role === "Customer" ? "Reference" : "Customer"}</span><span>Ticket</span><span>Status</span><span>Updated</span></div>{overview.recentTickets.length ? overview.recentTickets.map((ticket) => <div className="ticket-row" key={ticket._id} onClick={() => setActive(ticketNav)}><div className="customer-cell"><i>{role === "Customer" ? "RD" : ticket.customerName.split(" ").map((part) => part[0]).join("").slice(0, 2)}</i><span><strong>{role === "Customer" ? `#${ticket._id.slice(-6).toUpperCase()}` : ticket.customerName}</strong><small>{ticket.category}</small></span></div><div><strong>{ticket.subject}</strong><small>#{ticket._id.slice(-6).toUpperCase()} · {ticket.priority} priority</small></div><span className={`ticket-status ${ticket.status.toLowerCase().replace(" ", "-")}`}>{ticket.status}</span><span className="ticket-time">{relativeTime(ticket.updatedAt)}</span></div>) : <p className="empty-tickets">{overviewLoading ? "Loading live tickets..." : "No tickets yet."}</p>}</div></section>
    </>}</section></main>{notice && <div className="desk-toast">✓ {notice}</div>}
  </div>;
}

function Metric({ title, value, trend }) { return <article className="metric-card"><p>{title}</p><strong>{value}</strong><span>↗ {trend}</span></article>; }
function Progress({ label, value, width, color }) { return <div className="progress-line"><span>{label}</span><div><i className={color} style={{ width: `${width}%` }}></i></div><b>{value}</b></div>; }
