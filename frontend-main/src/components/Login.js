import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react';
import { login, PORTAL_CONFIG } from '../services/authService';
import Brand from './Brand';
import Clinic from './Clinic';

export default function Login() {
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await login(data.get('username').trim(), data.get('password'));
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (err) {
      setError(err.message || 'Sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="signin">
    <section className="login-panel">
      <Brand/>
      <form onSubmit={submit}>
        <div className="eyebrow">Reception portal</div>
        <h1>Welcome back</h1>
        <p>Sign in with your staff account to continue.</p>
        {error && <div role="alert" className="notice error">{error}</div>}
        <label htmlFor="username">Username</label>
        <div className="control"><UserRound/><input id="username" name="username" placeholder="Enter your username" autoComplete="username" required/></div>
        <label htmlFor="password">Password</label>
        <div className="control"><LockKeyhole/><input id="password" name="password" placeholder="Enter your password" type={visible ? 'text' : 'password'} autoComplete="current-password" required/>
          <button type="button" className="icon-btn" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff/> : <Eye/>}</button>
        </div>
        <button className="action primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <ArrowRight/></button>
        <div className="doctor-link">Are you a doctor? <a href={PORTAL_CONFIG.redirectUrl}>Open doctor portal <ArrowUpRight size={16}/></a></div>
      </form>
      <small>For reception staff, nurses and administrators</small>
    </section>
    <aside className="scene"><h2>Care starts at<br/>the front desk.</h2><Clinic/></aside>
  </main>;
}
