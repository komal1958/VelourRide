import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const user = await login(form.email, form.password);
      navigate(user.role === "admin" ? "/admin" : user.role === "driver" ? "/driver" : "/ride");
    } catch (err) {
      setError(err.response?.data?.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-luxe-gradient flex items-center justify-center px-4 font-sans animate-fade-in relative">
      <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/stardust.png')] opacity-20 pointer-events-none mix-blend-overlay"></div>
      <div className="w-full max-w-sm relative z-10">
        {/* Logo */}
        <div className="mb-12 text-center">
          <h1 className="text-4xl font-serif tracking-[0.3em] text-luxe-gold">VELOUR</h1>
          <p className="text-xs tracking-[0.4em] text-luxe-gold-muted mt-2 ml-2">RIDE</p>
        </div>

        {/* Card */}
        <div className="glass-card rounded-3xl p-8 shadow-luxe">
          <h2 className="text-xl font-medium text-luxe-silver mb-8 text-center">Sign in to your account</h2>

          {error && (
            <div className="mb-4 p-3 bg-red-950 border border-red-800 rounded-lg text-red-400 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-xs text-luxe-gold-muted font-medium tracking-widest block mb-2.5">EMAIL</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full bg-white/5 border border-white/10 rounded-2xl px-5 py-3.5 text-luxe-silver text-sm outline-none focus:border-luxe-gold hover:border-luxe-gold/50 transition-all duration-300"
                placeholder="you@email.com"
                required
              />
            </div>

            <div>
              <label className="text-xs text-luxe-gold-muted font-medium tracking-widest block mb-2.5">PASSWORD</label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full bg-white/5 border border-white/10 rounded-2xl px-5 py-3.5 text-luxe-silver text-sm outline-none focus:border-luxe-gold hover:border-luxe-gold/50 transition-all duration-300"
                placeholder="••••••••"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gold-gradient text-luxe-black rounded-2xl py-4 text-sm font-bold tracking-widest uppercase hover:shadow-luxe-gold transform hover:-translate-y-0.5 transition-all duration-300 disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none mt-4"
            >
              {loading ? "AUTHENTICATING..." : "SIGN IN"}
            </button>
          </form>

          <p className="text-center text-gray-400 text-sm mt-8">
            No account?{" "}
            <Link to="/signup" className="text-luxe-gold hover:text-white transition-colors font-medium">
              Create one
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}