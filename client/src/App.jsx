import React, { useEffect, useState, useCallback } from 'react';
import { isDemo, api, listDemoEvents, registerDemo, cancelDemo, demoRegisteredIds } from './api.js';

const STATUS_LABEL = { open: 'Open', full: 'Full', deadline_passed: 'Deadline passed', event_over: 'Event over', cancelled: 'Cancelled' };
const fmt = (d) => new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

function Seats({ e }) {
  const pct = Math.min(100, Math.round((e.registered_count / e.max_capacity) * 100));
  return (<>
    <div className="seatbar"><div style={{ width: `${pct}%` }} /></div>
    <span className="seats">{e.registered_count}/{e.max_capacity} registered - {e.available_seats} seats left</span>
  </>);
}

function EventCard({ e, children }) {
  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
        <h3>{e.title}</h3>
        <span className={`badge ${e.registration_status}`}>{STATUS_LABEL[e.registration_status] || e.registration_status}</span>
      </div>
      <span className="badge cat">{e.category}</span>
      <p className="desc">{e.description}</p>
      <div className="meta">
        <span>Venue: <b>{e.venue}</b></span>
        <span>Date: <b>{fmt(e.event_date)}</b></span>
        <span>Register by: <b>{fmt(e.registration_deadline)}</b></span>
      </div>
      <Seats e={e} />
      <div className="actions">{children}</div>
    </div>
  );
}

function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(ev) {
    ev.preventDefault(); setBusy(true); setErr('');
    try {
      const data = mode === 'login'
        ? await api.login(form.email, form.password)
        : await api.register(form.name, form.email, form.password);
      onAuth(data);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const set = (k) => (ev) => setForm({ ...form, [k]: ev.target.value });
  return (
    <div className="authbox">
      <h2>{mode === 'login' ? 'Log in' : 'Create a student account'}</h2>
      <form onSubmit={submit}>
        {mode === 'register' && <input placeholder="Full name" value={form.name} onChange={set('name')} required />}
        <input type="email" placeholder="Email" value={form.email} onChange={set('email')} required />
        <input type="password" placeholder="Password (min 8 chars)" value={form.password} onChange={set('password')} required minLength={8} />
        {err && <p className="error">{err}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Please wait...' : mode === 'login' ? 'Log in' : 'Register'}</button>
      </form>
      <button className="ghost" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>
        {mode === 'login' ? 'New here? Register as a student' : 'Have an account? Log in'}
      </button>
    </div>
  );
}

function CreateEvent({ token, onCreated }) {
  const empty = { title: '', description: '', category: '', venue: '', event_date: '', registration_deadline: '', max_capacity: '' };
  const [form, setForm] = useState(empty);
  const [msg, setMsg] = useState('');
  const set = (k) => (ev) => setForm({ ...form, [k]: ev.target.value });
  async function submit(ev) {
    ev.preventDefault(); setMsg('');
    try {
      await api.createEvent(token, { ...form, max_capacity: Number(form.max_capacity) });
      setForm(empty); setMsg('Event created.'); onCreated();
    } catch (e) { setMsg(e.message); }
  }
  return (
    <form className="panel" onSubmit={submit}>
      <h3>Create event</h3>
      <input placeholder="Title" value={form.title} onChange={set('title')} required />
      <textarea placeholder="Description" value={form.description} onChange={set('description')} rows={2} />
      <input placeholder="Category (e.g. Technology)" value={form.category} onChange={set('category')} />
      <input placeholder="Venue" value={form.venue} onChange={set('venue')} required />
      <label>Event date & time<input type="datetime-local" value={form.event_date} onChange={set('event_date')} required /></label>
      <label>Registration deadline<input type="datetime-local" value={form.registration_deadline} onChange={set('registration_deadline')} required /></label>
      <input type="number" min="1" placeholder="Max capacity" value={form.max_capacity} onChange={set('max_capacity')} required />
      {msg && <p className="error">{msg}</p>}
      <button className="primary">Create event</button>
    </form>
  );
}

function Attendees({ token, event }) {
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const load = useCallback(async (query) => {
    try { setData(await api.eventRegistrations(token, event.id, query)); } catch (e) { setData({ error: e.message }); }
  }, [token, event.id]);
  useEffect(() => { load(''); }, [load]);
  if (!data) return <div className="panel">Loading attendees...</div>;
  if (data.error) return <div className="panel error">{data.error}</div>;
  return (
    <div className="panel">
      <h3>Attendees - {event.title}</h3>
      <p className="seats">{data.total_registrations} registered - {data.available_seats} seats left - status: {STATUS_LABEL[data.registration_status]}</p>
      <input type="search" placeholder="Search by name or email..." value={q}
        onChange={(e) => { setQ(e.target.value); load(e.target.value); }} />
      <table className="atable">
        <thead><tr><th>#</th><th>Name</th><th>Email</th><th>Registered at</th></tr></thead>
        <tbody>
          {data.attendees.map((a, i) => (
            <tr key={a.id}><td>{i + 1}</td><td>{a.name}</td><td>{a.email}</td><td>{fmt(a.registered_at)}</td></tr>
          ))}
          {data.attendees.length === 0 && <tr><td colSpan={4}>No registrations yet.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function OrganizerView({ token, user, toast }) {
  const [events, setEvents] = useState([]);
  const [selected, setSelected] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const load = useCallback(async () => {
    const data = await api.listEvents({ when: 'all' });
    setEvents(user.role === 'admin' ? data.events : data.events.filter((e) => e.organizer_id === user.id));
  }, [user]);
  useEffect(() => { load().catch((e) => toast(e.message)); }, [load, toast]);

  async function cancelEvent(id) {
    try { await api.cancelEvent(token, id); toast('Event cancelled.'); await load(); }
    catch (e) { toast(e.message); }
  }
  return (<>
    <div className="controls">
      <button className="primary" onClick={() => setShowCreate(!showCreate)}>{showCreate ? 'Close form' : 'Create event'}</button>
      {selected && <button className="ghost" onClick={() => setSelected(null)}>Back to my events</button>}
    </div>
    {showCreate && <CreateEvent token={token} onCreated={() => { setShowCreate(false); load(); }} />}
    {selected ? <Attendees token={token} event={selected} /> : (
      <div className="grid">
        {events.map((e) => (
          <EventCard key={e.id} e={e}>
            <button className="primary" onClick={() => setSelected(e)}>Attendees</button>
            {e.status !== 'cancelled' && <button className="ghost" onClick={() => cancelEvent(e.id)}>Cancel event</button>}
          </EventCard>
        ))}
        {events.length === 0 && <div className="empty">No events yet. Create your first one.</div>}
      </div>
    )}
  </>);
}

function AdminOrganizers({ token, toast }) {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const set = (k) => (ev) => setForm({ ...form, [k]: ev.target.value });
  async function submit(ev) {
    ev.preventDefault();
    try { await api.createOrganizer(token, form.name, form.email, form.password); toast('Organizer account created.'); setForm({ name: '', email: '', password: '' }); }
    catch (e) { toast(e.message); }
  }
  return (
    <form className="panel" onSubmit={submit}>
      <h3>Add an organizer (admin)</h3>
      <input placeholder="Name" value={form.name} onChange={set('name')} required />
      <input type="email" placeholder="Email" value={form.email} onChange={set('email')} required />
      <input type="password" placeholder="Password (min 8 chars)" value={form.password} onChange={set('password')} required minLength={8} />
      <button className="primary">Create organizer</button>
    </form>
  );
}

function StudentLive({ token, toast }) {
  const [events, setEvents] = useState([]);
  const [mine, setMine] = useState([]);
  const [tab, setTab] = useState('browse');
  const [when, setWhen] = useState('upcoming');
  const [q, setQ] = useState('');
  const load = useCallback(async () => {
    const [ev, my] = await Promise.all([api.listEvents({ when, q }), api.myRegistrations(token)]);
    setEvents(ev.events); setMine(my.registrations);
  }, [when, q, token]);
  useEffect(() => { const t = setTimeout(() => load().catch((e) => toast(e.message)), 200); return () => clearTimeout(t); }, [load, toast]);
  const myEventIds = mine.filter((r) => r.status === 'registered').map((r) => r.event.id);

  async function register(id) {
    try { await api.registerForEvent(token, id); toast('Registered.'); await load(); } catch (e) { toast(e.message); }
  }
  async function cancel(regId) {
    try { await api.cancelRegistration(token, regId); toast('Registration cancelled.'); await load(); } catch (e) { toast(e.message); }
  }
  return (<>
    <div className="controls">
      <div className="tabs">
        <button className={tab === 'browse' ? 'active' : ''} onClick={() => setTab('browse')}>Browse events</button>
        <button className={tab === 'mine' ? 'active' : ''} onClick={() => setTab('mine')}>My registrations ({mine.filter((r) => r.status === 'registered').length})</button>
      </div>
    </div>
    {tab === 'browse' ? (<>
      <div className="controls">
        <input type="search" placeholder="Search events by title or category..." value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="tabs">{[['upcoming', 'Upcoming'], ['past', 'Past'], ['all', 'All']].map(([k, l]) => (
          <button key={k} className={when === k ? 'active' : ''} onClick={() => setWhen(k)}>{l}</button>))}</div>
      </div>
      <div className="grid">
        {events.map((e) => (
          <EventCard key={e.id} e={e}>
            {myEventIds.includes(e.id)
              ? <span className="badge open">Registered</span>
              : <button className="primary" disabled={e.registration_status !== 'open'} onClick={() => register(e.id)}>
                  {e.registration_status === 'open' ? 'Register' : STATUS_LABEL[e.registration_status]}</button>}
          </EventCard>))}
        {events.length === 0 && <div className="empty">No events found.</div>}
      </div>
    </>) : (
      <div className="grid">
        {mine.map((r) => (
          <div className="card" key={r.id}>
            <h3>{r.event.title}</h3>
            <div className="meta">
              <span>Venue: <b>{r.event.venue}</b></span>
              <span>Date: <b>{fmt(r.event.event_date)}</b></span>
              <span>Status: <b>{r.status}{r.event.status === 'cancelled' ? ' (event cancelled)' : ''}</b></span>
            </div>
            <div className="actions">
              {r.status === 'registered' && <button className="ghost" onClick={() => cancel(r.id)}>Cancel registration</button>}
            </div>
          </div>))}
        {mine.length === 0 && <div className="empty">No registrations yet.</div>}
      </div>
    )}
  </>);
}

function DemoApp({ toast }) {
  const [events, setEvents] = useState([]);
  const [when, setWhen] = useState('upcoming');
  const [q, setQ] = useState('');
  const [registered, setRegistered] = useState([]);
  const load = useCallback(async () => {
    setEvents(await listDemoEvents({ when, q }));
    setRegistered(demoRegisteredIds());
  }, [when, q]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  async function onRegister(id) {
    try { await registerDemo(id); setRegistered(demoRegisteredIds()); toast('Registered (demo - saved in this browser only)'); await load(); }
    catch (e) { toast(e.message); }
  }
  async function onCancel(id) { await cancelDemo(id); setRegistered(demoRegisteredIds()); toast('Registration cancelled (demo)'); await load(); }
  return (<>
    <div className="controls">
      <input type="search" placeholder="Search events by title or category..." value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="tabs">{[['upcoming', 'Upcoming'], ['past', 'Past'], ['all', 'All']].map(([k, l]) => (
        <button key={k} className={when === k ? 'active' : ''} onClick={() => setWhen(k)}>{l}</button>))}</div>
    </div>
    <div className="grid">
      {events.map((e) => (
        <EventCard key={e.id} e={e}>
          {registered.includes(e.id)
            ? <button className="ghost" onClick={() => onCancel(e.id)}>Cancel my registration</button>
            : <button className="primary" disabled={e.registration_status !== 'open'} onClick={() => onRegister(e.id)}>
                {e.registration_status === 'open' ? 'Register' : STATUS_LABEL[e.registration_status]}</button>}
        </EventCard>))}
      {events.length === 0 && <div className="empty">No events found.</div>}
    </div>
  </>);
}

export default function App() {
  const [auth, setAuth] = useState(() => {
    if (isDemo) return null;
    try { return JSON.parse(localStorage.getItem('auth') || 'null'); } catch { return null; }
  });
  const [toast, setToast] = useState('');
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3000); return () => clearTimeout(t); }, [toast]);
  function onAuth(data) { localStorage.setItem('auth', JSON.stringify(data)); setAuth(data); }
  function logout() { localStorage.removeItem('auth'); setAuth(null); }
  const user = auth?.user;
  return (<>
    <header className="topbar"><div className="inner">
      <h1>Campus Events</h1>
      <p>College Event &amp; Registration Management System{user ? ` - ${user.name} (${user.role})` : ''}</p>
    </div></header>
    <div className="app">
      {isDemo && (
        <div className="demo-banner">
          Demo preview with sample data. Registration here is saved only in this browser.
          The full backend (login, roles, real database) is in this repository's <code>server/</code> folder.
        </div>)}
      {!isDemo && user && <div className="controls"><button className="ghost" onClick={logout}>Log out</button></div>}
      {isDemo ? <DemoApp toast={setToast} />
        : !user ? <AuthScreen onAuth={onAuth} />
        : user.role === 'student' ? <StudentLive token={auth.token} toast={setToast} />
        : (<>
            <OrganizerView token={auth.token} user={user} toast={setToast} />
            {user.role === 'admin' && <AdminOrganizers token={auth.token} toast={setToast} />}
          </>)}
      <footer>College Event &amp; Registration Management System - Assignment 3</footer>
    </div>
    {toast && <div className="toast">{toast}</div>}
  </>);
}
