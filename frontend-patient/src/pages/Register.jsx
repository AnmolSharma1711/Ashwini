import React, {useState} from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import api from '../api/axiosInstance';
import Brand from '../components/Brand';

export default function Register() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (values.password !== values.password_confirm) return setError('Passwords do not match.');
    setBusy(true);
    setError('');
    try {
      const {data} = await api.post('/api/patient-portal/register/', values);
      localStorage.setItem('accessToken',data.access);
      localStorage.setItem('refreshToken',data.refresh);
      window.location.replace('/dashboard');
    } catch (err) {
      const data = err.response?.data;
      setError(data?.error || (data && typeof data === 'object' && Object.entries(data).map(([field,value]) =>
        field.replaceAll('_',' ') + ': ' + value).join(' ')) || 'Registration failed. Please try again.');
      setBusy(false);
    }
  }
  return <main className="registration card">
    <Brand/>
    <h1>Create a patient account</h1>
    <p>After registration, use the patient ID on your dashboard to sign in.</p>
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>First name<input name="first_name" required autoComplete="given-name"/></label>
        <label>Last name<input name="last_name" required autoComplete="family-name"/></label>
        <label>Age<input type="number" name="age" min="1" max="150" required/></label>
        <label>Gender<select required name="gender" defaultValue="">
          <option value="" disabled>Select</option><option>Female</option><option>Male</option><option>Other</option>
        </select></label>
        <label>Username<input required name="username" autoComplete="username"/></label>
        <label>Email<input type="email" required name="email" autoComplete="email"/></label>
        <label>Password<input type="password" required name="password" minLength={8} autoComplete="new-password" placeholder="At least 8 characters"/></label>
        <label>Confirm password<input type="password" required name="password_confirm" minLength={8} autoComplete="new-password"/></label>
        <label>Phone (optional)<input name="phone" type="tel" autoComplete="tel"/></label>
        <label>Address (optional)<input name="address" autoComplete="street-address"/></label>
      </fieldset>
      {error && <div role="alert" className="notice error">{error}</div>}
      <button className="action primary" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}<ArrowRight/></button>
      <div className="auth-link">Already registered? <Link to="/login">Sign in</Link></div>
    </form>
  </main>;
}
