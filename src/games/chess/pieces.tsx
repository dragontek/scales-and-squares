import type { CSSProperties } from 'react'
import type { PieceRenderObject } from 'react-chessboard'

type PieceProps = {
  fill?: string
  square?: string
  svgStyle?: CSSProperties
}

const PIECE_STYLE: CSSProperties = {
  filter: 'drop-shadow(0 1.5px 1.2px rgba(0, 0, 0, 0.28))',
}

function PieceSvg({
  svgStyle,
  children,
}: {
  svgStyle?: CSSProperties
  children: React.ReactNode
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 45 45"
      width="100%"
      height="100%"
      style={{ ...PIECE_STYLE, ...svgStyle }}
    >
      <defs>
        <linearGradient id="classic-white-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="65%" stopColor="#f3f1e8" />
          <stop offset="100%" stopColor="#d7d3c6" />
        </linearGradient>
        <linearGradient id="classic-black-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#5c5955" />
          <stop offset="55%" stopColor="#353330" />
          <stop offset="100%" stopColor="#1e1c1a" />
        </linearGradient>
      </defs>
      {children}
    </svg>
  )
}

const WHITE_FILL = 'url(#classic-white-grad)'
const WHITE_STROKE = '#2c2a27'
const BLACK_FILL = 'url(#classic-black-grad)'
const BLACK_STROKE = '#1a1816'
const BLACK_ACCENT = '#b9b5ad'

export const classicPieces: PieceRenderObject = {
  wP: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <path
        d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
        fill={WHITE_FILL}
        stroke={WHITE_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </PieceSvg>
  ),

  bP: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <path
        d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
        fill={BLACK_FILL}
        stroke={BLACK_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M14 37.5h17"
        fill="none"
        stroke={BLACK_ACCENT}
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.6"
      />
    </PieceSvg>
  ),

  wR: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <g
        fill={WHITE_FILL}
        stroke={WHITE_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
        <path d="M34 14l-3 3H14l-3-3" />
        <path d="M31 17v12.5H14V17" />
        <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
        <path d="M11 14h23" fill="none" />
      </g>
    </PieceSvg>
  ),

  bR: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <g
        fill={BLACK_FILL}
        stroke={BLACK_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 39h27v-3H9v3zM12.5 32l1.5-2.5h17l1.5 2.5h-20zM12 36v-4h21v4H12z" />
        <path d="M14 29.5v-13h17v13H14z" />
        <path d="M14 16.5L11 14h23l-3 2.5H14zM11 14V9h4v2h5V9h5v2h5V9h4v5H11z" />
      </g>
      <g
        fill="none"
        stroke={BLACK_ACCENT}
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.7"
      >
        <path d="M12 35.5h21M13 31.5h19M14 29.5h17M14 16.5h17M11 14h23" />
      </g>
    </PieceSvg>
  ),

  wN: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <g
        fill={WHITE_FILL}
        stroke={WHITE_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
        <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
        <circle cx="9.5" cy="25.5" r="0.6" fill={WHITE_STROKE} />
        <ellipse
          cx="15"
          cy="15.7"
          rx="0.6"
          ry="1.4"
          transform="rotate(30 15 15.7)"
          fill={WHITE_STROKE}
        />
      </g>
    </PieceSvg>
  ),

  bN: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <g
        fill={BLACK_FILL}
        stroke={BLACK_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
        <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
      </g>
      <circle cx="9.5" cy="25.5" r="0.6" fill={BLACK_ACCENT} />
      <ellipse
        cx="15"
        cy="15.7"
        rx="0.6"
        ry="1.4"
        transform="rotate(30 15 15.7)"
        fill={BLACK_ACCENT}
      />
      <path
        d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z"
        fill={BLACK_ACCENT}
        opacity="0.45"
      />
    </PieceSvg>
  ),

  wB: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <g
        fill={WHITE_FILL}
        stroke={WHITE_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
        <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
        <circle cx="22.5" cy="8" r="2.5" />
        <path
          d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5"
          fill="none"
          strokeLinejoin="miter"
        />
      </g>
    </PieceSvg>
  ),

  bB: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <g
        fill={BLACK_FILL}
        stroke={BLACK_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
        <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
        <circle cx="22.5" cy="8" r="2.5" />
      </g>
      <path
        d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5"
        fill="none"
        stroke={BLACK_ACCENT}
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.85"
      />
    </PieceSvg>
  ),

  wQ: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <g
        fill={WHITE_FILL}
        stroke={WHITE_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="6" cy="12" r="2.4" />
        <circle cx="14" cy="9" r="2.4" />
        <circle cx="22.5" cy="8" r="2.4" />
        <circle cx="31" cy="9" r="2.4" />
        <circle cx="39" cy="12" r="2.4" />
        <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
        <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
        <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" />
      </g>
    </PieceSvg>
  ),

  bQ: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <g
        fill={BLACK_FILL}
        stroke={BLACK_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="6" cy="12" r="2.4" />
        <circle cx="14" cy="9" r="2.4" />
        <circle cx="22.5" cy="8" r="2.4" />
        <circle cx="31" cy="9" r="2.4" />
        <circle cx="39" cy="12" r="2.4" />
        <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
        <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
      </g>
      <g
        fill="none"
        stroke={BLACK_ACCENT}
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.75"
      >
        <path d="M11 38.5a35 35 1 0 0 23 0" />
        <path d="M11 29a35 35 1 0 1 23 0M12.5 31.5h20M11.5 34.5a35 35 1 0 0 22 0" />
      </g>
    </PieceSvg>
  ),

  wK: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <g
        fill={WHITE_FILL}
        stroke={WHITE_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M22.5 11.63V6M20 8h5" fill="none" />
        <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
        <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
        <path
          d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0"
          fill="none"
        />
      </g>
    </PieceSvg>
  ),

  bK: (props?: PieceProps) => (
    <PieceSvg svgStyle={props?.svgStyle}>
      <g
        fill={BLACK_FILL}
        stroke={BLACK_STROKE}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M22.5 11.63V6M20 8h5" fill="none" stroke={BLACK_STROKE} strokeWidth="1.8" />
        <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
        <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
      </g>
      <g
        fill="none"
        stroke={BLACK_ACCENT}
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.75"
      >
        <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" />
      </g>
    </PieceSvg>
  ),
}
