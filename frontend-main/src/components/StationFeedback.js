import React from 'react';
import {X} from 'lucide-react';

export function stamp(value) {
  return new Date(value).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
}

export function Notice({message, dismiss}) {
  if (!message) return null;
  return <div className={'notice '+(message.error ? 'error' : '')} role={message.error ? 'alert' : 'status'}>
    {message.text}
    {dismiss && <button type="button" className="icon-btn" aria-label="Dismiss" onClick={dismiss}><X/></button>}
  </div>;
}
