'use client';

import { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { z } from 'zod';
import { voiceCatalogItem, voiceGrant, type VoiceCatalogItem } from '../../src/ideas/model';
import { requestProject, redirectProjectAccess } from '../projects/client';
import { Button } from './primitives';

export function VoicePreviews() {
  const [catalog, setCatalog] = useState<VoiceCatalogItem[]>(), [loading, setLoading] = useState(true);
  const [error, setError] = useState(''), [busy, setBusy] = useState(''), [sample, setSample] = useState<{ url: string; label: string } | null>(null);
  const objectUrl = useRef<string | null>(null), controller = useRef<AbortController | null>(null), mounted = useRef(false);
  async function load() {
    setLoading(true); setError('');
    try {
      const { data } = await requestProject('/api/voices', z.object({ data: z.array(voiceCatalogItem).length(2) }));
      if (mounted.current) setCatalog(data);
    } catch (cause) { if (mounted.current && !redirectProjectAccess(cause)) setError('Voice catalog is unavailable. Your voice preference can still be saved.'); }
    finally { if (mounted.current) setLoading(false); }
  }
  useEffect(() => {
    mounted.current = true; void load();
    return () => { mounted.current = false; controller.current?.abort(); if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); };
  }, []);
  async function preview(voice: VoiceCatalogItem) {
    if (!voice.available || !voice.sampleAssetId || controller.current) return;
    const abort = new AbortController(); controller.current = abort;
    setBusy(voice.preset); setError(''); setSample(null);
    if (objectUrl.current) { URL.revokeObjectURL(objectUrl.current); objectUrl.current = null; }
    try {
      const { data } = await requestProject(`/api/assets/${encodeURIComponent(voice.sampleAssetId)}/access`, z.object({ data: voiceGrant }), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ purpose: 'preview' }), signal: abort.signal
      });
      if (!/^\/media\/[A-Za-z0-9_-]{43}$/.test(data.url) || data.bytes > 2 * 1024 * 1024) throw Error();
      const response = await fetch(data.url, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]) });
      if (!response.ok || response.headers.get('content-type') !== 'audio/mpeg') throw Error();
      const blob = await response.blob();
      if (blob.size !== data.bytes || abort.signal.aborted || !mounted.current) throw Error();
      objectUrl.current = URL.createObjectURL(blob); setSample({ url: objectUrl.current, label: voice.label });
    } catch (cause) { if (mounted.current && !abort.signal.aborted && !redirectProjectAccess(cause)) setError('This voice sample could not be played. Try loading it again.'); }
    finally { if (controller.current === abort) controller.current = null; if (mounted.current) setBusy(''); }
  }
  return <section className="voice-preview-panel" aria-label="Voice previews">
    {loading && <p role="status">Loading voice samples…</p>}
    {catalog?.map(voice => <div className="voice-preview-item" key={voice.preset}><strong>{voice.label}</strong>
      <Button variant="secondary" disabled={!voice.available || !!busy} onClick={() => void preview(voice)}><Play size={15} aria-hidden="true" /> {busy === voice.preset ? 'Loading…' : 'Preview voice'}</Button>
      {!voice.available && <small>{voice.unavailableReason}</small>}</div>)}
    {sample && <audio controls autoPlay preload="metadata" src={sample.url} aria-label={`${sample.label} sample`} onError={() => setError('This voice sample could not be played. Try loading it again.')} />}
    {error && <div><p role="alert">{error}</p><Button variant="quiet" disabled={loading} onClick={() => void load()}>Refresh voices</Button></div>}
    <small>Playback uses approved recordings and does not spend speech credits.</small>
  </section>;
}
