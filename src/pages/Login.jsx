import { useState } from "react";

export default function Login({ onRegister, onLogin }) {
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.message);
        return;
      }
      onLogin(data.user);
    } catch {
      setMessage("Cannot reach the server. Start the API server first.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="login-card" onSubmit={handleSubmit}>
      <p className="welcome">WELCOME BACK</p>
      <h2>Sign in to your workspace</h2>
      <p className="subtext">Enter your details to continue.</p>
      <label>Email address</label>
      <input name="email" type="email" placeholder="you@company.com" required />
      <label>Password</label>
      <div className="password-box">
        <input name="password" type={showPassword ? "text" : "password"} placeholder="Enter your password" required />
        <button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button>
      </div>
      <div className="form-row">
        <label className="check-label"><input type="checkbox" /><span>Remember me</span></label>
        <button type="button" className="text-button">Forgot password?</button>
      </div>
      <button className="signin-button" type="submit" disabled={loading}>{loading ? "Signing in..." : "Sign in"}</button>
      {message && <p className="success">{message}</p>}
      <p className="signup">New to ResolveDesk? <button type="button" className="text-button" onClick={onRegister}>Create an account</button></p>
    </form>
  );
}
