import React from 'react';
import {Navigate} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import ConsentModal from '../components/ConsentModal';

export default function PrivateRoute({children}) {
  const {isAuthenticated, loading, needsConsent, consentStatus, giveConsent, logout, checkAuth} = useAuth();
  if (loading) return <div className="empty" role="status">Checking your account…</div>;
  if (!isAuthenticated) return <Navigate to="/login" replace/>;
  if (!consentStatus) return <main className="empty card">
    <p>We couldn't verify your portal access.</p>
    <button className="action primary" onClick={checkAuth}>Retry</button>
    <button onClick={logout}>Sign out</button>
  </main>;
  if (needsConsent || !consentStatus.portal_consent_given) return <ConsentModal onAccept={giveConsent} onDecline={logout}/>;
  return children;
}
