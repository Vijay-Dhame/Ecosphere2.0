import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Leaf, Eye, EyeOff, AlertCircle, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore } from '@/store/authStore';
import api from '@/lib/api';

const DEMO_USERS = [
  { role: 'admin',   label: 'Admin',          email: 'admin@ecosphere.ai',    password: 'admin123' },
  { role: 'officer', label: 'Field Officer',  email: 'officer@pune.gov.in',   password: 'officer123' },
  { role: 'citizen', label: 'Citizen',        email: 'citizen@example.com',   password: 'citizen123' },
];

export function Login() {
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd]   = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const { setAuth }             = useAuthStore();
  const navigate                = useNavigate();

  async function doLogin(emailVal: string, passwordVal: string) {
    setError('');
    setLoading(true);
    try {
      // Try form-encoded first (standard OAuth2 compatible)
      const form = new URLSearchParams();
      form.append('username', emailVal);
      form.append('password', passwordVal);

      const res = await api.post('/api/auth/login', form, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
      setAuth(res.data.access_token, res.data.user);
      toast.success(`Welcome, ${res.data.user.name}!`);
      navigate('/dashboard');
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { detail?: string }; status?: number } };
      if (axiosErr?.response?.status === 401) {
        setError('Incorrect email or password.');
      } else if (!axiosErr?.response) {
        setError('Cannot reach the EcoSphere server. Please try again.');
      } else {
        setError(axiosErr?.response?.data?.detail || 'Login failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await doLogin(email, password);
  }

  // One-click demo login — sets fields AND submits immediately
  async function loginAsDemo(user: typeof DEMO_USERS[0]) {
    setEmail(user.email);
    setPassword(user.password);
    await doLogin(user.email, user.password);
  }

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: 'var(--color-bg)' }}>

      {/* ── Left panel — branding ─────────────────────────────────────────── */}
      <div
        className="hidden lg:flex lg:w-1/2 flex-col justify-between p-12 relative overflow-hidden"
        style={{ backgroundColor: 'var(--color-primary)' }}
      >
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ backgroundColor: 'rgba(255,255,255,0.15)' }}>
              <Leaf size={18} color="white" />
            </div>
            <span style={{ fontFamily: 'Georgia, serif', fontSize: '1.2rem', fontWeight: 500, color: 'white' }}>
              EcoSphere AI
            </span>
          </div>
        </div>

        <div className="relative z-10 space-y-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
          >
            <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '2.5rem', fontWeight: 500, color: 'white', lineHeight: 1.2, margin: 0 }}>
              Environmental intelligence,<br />grounded in real data.
            </h1>
            <p style={{ color: 'rgba(255,255,255,0.7)', marginTop: '1rem', lineHeight: 1.65, maxWidth: '24rem', fontSize: '0.95rem' }}>
              EcoSphere monitors 6 environmental domains — air, water, climate,
              carbon, waste, and knowledge — with 6 live specialist agents.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.25 }}
            style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}
          >
            {[
              { label: 'Data sources',      value: '6 live APIs'     },
              { label: 'Specialist agents', value: '6 LangGraph'     },
              { label: 'Document corpus',   value: 'WHO · IPCC · EPA'},
              { label: 'Reasoning',         value: 'XAI + citations' },
            ].map((s) => (
              <div key={s.label} style={{ backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: '0.5rem', padding: '0.75rem' }}>
                <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: '0.75rem', margin: 0 }}>{s.label}</p>
                <p style={{ color: 'white', fontWeight: 600, fontSize: '0.85rem', margin: '0.2rem 0 0' }}>{s.value}</p>
              </div>
            ))}
          </motion.div>
        </div>

        {/* Decorative dots */}
        <div className="absolute inset-0 opacity-5"
          style={{
            backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
      </div>

      {/* ── Right panel — login form ──────────────────────────────────────── */}
      <div className="flex-1 flex items-center justify-center p-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          style={{ width: '100%', maxWidth: '22rem' }}
        >
          {/* Logo (mobile) */}
          <div className="lg:hidden flex items-center gap-2 mb-6">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ backgroundColor: 'var(--color-primary)' }}>
              <Leaf size={14} color="white" />
            </div>
            <span style={{ fontFamily: 'Georgia, serif', fontSize: '1.1rem', fontWeight: 500 }}>EcoSphere AI</span>
          </div>

          <h2 style={{ fontFamily: 'Georgia, serif', fontSize: '2rem', fontWeight: 500, color: 'var(--color-text)', margin: '0 0 0.25rem' }}>
            Sign in
          </h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', margin: '0 0 1.75rem' }}>
            Environmental intelligence platform
          </p>

          {/* Error */}
          {error && (
            <div style={{
              display: 'flex', alignItems: 'flex-start', gap: '0.5rem',
              backgroundColor: '#FFF1EE', border: '1px solid #FFBDB0',
              borderRadius: '0.5rem', padding: '0.75rem', marginBottom: '1rem',
              fontSize: '0.8125rem', color: 'var(--color-danger)',
            }}>
              <AlertCircle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
              {error}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 500, color: 'var(--color-text)', marginBottom: '0.375rem' }}>
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="officer@pune.gov.in"
                style={{
                  width: '100%', boxSizing: 'border-box',
                  backgroundColor: 'var(--color-bg-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: '6px', padding: '0.625rem 0.75rem',
                  fontSize: '0.875rem', color: 'var(--color-text)',
                  outline: 'none', transition: 'border-color 0.15s',
                }}
                onFocus={(e) => e.target.style.borderColor = 'var(--color-accent)'}
                onBlur={(e) => e.target.style.borderColor = 'var(--color-border)'}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 500, color: 'var(--color-text)', marginBottom: '0.375rem' }}>
                Password
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="login-password"
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••"
                  style={{
                    width: '100%', boxSizing: 'border-box',
                    backgroundColor: 'var(--color-bg-surface)',
                    border: '1px solid var(--color-border)',
                    borderRadius: '6px', padding: '0.625rem 2.5rem 0.625rem 0.75rem',
                    fontSize: '0.875rem', color: 'var(--color-text)',
                    outline: 'none', transition: 'border-color 0.15s',
                  }}
                  onFocus={(e) => e.target.style.borderColor = 'var(--color-accent)'}
                  onBlur={(e) => e.target.style.borderColor = 'var(--color-border)'}
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  style={{
                    position: 'absolute', right: '0.75rem', top: '50%',
                    transform: 'translateY(-50%)', background: 'none',
                    border: 'none', cursor: 'pointer', color: 'var(--color-text-subtle)',
                    padding: 0, display: 'flex',
                  }}
                >
                  {showPwd ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            <button
              id="login-submit"
              type="submit"
              disabled={loading}
              style={{
                width: '100%', padding: '0.625rem 1rem',
                backgroundColor: loading ? 'var(--color-text-subtle)' : 'var(--color-primary)',
                color: 'white', border: 'none', borderRadius: '6px',
                fontSize: '0.875rem', fontWeight: 500, cursor: loading ? 'not-allowed' : 'pointer',
                transition: 'background-color 0.15s',
              }}
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          {/* ── One-click demo logins ─────────────────────────────────────── */}
          {import.meta.env.DEV && <div style={{ marginTop: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.625rem' }}>
              <Zap size={12} color="var(--color-accent)" />
              <span style={{ fontSize: '0.75rem', color: 'var(--color-text-subtle)' }}>
                One-click demo login
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem' }}>
              {DEMO_USERS.map((user) => (
                <button
                  key={user.role}
                  onClick={() => loginAsDemo(user)}
                  disabled={loading}
                  style={{
                    padding: '0.5rem 0.25rem',
                    border: '1px solid var(--color-border)',
                    borderRadius: '6px', background: 'none',
                    fontSize: '0.75rem', color: 'var(--color-text-muted)',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s',
                  }}
                  onMouseEnter={(e) => {
                    (e.target as HTMLButtonElement).style.backgroundColor = 'var(--color-bg-subtle)';
                    (e.target as HTMLButtonElement).style.color = 'var(--color-text)';
                  }}
                  onMouseLeave={(e) => {
                    (e.target as HTMLButtonElement).style.backgroundColor = 'transparent';
                    (e.target as HTMLButtonElement).style.color = 'var(--color-text-muted)';
                  }}
                >
                  {user.label}
                </button>
              ))}
            </div>
            <p style={{ fontSize: '0.7rem', color: 'var(--color-text-subtle)', marginTop: '0.5rem', textAlign: 'center' }}>
              Available when demo users have been seeded.
            </p>
          </div>}
        </motion.div>
      </div>
    </div>
  );
}
