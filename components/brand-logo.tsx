import s from './brand-logo.module.css';

export function BrandMark() {
  return (
    <svg className={s.mark} viewBox="0 0 32 32" aria-hidden="true">
      <path
        fill="currentColor"
        d="M2 7 10 2.38V16.8L16 20.26 30 12.18V21.42L16 29.5 2 21.42Z"
      />
      <path className={s.accent} d="M14 7 22 2.38V11.62L14 16.24Z" />
    </svg>
  );
}

export function BrandLogo({ name }: { name: string }) {
  return (
    <>
      <BrandMark />
      {name === 'LinkInfra' ? (
        // 原稿宽 520，左侧 112 留给图标。窄屏可单独隐藏字标。
        <svg className={s.wordmark} viewBox="112 0 408 112" aria-hidden="true">
          <g transform="translate(136 24)" fill="currentColor">
            <path
              fillRule="evenodd"
              transform="translate(0 0)"
              d="M0 0H14V54H45V66H0Z"
            />
            <path
              fillRule="evenodd"
              transform="translate(52 0)"
              d="M0 16H13.5V66H0ZM0 0L13.5 -7.794V3.5L0 11.294Z"
            />
            <path
              fillRule="evenodd"
              transform="translate(75 0)"
              d="M0 16H13V23.2C16.1 17.9 21 14.9 28.2 14.9C39.2 14.9 46 22.1 46 34.2V66H32.5V36.5C32.5 29.9 29.2 26.3 23.4 26.3C17.6 26.3 13.5 30.5 13.5 37.4V66H0Z"
            />
            <path
              fillRule="evenodd"
              transform="translate(130 0)"
              d="M0 0H13.5V37.2L31.1 16H47.5L28 38L48.1 66H31.9L18.6 47L13.5 52.6V66H0Z"
            />
            <path
              fillRule="evenodd"
              transform="translate(183 0)"
              d="M0 0H14V66H0Z"
            />
            <path
              fillRule="evenodd"
              transform="translate(207 0)"
              d="M0 16H13V23.2C16.1 17.9 21 14.9 28.2 14.9C39.2 14.9 46 22.1 46 34.2V66H32.5V36.5C32.5 29.9 29.2 26.3 23.4 26.3C17.6 26.3 13.5 30.5 13.5 37.4V66H0Z"
            />
            <path
              fillRule="evenodd"
              transform="translate(260 0)"
              d="M7.8 66V26.8H0V16H7.8V13.7C7.8 2.3 14.4 -3.1 25.1 -3.1H33.5V7.5H27.8Q21.3 7.5 21.3 14V16H33V26.8H21.3V66Z"
            />
            <path
              fillRule="evenodd"
              transform="translate(301 0)"
              d="M0 16H13V24.6C15.8 17.6 21.5 14.3 29 15.5V27.9C19 26.8 13.5 31.3 13.5 41V66H0Z"
            />
            <path
              fillRule="evenodd"
              transform="translate(334 0)"
              d="M1.7 30.6C3.1 20.7 11.8 14.9 24.1 14.9C37.9 14.9 46 21.1 46 33.5V66H33V59.3C30 64.6 24.2 67.1 17 67.1C6.8 67.1 0 61.5 0 52.1C0 42.5 6.4 37.8 18.9 36.5L32.8 35V33.1C32.8 27.8 29.6 25.1 23.8 25.1C18.7 25.1 15.7 27.2 14.9 31.1ZM32.8 43.5L21.6 44.8C15.7 45.5 13.2 47.4 13.2 51.2C13.2 55 16.1 57.2 21 57.2C27.6 57.2 32.8 52.9 32.8 46.6Z"
            />
          </g>
        </svg>
      ) : (
        <span className={s.customName}>{name}</span>
      )}
    </>
  );
}
