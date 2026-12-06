import React from 'react';

const LOGO_URL = 'https://journals.udom.ac.tz/public/site/logo_udom.png';

export default function AdminAccessScreen({
  status,
  userEmail = '',
  email = '',
  password = '',
  signingIn = false,
  message = '',
  onEmailChange,
  onPasswordChange,
  onSignIn,
  onSignOut
}) {
  if (status === 'loading') {
    return <main className="admin-login"><p className="admin-muted">Loading…</p></main>;
  }

  if (status === 'checking') {
    return <main className="admin-login"><p className="admin-muted">Checking access…</p></main>;
  }

  if (status === 'denied') {
    return (
      <main className="admin-login">
        <form onSubmit={(event) => { event.preventDefault(); onSignOut(); }}>
          <div className="admin-mark"><img src={LOGO_URL} alt="University of Dodoma official logo" /></div>
          <h1>No access</h1>
          <p>{userEmail} is not set up as a Stationery administrator.</p>
          <button className="admin-primary">Sign out</button>
          <a href="/">Back to shop</a>
        </form>
        {message && <div className="admin-toast">{message}</div>}
      </main>
    );
  }

  return (
    <main className="admin-login">
      <form onSubmit={onSignIn}>
        <div className="admin-mark"><img src={LOGO_URL} alt="University of Dodoma official logo" /></div>
        <p className="admin-kicker">STATIONERY / SECURE AREA</p>
        <h1>Admin sign in</h1>
        <p>Sign in with the administrator account created in Supabase.</p>
        <label>Email<input type="email" required autoComplete="username" value={email} onChange={(event) => onEmailChange(event.target.value)} /></label>
        <label>Password<input type="password" required autoComplete="current-password" value={password} onChange={(event) => onPasswordChange(event.target.value)} /></label>
        <button className="admin-primary" disabled={signingIn}>{signingIn ? 'Signing in…' : 'Sign in'}</button>
        <a href="/">Back to shop</a>
      </form>
      {message && <div className="admin-toast">{message}</div>}
    </main>
  );
}
