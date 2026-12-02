import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="login">
      <div className="login-card">
        <div className="brand-mark" aria-hidden>£</div>
        <h1>Pound Planner</h1>
        <p className="muted">Give every pound a job.</p>
        <LoginForm />
      </div>
    </main>
  );
}
