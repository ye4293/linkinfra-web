'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

type Turnstile = {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (value: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    }
  ): string;
  remove(id: string): void;
};

export function useTurnstile(active: boolean) {
  const container = useRef<HTMLDivElement>(null);
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [token, setToken] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    fetch('/api/public/option', {
      cache: 'no-store',
      signal: controller.signal
    })
      .then((response) => response.json())
      .then(({ success, data }) => {
        if (
          !success ||
          !data ||
          (data.turnstile_check && !data.turnstile_site_key)
        ) {
          throw new Error('Verification settings unavailable');
        }
        if (!controller.signal.aborted)
          setSiteKey(data.turnstile_check ? data.turnstile_site_key : '');
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      setSiteKey(null);
      setToken('');
      setFailed(false);
    };
  }, [active]);

  useEffect(() => {
    if (!active || !siteKey || !container.current || !loaded) return;
    const turnstile = (window as Window & { turnstile?: Turnstile }).turnstile;
    if (!turnstile) {
      setFailed(true);
      return;
    }
    let cancelled = false;
    const id = turnstile.render(container.current, {
      sitekey: siteKey,
      callback: (value) => {
        if (!cancelled) setToken(value);
      },
      'expired-callback': () => {
        if (!cancelled) setToken('');
      },
      'error-callback': () => {
        if (!cancelled) setFailed(true);
      }
    });
    return () => {
      cancelled = true;
      turnstile.remove(id);
    };
  }, [active, siteKey, loaded, attempt]);

  function consume(): Record<string, string> {
    if (!active || !token) return {};
    setToken('');
    setAttempt((previous) => previous + 1);
    return { 'X-Turnstile-Token': token };
  }

  const widget = !active ? null : failed ? (
    <div role="alert" className="text-sm text-destructive">
      Verification unavailable.{' '}
      <button
        type="button"
        className="underline"
        onClick={() => window.location.reload()}
      >
        Reload
      </button>
    </div>
  ) : siteKey ? (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
      <div ref={container} />
    </>
  ) : null;

  return {
    ready: !active || (!failed && (siteKey === '' || Boolean(token))),
    consume,
    widget
  };
}
