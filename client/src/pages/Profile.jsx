import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken, getUser, saveSession } from '../api';

const input = { display: 'block', width: '100%', padding: 8, marginBottom: 10, boxSizing: 'border-box' };
const readOnly = { ...input, background: '#f0f0f0', color: '#555' };

export default function Profile() {
  const [profile, setProfile] = useState(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const data = await api('/profile');
        setProfile(data);
        setName(data.name || '');
        setPhone(data.phone || '');
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!name.trim()) return setError('Name is required');

    setSaving(true);
    try {
      const updated = await api('/profile', { method: 'PUT', body: { name, phone } });
      setProfile(updated);
      setName(updated.name || '');
      setPhone(updated.phone || '');
      // Keep the saved login in step so the dashboard shows the new name
      const current = getUser();
      if (current) saveSession(getToken(), { ...current, name: updated.name });
      setMessage('Profile updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ maxWidth: 500, margin: '40px auto', padding: 16 }}>
      <p><Link to="/dashboard">&larr; Back to dashboard</Link></p>
      <h2>My profile</h2>

      {loading && <p>Loading... (the server may take up to 50 seconds to wake up)</p>}
      {message && <p style={{ color: 'green' }}>{message}</p>}
      {error && <p style={{ color: 'crimson' }}>{error}</p>}

      {profile && (
        <form onSubmit={handleSubmit}>
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} style={input} required />
          </label>
          <label>
            Phone
            <input value={phone} onChange={(e) => setPhone(e.target.value)} style={input} />
          </label>
          <label>
            Email (cannot be changed)
            <input value={profile.email} style={readOnly} readOnly />
          </label>
          <label>
            Role (cannot be changed)
            <input value={profile.role} style={readOnly} readOnly />
          </label>
          <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</button>
        </form>
      )}
    </div>
  );
}