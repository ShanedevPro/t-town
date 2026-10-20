import { useQuery } from 'convex/react';
import { makeFunctionReference } from 'convex/server';
import { useTranslation } from 'react-i18next';
import { isSimulatedAuthEnabled } from '../simulatedAuth';
import './starter-residents.css';

export const STARTER_SESSION_KEY = 'ttown-starter-session-v1';
export type Actor = { token: string; email: string; nickname: string; schoolId: string; schoolZh: string; schoolEn: string };
export type StarterActors = { generation: string; actors: Actor[] } | null;
const actorsQuery = makeFunctionReference<'query', Record<string, never>, StarterActors>('localStarterResidents:actors');
export function starterControlsEnabled() {
  return import.meta.env.DEV && isSimulatedAuthEnabled() &&
    ['127.0.0.1','localhost','[::1]'].includes(window.location.hostname) &&
    Boolean(import.meta.env.VITE_CONVEX_URL) &&
    ['127.0.0.1','localhost','[::1]'].includes(new URL(import.meta.env.VITE_CONVEX_URL!).hostname);
}
export function useStarterSession() {
  const data = useQuery(actorsQuery, starterControlsEnabled() ? {} : 'skip');
  if (!data) return null;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STARTER_SESSION_KEY) ?? 'null');
    if (!parsed || typeof parsed !== 'object') return null;
    const saved = parsed as { generation?: unknown; token?: unknown; email?: unknown };
    return saved.generation === data.generation ? data.actors.find(a => a.token === saved.token && a.email === saved.email) ?? null : null;
  } catch { return null; }
}
export default function StarterResidentSwitcher() {
  const data = useQuery(actorsQuery, starterControlsEnabled() ? {} : 'skip');
  const { i18n } = useTranslation();
  const en = !i18n.resolvedLanguage?.startsWith('zh');
  if (!data?.actors.length) return null;
  return <details className="starter-controls" data-testid="starter-resident-switcher">
    <summary>{en ? 'Test accounts' : '测试账号'}</summary>
    <label>{en ? 'Switch resident' : '切换居民'}
      <select defaultValue="" aria-label={en ? 'Switch resident' : '切换居民'} onChange={event => {
        const actor = data.actors.find(a => a.token === event.target.value);
        if (!actor) return;
        localStorage.setItem(STARTER_SESSION_KEY, JSON.stringify({ generation:data.generation,token:actor.token,email:actor.email }));
        window.location.reload();
      }}>
        <option value="" disabled>{en ? 'Choose an account' : '选择账号'}</option>
        {data.actors.map(a => <option key={a.token} value={a.token}>{a.nickname} · {en ? a.schoolEn : a.schoolZh}</option>)}
      </select>
    </label>
    <button type="button" onClick={() => { localStorage.removeItem(STARTER_SESSION_KEY); window.location.reload(); }}>
      {en ? 'Return to my account' : '返回自己的账号'}
    </button>
  </details>;
}
