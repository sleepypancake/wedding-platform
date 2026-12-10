// Рисованная заглушка вместо скриншота карты (ADR-05): стороннее содержимое карт и настоящее
// место в репозиторий не переносятся. Цвета — из значений сайта.
export function MapPlaceholder() {
  return (
    <svg
      className="map-art"
      viewBox="0 0 1106 672"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="1106" height="672" fill="var(--c-page)" />
      <path
        d="M0 470C180 430 300 520 470 500C640 480 760 560 1106 520V672H0Z"
        fill="var(--c-hairline)"
        opacity="0.7"
      />
      <g fill="none" stroke="var(--c-border)" strokeWidth="10" strokeLinecap="round">
        <path d="M-20 140C200 120 380 210 560 180S900 90 1130 150" />
        <path d="M300 -20C330 160 280 300 360 460" />
        <path d="M760 -20C740 140 800 260 740 420S760 600 780 700" />
      </g>
      <g fill="none" stroke="var(--c-hairline)" strokeWidth="5" strokeLinecap="round">
        <path d="M0 300C220 320 420 280 620 330S930 360 1106 310" />
        <path d="M520 0C560 120 500 260 560 360" />
        <path d="M980 0C960 140 1010 230 960 330" />
      </g>
      <g transform="translate(553 250)">
        <path
          d="M0 118C-46 70-70 38-70-8A70 70 0 0 1 70-8C70 38 46 70 0 118Z"
          fill="var(--c-italic)"
        />
        <circle cy="-8" r="26" fill="var(--c-map)" />
      </g>
    </svg>
  );
}
