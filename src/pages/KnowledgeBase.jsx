import { useEffect, useState } from "react";

export default function KnowledgeBase({ onBack }) {
  const [articles, setArticles] = useState([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  async function load(search = "") {
    try {
      const response = await fetch(search ? `/api/knowledge/search?q=${encodeURIComponent(search)}` : "/api/knowledge");
      if (!response.ok) throw new Error("Knowledge base is unavailable.");
      setArticles(await response.json());
    } catch (requestError) { setError(requestError.message); }
  }
  useEffect(() => { load(); }, []);
  return <div className="report-page"><button className="back-chat" onClick={onBack}>← Back to overview</button><p className="dashboard-kicker">SELF-SERVICE CONTENT</p><h1>Knowledge base</h1><p className="dashboard-subtitle">Search published guidance to help customers consistently.</p><form className="knowledge-search" onSubmit={(event) => { event.preventDefault(); load(query); }}><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search articles, policies, and answers" /><button className="new-ticket-button">Search</button></form>{error && <p className="ticket-message">{error}</p>}<div className="article-grid">{articles.length ? articles.map((article) => <article className="article-card" key={article._id}><span>{article.category || "General"}</span><h2>{article.title}</h2><p>{article.content}</p><small>{article.views || 0} views</small></article>) : <p className="empty-tickets">No published articles found.</p>}</div></div>;
}
