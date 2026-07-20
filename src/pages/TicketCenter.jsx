import { useEffect, useState } from "react";

const categories = ["Delivery issue", "Returns & exchanges", "Billing", "Product help", "Order change", "Other"];
const priorities = ["Low", "Medium", "High", "Urgent"];
const statuses = ["Open", "In Progress", "Resolved", "Escalated"];

function timeLabel(date) {
  if (!date) return "No SLA set";
  const minutes = Math.round((new Date(date) - new Date()) / 60000);
  if (minutes < 0) return `${Math.abs(minutes)}m overdue`;
  if (minutes < 60) return `${minutes}m remaining`;
  return `${Math.ceil(minutes / 60)}h remaining`;
}

export default function TicketCenter({ user, onBack, filterStatus, heading, subtitle }) {
  const [tickets, setTickets] = useState([]);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const [drafting, setDrafting] = useState(false);
  const isCustomer = user?.role === "Customer";
  const visibleTickets = filterStatus ? tickets.filter((ticket) => ticket.status === filterStatus) : tickets;

  function replaceTicket(ticket) {
    setTickets((current) => current.map((item) => item._id === ticket._id ? ticket : item));
    setSelectedTicket((current) => current?._id === ticket._id ? ticket : current);
  }

  async function loadTickets() {
    setLoading(true);
    try {
      const [ticketResponse, usersResponse] = await Promise.all([
        fetch(`/api/tickets?userId=${user.id}&role=${encodeURIComponent(user.role)}`),
        isCustomer ? Promise.resolve(null) : fetch("/api/users"),
      ]);
      const data = await ticketResponse.json();
      setTickets(Array.isArray(data) ? data : []);
      if (usersResponse?.ok) {
        const users = await usersResponse.json();
        setAgents(users.filter((person) => ["Support Agent", "Supervisor", "Admin"].includes(person.role)));
      }
    } catch { setMessage("Could not load tickets. Check the API server."); }
    finally { setLoading(false); }
  }

  useEffect(() => { loadTickets(); }, []);

  async function createTicket(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/tickets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customerId: user.id, customerName: user.name, subject: form.get("subject"), description: form.get("description"), category: form.get("category"), priority: form.get("priority"), source: "form" }) });
      const data = await response.json();
      if (!response.ok) return setMessage(data.message);
      setTickets((current) => [data.ticket, ...current]); setMessage("Ticket created successfully."); setShowForm(false);
    } catch { setMessage("Could not create the ticket."); }
  }

  async function updateStatus(ticket, status) {
    try {
      const response = await fetch(`/api/tickets/${ticket._id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, assignedAgent: ticket.assignedAgent === "Unassigned" ? user.name : ticket.assignedAgent, resolvedBy: user.name }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message); replaceTicket(data.ticket); setMessage("Ticket status updated.");
    } catch (error) { setMessage(error.message || "Could not update the ticket."); }
  }

  async function assignTicket(ticket, agent) {
    try {
      const response = await fetch(`/api/tickets/${ticket._id}/assign`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agent, actor: user.name }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message); replaceTicket(data); setMessage(`Ticket assigned to ${agent}.`);
    } catch (error) { setMessage(error.message || "Could not assign ticket."); }
  }

  async function generateDraft(ticket) {
    setDrafting(true); setMessage("");
    try {
      const response = await fetch(`/api/tickets/${ticket._id}/draft`, { method: "POST" }); const data = await response.json();
      if (!response.ok) throw new Error(data.message); replaceTicket(data.ticket); setDraft(data.ticket.ai?.draftReply || "");
    } catch (error) { setMessage(error.message || "Could not generate the draft."); } finally { setDrafting(false); }
  }

  async function approveReply() {
    if (!selectedTicket || !draft.trim()) return;
    try {
      const response = await fetch(`/api/tickets/${selectedTicket._id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "Resolved", assignedAgent: selectedTicket.assignedAgent === "Unassigned" ? user.name : selectedTicket.assignedAgent, resolvedBy: user.name, reply: draft }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message); replaceTicket(data.ticket); setMessage("Reply sent and ticket resolved.");
    } catch (error) { setMessage(error.message || "Could not send the reply."); }
  }

  async function addNote() {
    if (!selectedTicket || !note.trim()) return;
    try {
      const response = await fetch(`/api/tickets/${selectedTicket._id}/notes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ author: user.name, content: note }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message); replaceTicket(data); setNote(""); setMessage("Internal note saved.");
    } catch (error) { setMessage(error.message || "Could not save the note."); }
  }

  function openTicket(ticket) { setSelectedTicket(ticket); setDraft(ticket.ai?.draftReply || ""); setNote(""); }

  return <div className="ticket-page">
    <div className="ticket-page-head"><div><button className="back-chat" onClick={onBack}>← Back to overview</button><p className="dashboard-kicker">{isCustomer ? "CUSTOMER SUPPORT" : "AGENT WORKSPACE"}</p><h1>{heading || (isCustomer ? "My support tickets" : "Support ticket queue")}</h1><p className="dashboard-subtitle">{subtitle || (isCustomer ? "Create and track every request you have sent to ResolveDesk." : "Assign tickets, collaborate privately, and send approved customer replies.")}</p></div>{isCustomer && <button className="new-ticket-button" onClick={() => setShowForm(!showForm)}>{showForm ? "Close form" : "+ Create ticket"}</button>}</div>
    {message && <p className="ticket-message">{message}</p>}
    {showForm && <form className="ticket-form" onSubmit={createTicket}><div className="form-grid"><label>Subject<input name="subject" placeholder="Example: My order has not arrived" required /></label><label>Category<select name="category">{categories.map((category) => <option key={category}>{category}</option>)}</select></label><label>Priority<select name="priority">{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label><label className="full-field">Describe your issue<textarea name="description" placeholder="Tell us what happened and include your order number if available." required /></label></div><button className="signin-button ticket-submit" type="submit">Send support request</button></form>}

    {!isCustomer && selectedTicket && <section className="agent-workspace">
      <div className="approval-head"><div><p className="dashboard-kicker">TICKET WORKSPACE</p><h2>#{selectedTicket._id.slice(-6).toUpperCase()} · {selectedTicket.subject}</h2><p>{selectedTicket.customerName} · {selectedTicket.category}</p></div><button onClick={() => setSelectedTicket(null)}>Close</button></div>
      <div className="workspace-grid"><div><div className="workspace-controls"><label>Assigned agent<select value={selectedTicket.assignedAgent} onChange={(event) => assignTicket(selectedTicket, event.target.value)}><option>Unassigned</option>{agents.map((agent) => <option key={agent._id}>{agent.name}</option>)}</select></label><label>Status<select value={selectedTicket.status} onChange={(event) => updateStatus(selectedTicket, event.target.value)}>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label></div><div className={`sla-badge ${new Date(selectedTicket.slaDueAt) < new Date() && selectedTicket.status !== "Resolved" ? "overdue" : ""}`}>SLA: {timeLabel(selectedTicket.slaDueAt)}</div><h3>Customer reply</h3><textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Generate an AI draft, then edit it before sending." /><div className="approval-actions"><button className="draft-button" onClick={() => generateDraft(selectedTicket)} disabled={drafting}>{drafting ? "Generating..." : "✦ Generate AI draft"}</button><button className="signin-button approve-button" onClick={approveReply} disabled={!draft.trim()}>Approve & send reply</button></div><h3>Internal notes <small>Only your support team can see these</small></h3><textarea className="note-input" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add context, handoff details, or next steps for teammates." /><button className="draft-button" onClick={addNote} disabled={!note.trim()}>Add internal note</button>{selectedTicket.internalNotes?.map((item, index) => <div className="internal-note" key={`${item.createdAt}-${index}`}><strong>{item.author}</strong><p>{item.content}</p></div>)}</div><aside className="activity-feed"><h3>Activity</h3>{[...(selectedTicket.activity || [])].reverse().map((item, index) => <div className="activity-item" key={`${item.createdAt}-${index}`}><strong>{item.message}</strong><small>{item.actor} · {new Date(item.createdAt).toLocaleString()}</small></div>)}</aside></div>
    </section>}

    <section className="ticket-list-card"><div className="ticket-list-heading"><h2>{filterStatus ? `${filterStatus} tickets` : (isCustomer ? "Your requests" : "All customer tickets")}</h2><button onClick={loadTickets}>↻ Refresh</button></div>{loading ? <p className="empty-tickets">Loading tickets...</p> : visibleTickets.length === 0 ? <p className="empty-tickets">No {filterStatus?.toLowerCase() || ""} tickets yet.</p> : <div className="ticket-records">{visibleTickets.map((ticket) => <article className="ticket-record" key={ticket._id} onClick={() => !isCustomer && openTicket(ticket)}><div className="ticket-record-main"><div className="ticket-record-top"><span className="ticket-id">#{ticket._id.slice(-6).toUpperCase()}</span><span className={`ticket-status ${ticket.status.toLowerCase().replace(" ", "-")}`}>{ticket.status}</span>{!isCustomer && <span className={`sla-badge compact ${new Date(ticket.slaDueAt) < new Date() && ticket.status !== "Resolved" ? "overdue" : ""}`}>{timeLabel(ticket.slaDueAt)}</span>}</div><h3>{ticket.subject}</h3><p>{ticket.description}</p><small>{ticket.category} · {ticket.priority} priority · {ticket.source === "chat" ? "Created from AI chat" : "Created from form"}</small>{isCustomer && ticket.replies?.length > 0 && <div className="customer-reply"><strong>Latest reply from {ticket.replies.at(-1).sentBy}</strong><p>{ticket.replies.at(-1).content}</p></div>}</div><div className="ticket-record-side">{!isCustomer && <><span>{ticket.customerName}</span><small>Assigned: {ticket.assignedAgent}</small></>}<small>{new Date(ticket.createdAt).toLocaleDateString()}</small></div></article>)}</div>}</section>
  </div>;
}
