import { ArrowLeft, Compass, LockKeyhole, Mail, UserRound } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { ErrorMessage, FormField } from "../components/common";
import { getErrorMessage } from "../services/api";

function AuthLayout({ title, description, children, alternate, alternateLink, isRegister = false }) {
  return (
    <section className="auth-page">
      <div className="auth-aside">
        <Link to="/" className="brand auth-brand">
          <span className="brand-mark"><Compass size={20} /></span>
          <span>Find<span className="brand-accent">It</span></span>
        </Link>
        <div className="auth-aside-content">
          <span className="eyebrow">FindIt · Lost & found</span>
          <h2>Good things find their way back.</h2>
          <p>Keep your reports in one place, explore possible matches, and connect through private ownership claims.</p>
          <div className="auth-aside-note"><LockKeyhole size={17} /><span>Your ownership evidence stays private to the people involved.</span></div>
        </div>
        <span className="auth-aside-foot">A thoughtful way to reconnect people with their things.</span>
      </div>
      <div className="auth-main">
        <Link to="/" className="auth-back"><ArrowLeft size={16} /> Back to FindIt</Link>
        <div className="auth-card">
          <span className="eyebrow">{isRegister ? "Join the community" : "Welcome back"}</span>
          <h1>{title}</h1>
          <p className="auth-description">{description}</p>
          {children}
          <p className="auth-alternate">{alternate} <Link to={alternateLink}>{isRegister ? "Sign in" : "Create an account"}</Link></p>
        </div>
        <p className="auth-privacy">By continuing, your account is protected by FindIt’s authentication system.</p>
      </div>
    </section>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(form);
      const destination = location.state?.from;
      navigate(destination ? `${destination.pathname}${destination.search || ""}${destination.hash || ""}` : "/dashboard", { replace: true });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "We couldn’t sign you in."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Sign in to FindIt"
      description="Pick up where you left off and keep your reports moving."
      alternate="New to FindIt?"
      alternateLink="/register"
    >
      <form className="stack-form auth-form" onSubmit={handleSubmit}>
        <ErrorMessage>{error}</ErrorMessage>
        <FormField label="Email address" id="login-email">
          <div className="input-with-icon"><Mail size={17} /><input id="login-email" type="email" autoComplete="email" required maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
        </FormField>
        <FormField label="Password" id="login-password">
          <div className="input-with-icon"><LockKeyhole size={17} /><input id="login-password" type="password" autoComplete="current-password" required maxLength={72} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></div>
        </FormField>
        <button className="button button-primary button-wide button-large" type="submit" disabled={busy}>
          {busy ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (new TextEncoder().encode(form.password).length > 72) {
      setError("Password must be 72 bytes or fewer.");
      return;
    }
    setBusy(true);
    try {
      await register(form);
      navigate("/dashboard", { replace: true });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "We couldn’t create your account."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      description="It only takes a moment to get started."
      alternate="Already have an account?"
      alternateLink="/login"
      isRegister
    >
      <form className="stack-form auth-form" onSubmit={handleSubmit}>
        <ErrorMessage>{error}</ErrorMessage>
        <FormField label="Your name" id="register-name">
          <div className="input-with-icon"><UserRound size={17} /><input id="register-name" autoComplete="name" required minLength={1} maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
        </FormField>
        <FormField label="Email address" id="register-email">
          <div className="input-with-icon"><Mail size={17} /><input id="register-email" type="email" autoComplete="email" required maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
        </FormField>
        <FormField label="Password" id="register-password" hint="At least 8 characters.">
          <div className="input-with-icon"><LockKeyhole size={17} /><input id="register-password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></div>
        </FormField>
        <button className="button button-primary button-wide button-large" type="submit" disabled={busy}>
          {busy ? "Creating account..." : "Create account"}
        </button>
      </form>
    </AuthLayout>
  );
}
