import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";

const starterMessages = [{ id: "welcome", sender: "assistant", content: "Hi! I am ResolveDesk AI. How can I help with your order, delivery, return, payment, or product question today?" }];
const suggestions = ["Where is my order?", "I need to return an item", "I was charged twice", "Talk to a support agent"];

export default function LiveChat({ user, onBack }) {
  const [messages, setMessages] = useState(starterMessages);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [connected, setConnected] = useState(false);
  const [connectionNote, setConnectionNote] = useState("Connecting to the support server...");
  const [ticketNote, setTicketNote] = useState("");
  const socketRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    let socket;
    try {
      socket = io("http://localhost:5001", { transports: ["websocket", "polling"] });
    } catch {
      setConnectionNote("Live chat is unavailable. Restart the API server.");
      return undefined;
    }
    socketRef.current = socket;
    socket.on("connect", () => { setConnected(true); setConnectionNote("Connected to ResolveDesk AI"); });
    socket.on("disconnect", () => { setConnected(false); setConnectionNote("Reconnecting to the support server..."); });
    socket.on("connect_error", () => { setConnected(false); setConnectionNote("Live chat is unavailable. Start npm run server."); });
    socket.on("chat:typing", setTyping);
    socket.on("chat:reply", (reply) => setMessages((current) => [...current, { ...reply, sender: "assistant" }]));
    return () => { socket.disconnect(); socketRef.current = null; };
  }, []);

  useEffect(() => { if (endRef.current && typeof endRef.current.scrollIntoView === "function") endRef.current.scrollIntoView({ behavior: "smooth" }); }, [messages, typing]);

  function sendMessage(value = text) {
    const content = value.trim();
    if (!content || !socketRef.current) return;
    const message = { id: `${Date.now()}-user`, sender: "user", content };
    const history = [...messages, message].map(({ sender, content: itemContent }) => ({ sender, content: itemContent }));
    setMessages((current) => [...current, message]);
    setText("");
    socketRef.current.emit("chat:message", { text: content, history, user: { name: user?.name, role: user?.role } });
  }

  async function createTicketFromChat() {
    const lastCustomerMessage = [...messages].reverse().find((message) => message.sender === "user");
    if (!lastCustomerMessage) { setTicketNote("Send a message first, then create a ticket from it."); return; }
    try {
      const response = await fetch("/api/tickets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customerId: user?.id, customerName: user?.name || "Customer", subject: lastCustomerMessage.content.slice(0, 80), description: lastCustomerMessage.content, category: "Other", priority: "Medium", source: "chat" }) });
      const data = await response.json();
      setTicketNote(response.ok ? `Ticket #${data.ticket._id.slice(-6).toUpperCase()} created from this chat.` : data.message);
    } catch { setTicketNote("Could not create a ticket. Check the API server."); }
  }
  return <div className="chat-page">
    <div className="chat-heading"><div><button className="back-chat" onClick={onBack}>← Back to overview</button><p className="dashboard-kicker">LIVE AI SUPPORT</p><h1>Chat with ResolveDesk AI</h1><p className="dashboard-subtitle">Get instant support or ask to be connected with a human agent.</p></div><span className={`chat-status ${connected ? "connected" : ""}`}><i></i>{connected ? "Connected" : "Connecting..."}</span></div>
    <div className="chat-layout">
      <section className="chat-card">
        <div className="chat-card-header"><div className="chat-avatar">✦</div><div><strong>ResolveDesk AI</strong><small>{typing ? "Typing a reply..." : connectionNote}</small></div></div>
        <div className="chat-messages">{messages.map((message) => <div key={message.id} className={`chat-bubble ${message.sender}`}><p>{message.content}</p>{message.escalated && <span className="escalate-label">Human support notified</span>}</div>)}{typing && <div className="chat-bubble assistant typing-dots"><i></i><i></i><i></i></div>}<div ref={endRef}></div></div>
        <form className="chat-input" onSubmit={(event) => { event.preventDefault(); sendMessage(); }}><input value={text} onChange={(event) => setText(event.target.value)} placeholder="Describe your issue..." disabled={!connected} /><button type="submit" disabled={!connected || !text.trim()}>Send ↑</button></form>
      </section>
      <aside className="chat-help"><span className="help-icon">✦</span><h2>What can I help with?</h2><p>Ask about orders, deliveries, returns, payments, product details, or your account.</p><div className="suggestions">{suggestions.map((suggestion) => <button key={suggestion} onClick={() => sendMessage(suggestion)} disabled={!connected}>{suggestion} →</button>)}</div><div className="human-note"><strong>Need a person?</strong><p>Say “talk to a support agent” and your request will be escalated.</p></div><button className="chat-ticket-button" onClick={createTicketFromChat}>+ Create ticket from chat</button>{ticketNote && <p className="chat-ticket-note">{ticketNote}</p>}</aside>
    </div>
  </div>;
}



