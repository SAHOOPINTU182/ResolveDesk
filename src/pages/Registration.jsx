import { useState } from "react";

export default function Registration({ onLogin }) {
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleRegister(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = form.get("password");

    if (password !== form.get("confirmPassword")) {
      setMessage("Passwords do not match.");
      return;
    }

    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.get("name"), email: form.get("email"), password, role: form.get("role") }),
      });
      const data = await response.json();
      setMessage(data.message);
      if (response.ok) setTimeout(onLogin, 1300);
    } catch {
      setMessage("Cannot reach the server. Start the API server first.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="login-card" onSubmit={handleRegister}>
      <p className="welcome">CREATE YOUR ACCOUNT</p>
      <h2>Start your support workspace</h2>
      <p className="subtext">Create an account to begin managing customer support.</p>
      <label>Full name</label>
      <input name="name" type="text" placeholder="Alex Rivera" required />
      <label>Work email</label>
      <input name="email" type="email" placeholder="you@company.com" required />
      <label>Choose your role</label>
      <select name="role" className="role-select" defaultValue="Customer" required>
        <option value="Customer">Customer</option>
        <option value="Support Agent">Support Agent</option>
        <option value="Supervisor">Supervisor</option>
        <option value="Admin">Admin</option>
      </select>
      <label>Create password</label>
      <div className="password-box">
        <input name="password" type={showPassword ? "text" : "password"} placeholder="Minimum 8 characters" minLength="8" required />
        <button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button>
      </div>
      <label>Confirm password</label>
      <div className="password-box"><input name="confirmPassword" type={showPassword ? "text" : "password"} placeholder="Enter your password again" minLength="8" required /></div>
      <label className="check-label terms"><input type="checkbox" required /><span>I agree to the Terms of Service and Privacy Policy.</span></label>
      <button className="signin-button" type="submit" disabled={loading}>{loading ? "Creating account..." : "Create account"}</button>
      {message && <p className="success">{message}</p>}
      <p className="signup">Already have an account? <button type="button" className="text-button" onClick={onLogin}>Sign in</button></p>
    </form>
  );
}
