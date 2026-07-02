'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // If already logged in, redirect to home
  useEffect(() => {
    if (typeof window !== 'undefined' && localStorage.getItem('scor_auth') === 'true') {
      router.replace('/');
    }
  }, [router]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    setTimeout(() => {
      if (username === 'cti' && password === 'cti') {
        localStorage.setItem('scor_auth', 'true');
        router.replace('/');
      } else {
        setError('Invalid username or password. Please try again.');
        setLoading(false);
      }
    }, 600);
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--bg-app)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '2rem',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {/* Background radial glows */}
      <div style={{
        position: 'absolute', top: '-20%', left: '-10%',
        width: '600px', height: '600px',
        background: 'radial-gradient(circle, hsla(217,91%,60%,0.08) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />
      <div style={{
        position: 'absolute', bottom: '-20%', right: '-10%',
        width: '500px', height: '500px',
        background: 'radial-gradient(circle, hsla(142,70%,45%,0.06) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />

      {/* Login Card */}
      <div style={{
        width: '100%',
        maxWidth: '420px',
        background: 'var(--bg-card)',
        border: '1px solid var(--border-color)',
        borderRadius: '20px',
        padding: '2.5rem',
        backdropFilter: 'blur(var(--glass-blur))',
        boxShadow: '0 24px 64px rgba(0,0,0,0.4)',
        position: 'relative',
        zIndex: 1,
      }}>
        {/* Logo & Branding */}
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.25rem' }}>
            <img
              src="/ir.png"
              alt="SCoR Logo"
              style={{ height: '64px', width: 'auto', objectFit: 'contain' }}
            />
          </div>
          <h1 style={{
            fontSize: '1.35rem',
            fontWeight: 700,
            margin: '0 0 0.3rem 0',
            background: 'linear-gradient(135deg, var(--text-primary) 40%, var(--accent) 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            fontFamily: 'var(--font-display)',
            letterSpacing: '-0.02em',
          }}>
            South Coast Railway
          </h1>
          <p style={{
            fontSize: '0.82rem',
            color: 'var(--text-muted)',
            margin: 0,
            fontWeight: 500,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
          }}>
            VSKP Division · Officer Inspection Portal
          </p>
        </div>

        {/* Divider */}
        <div style={{ height: '1px', background: 'var(--border-color)', marginBottom: '2rem' }} />

        {/* Sign In Label */}
        <h2 style={{
          fontSize: '1rem',
          fontWeight: 600,
          color: 'var(--text-secondary)',
          margin: '0 0 1.5rem 0',
          fontFamily: 'var(--font-display)',
        }}>
          Sign in to continue
        </h2>

        {/* Form */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Username */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <label style={{
              fontSize: '0.78rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}>
              Username
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={e => { setUsername(e.target.value); setError(''); }}
              placeholder="Enter username"
              required
              style={{
                background: 'var(--bg-card-hover)',
                border: `1px solid ${error ? 'var(--danger)' : 'var(--border-color)'}`,
                borderRadius: '10px',
                padding: '0.7rem 1rem',
                color: 'var(--text-primary)',
                fontSize: '0.95rem',
                fontFamily: 'var(--font-sans)',
                outline: 'none',
                transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                width: '100%',
              }}
              onFocus={e => {
                e.target.style.borderColor = 'var(--border-focus)';
                e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)';
              }}
              onBlur={e => {
                e.target.style.borderColor = error ? 'var(--danger)' : 'var(--border-color)';
                e.target.style.boxShadow = 'none';
              }}
            />
          </div>

          {/* Password */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <label style={{
              fontSize: '0.78rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}>
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={e => { setPassword(e.target.value); setError(''); }}
                placeholder="Enter password"
                required
                style={{
                  background: 'var(--bg-card-hover)',
                  border: `1px solid ${error ? 'var(--danger)' : 'var(--border-color)'}`,
                  borderRadius: '10px',
                  padding: '0.7rem 2.8rem 0.7rem 1rem',
                  color: 'var(--text-primary)',
                  fontSize: '0.95rem',
                  fontFamily: 'var(--font-sans)',
                  outline: 'none',
                  transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                  width: '100%',
                }}
                onFocus={e => {
                  e.target.style.borderColor = 'var(--border-focus)';
                  e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)';
                }}
                onBlur={e => {
                  e.target.style.borderColor = error ? 'var(--danger)' : 'var(--border-color)';
                  e.target.style.boxShadow = 'none';
                }}
              />
              {/* Show/Hide toggle */}
              <button
                type="button"
                onClick={() => setShowPassword(p => !p)}
                style={{
                  position: 'absolute',
                  right: '0.75rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--text-muted)',
                  padding: '0.2rem',
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: '0.85rem',
                  transition: 'color 0.2s',
                }}
                onMouseEnter={e => (e.currentTarget.style.color = 'var(--text-secondary)')}
                onMouseLeave={e => (e.currentTarget.style.color = 'var(--text-muted)')}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? '🙈' : '👁️'}
              </button>
            </div>
          </div>

          {/* Error message */}
          {error && (
            <div style={{
              background: 'hsla(350,89%,60%,0.1)',
              border: '1px solid var(--danger)',
              borderRadius: '8px',
              padding: '0.6rem 0.9rem',
              color: 'var(--danger)',
              fontSize: '0.83rem',
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}>
              ⚠️ {error}
            </div>
          )}

          {/* Submit Button */}
          <button
            id="login-submit"
            type="submit"
            disabled={loading}
            style={{
              marginTop: '0.5rem',
              background: loading
                ? 'var(--bg-card-hover)'
                : 'linear-gradient(135deg, hsl(217,91%,55%) 0%, hsl(217,91%,45%) 100%)',
              border: 'none',
              borderRadius: '10px',
              padding: '0.8rem 1rem',
              color: loading ? 'var(--text-muted)' : '#fff',
              fontSize: '0.95rem',
              fontWeight: 700,
              fontFamily: 'var(--font-display)',
              cursor: loading ? 'not-allowed' : 'pointer',
              transition: 'all 0.25s ease',
              letterSpacing: '0.01em',
              boxShadow: loading ? 'none' : '0 4px 20px hsla(217,91%,60%,0.35)',
            }}
            onMouseEnter={e => {
              if (!loading) {
                (e.currentTarget as HTMLButtonElement).style.transform = 'translateY(-1px)';
                (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 6px 24px hsla(217,91%,60%,0.5)';
              }
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLButtonElement).style.transform = 'translateY(0)';
              (e.currentTarget as HTMLButtonElement).style.boxShadow = loading ? 'none' : '0 4px 20px hsla(217,91%,60%,0.35)';
            }}
          >
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        {/* Footer note */}
        <p style={{
          marginTop: '1.75rem',
          textAlign: 'center',
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
          lineHeight: 1.6,
        }}>
          Authorised personnel only.<br />
          South Coast Railway, Visakhapatnam Division.
        </p>
      </div>
    </div>
  );
}
