import { useEffect, useState } from 'react';

const ALIYUN_WECHAT = 'wwwee135246';

export function PartnerBusinessContact({ en }: { en: boolean }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (state !== 'copied') return;
    const timer = window.setTimeout(() => setState('idle'), 2500);
    return () => window.clearTimeout(timer);
  }, [state]);
  const label = en ? 'Copy Alibaba Cloud WeChat ID' : '复制阿里云商务合作微信号';
  return (
    <div className="partner-business-contact">
      <span className="partner-business-name">
        <span>{en ? 'Alibaba Cloud business: ' : '阿里云商务合作：'}</span>
        <span>泡泡酸奶</span>
      </span>
      <span className="partner-business-text">
        <span>{en ? 'WeChat: ' : '微信号：'}</span>
        <strong>{ALIYUN_WECHAT}</strong>
      </span>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={(event) => {
          event.stopPropagation();
          void (async () => {
            try {
              await navigator.clipboard.writeText(ALIYUN_WECHAT);
              setState('copied');
            } catch {
              setState('failed');
            }
          })();
        }}
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {state === 'copied' ? (
            <path d="m5 12 4 4L19 6" />
          ) : (
            <>
              <rect x="8" y="8" width="12" height="12" rx="2" />
              <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
            </>
          )}
        </svg>
      </button>
      <span role="status" className="partner-business-status">
        {state === 'copied'
          ? en
            ? 'WeChat ID copied'
            : '微信号已复制'
          : state === 'failed'
            ? en
              ? 'Copy failed. Select the ID to copy manually.'
              : '复制失败，请选中微信号手动复制'
            : ''}
      </span>
    </div>
  );
}
