import { useEffect, useState } from "react";

export default function Analytics({ onBack }) {
  const [data, setData] = useState({ volume: [], agents: [], ai: [] });
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([fetch("/api/analytics/volume"), fetch("/api/analytics/agents"), fetch("/api/analytics/ai-performance")])
      .then(async (responses) => {
        if (responses.some((response) => !response.ok)) throw new Error("Analytics service is unavailable.");
        const [volume, agents, ai] = await Promise.all(responses.map((response) => response.json()));
        setData({ volume, agents, ai });
      }).catch((requestError) => setError(requestError.message));
  }, []);

  const maxVolume = Math.max(1, ...data.volume.map((item) => item.count));
  return <div className="report-page"><button className="back-chat" onClick={onBack}>← Back to overview</button><p className="dashboard-kicker">LIVE ANALYTICS</p><h1>Support analytics</h1><p className="dashboard-subtitle">Ticket volume, agent workload, and AI performance from your live database.</p>{error && <p className="ticket-message">{error}</p>}<div className="analytics-grid"><section className="report-card"><h2>Tickets by category</h2>{data.volume.length ? data.volume.map((item) => <div className="report-bar" key={item._id}><span>{item._id || "Other"}</span><div><i style={{ width: `${(item.count / maxVolume) * 100}%` }} /></div><b>{item.count}</b></div>) : <p>No ticket data yet.</p>}</section><section className="report-card"><h2>Agent workload</h2>{data.agents.length ? data.agents.map((item) => <div className="agent-stat" key={item._id || "unassigned"}><div><strong>{item._id || "Unassigned"}</strong><small>{item.tickets} total tickets</small></div><b>{item.resolved} resolved</b></div>) : <p>No agent assignments yet.</p>}</section><section className="report-card"><h2>AI confidence</h2>{data.ai.length ? data.ai.map((item) => <div className="agent-stat" key={item._id || "rules"}><div><strong>{item._id || "Rule based"}</strong><small>{item.count} triaged tickets</small></div><b>{Math.round(item.avgConfidence || 0)}%</b></div>) : <p>No AI triage data yet.</p>}</section></div></div>;
}
