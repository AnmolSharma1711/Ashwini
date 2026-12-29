import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Brand from '../components/Brand';
import Clinic from '../components/Clinic';

export default function Login() {
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { login } = useAuth();

  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const id = data.get('username').trim().toUpperCase();
      if (!/^PAT\d{4,}$/.test(id)) return setError('Enter a patient ID such as PAT0001.');
      const result = await login(id, data.get('password'));
      if (!result.success) return setError(result.error);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="signin">
    <section className="login-panel">
      <div className="login-sky"><Brand/><Clinic/></div>
      <form onSubmit={submit}>
        <div className="eyebrow">Patient portal</div>
        <h1>Welcome back</h1>
        <p>Sign in to view your health records.</p>
        {error && <div role="alert" className="notice error">{error}</div>}
        <label htmlFor="username">Patient ID</label>
        <div className="control"><UserRound/><input id="username" name="username" autoCapitalize="characters" spellCheck={false} enterKeyHint="next" placeholder="e.g. PAT0001" autoComplete="username" required/></div>
        <label htmlFor="password">Password</label>
        <div className="control"><LockKeyhole/><input id="password" name="password" enterKeyHint="go" placeholder="Enter your password" type={visible ? 'text' : 'password'} autoComplete="current-password" required/>
          <button type="button" className="icon-btn" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff/> : <Eye/>}</button>
        </div>
        <button className="action primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <ArrowRight/></button>
        <div className="auth-link">New to Ashwini? <Link to="/register">Create an account <ArrowUpRight size={16}/></Link></div>
      </form>
      <small>Need your patient ID? Ask the reception team.</small>
    </section>
  </main>;
}
