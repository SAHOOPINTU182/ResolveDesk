import { useState } from "react";
import "./App.css";
import Login from "./pages/Login";
import Registration from "./pages/Registration";
import Dashboard from "./pages/Dashboard";

export default function App() {
  const [page, setPage] = useState("login");
  const [user, setUser] = useState(null);

  function handleLogin(loggedInUser) {
    setUser(loggedInUser);
    setPage("dashboard");
  }

  if (page === "dashboard") {
    return <Dashboard user={user} onLogout={() => { setUser(null); setPage("login"); }} />;
  }

  return (
    <main className="login-page">
      <section className="brand-panel">
        <div className="brand">resolve<span>desk.</span></div>
        <div className="brand-content">
          <p className="tag">AI-POWERED CUSTOMER SUPPORT</p>
          <h1>Support that feels human.</h1>
          <p>Help your team manage customer tickets, approve AI replies, and resolve issues faster.</p>
          <div className="feature"><span>✦</span><div><strong>Smart AI triage</strong><small>Automatically sorts and prioritizes every ticket.</small></div></div>
          <div className="feature"><span>✓</span><div><strong>Human approval</strong><small>Your team stays in control of every customer reply.</small></div></div>
        </div>
        <p className="copyright">© 2026 ResolveDesk</p>
      </section>
      <section className="form-panel">
        {page === "login" ? <Login onRegister={() => setPage("registration")} onLogin={handleLogin} /> : <Registration onLogin={() => setPage("login")} />}
      </section>
    </main>
  );
}
