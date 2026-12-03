import React, { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import {
  customerPromptAllowed, customerUpdatesOn, declineCustomerPrompt, disableCustomerUpdates, enableCustomerUpdates, isFirebaseConfigured
} from './lib/pushNotifications.js';

// Optional "tell me when my order changes" prompt. It never asks the browser for permission by itself:
// only the button below does. Someone who says "No thanks" or blocks notifications is not asked again.
export default function OrderUpdates({ reference, phone }) {
  const [state, setState] = useState('checking'); // checking | hidden | offer | on | busy
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!reference) return setState('hidden');
      if (customerUpdatesOn(reference)) return setState('on');
      if (!customerPromptAllowed()) return setState('hidden');
      const configured = await isFirebaseConfigured();
      if (!cancelled) setState(configured ? 'offer' : 'hidden');
    })();
    return () => { cancelled = true; };
  }, [reference]);

  async function turnOn() {
    setState('busy'); setMessage('');
    try {
      await enableCustomerUpdates({ reference, phone });
      setState('on');
    } catch (error) {
      setMessage(error.message || 'Could not turn on updates.');
      setState(customerPromptAllowed() ? 'offer' : 'hidden');
    }
  }
  async function turnOff() {
    setState('busy'); setMessage('');
    try { await disableCustomerUpdates({ reference, phone }); setState('offer'); }
    catch (error) { setMessage(error.message || 'Could not turn off updates.'); setState('on'); }
  }
  function noThanks() { declineCustomerPrompt(); setState('hidden'); }

  if (state === 'checking' || state === 'hidden') return message ? <p className="form-hint" role="alert">{message}</p> : null;
  return (
    <div className="order-updates" role="group" aria-label="Order updates">
      {state === 'on' ? (
        <>
          <p><Bell size={15} /> You will get a notification on this device when your order changes.</p>
          <button type="button" className="text-link" onClick={turnOff}>Turn off updates</button>
        </>
      ) : (
        <>
          <p><Bell size={15} /> Get a notification on this device when your order is printed or ready to collect?</p>
          <div className="order-updates-actions">
            <button type="button" className="button button-light" onClick={turnOn} disabled={state === 'busy'}>{state === 'busy' ? 'Please wait…' : 'Notify me'}</button>
            <button type="button" className="text-link" onClick={noThanks} disabled={state === 'busy'}>No thanks</button>
          </div>
        </>
      )}
      {message && <p className="form-hint" role="alert">{message}</p>}
    </div>
  );
}
