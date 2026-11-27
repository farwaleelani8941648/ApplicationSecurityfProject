import { useState } from "react";
import { createUser } from "../api/webauthn";
import { useAuthStore } from "../store/auth";

export default function RegisterForm() {
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const setPendingUserId = useAuthStore((s) => s.setPendingUserId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { userId } = await createUser(email, displayName);
      setPendingUserId(userId);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="form-group">
        <label className="form-label" htmlFor="reg-email">Email address</label>
        <input
          id="reg-email"
          className="form-input"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
        />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="reg-name">Display name</label>
        <input
          id="reg-name"
          className="form-input"
          type="text"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Your full name"
          required
        />
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <button className="btn btn-primary btn-full btn-lg mt-8" type="submit" disabled={loading}>
        {loading ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
