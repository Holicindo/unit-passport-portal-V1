'use client';

import React from 'react';

interface HolicLoaderProps {
  message?: string;
  size?: number;
  fullScreen?: boolean;
}

export function HolicLoader({ message = 'Memuat data...', size = 64, fullScreen = false }: HolicLoaderProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '16px',
        padding: '48px 24px',
        minHeight: fullScreen ? '70vh' : '260px',
        width: '100%',
      }}
    >
      <style>{`
        @keyframes holicPulse {
          0%, 100% {
            transform: scale(1);
            filter: drop-shadow(0 0 8px rgba(46, 91, 255, 0.35));
          }
          50% {
            transform: scale(1.07);
            filter: drop-shadow(0 0 18px rgba(56, 189, 248, 0.75));
          }
        }
        @keyframes holicDraw {
          0% {
            stroke-dashoffset: 320;
            opacity: 0.4;
          }
          50% {
            stroke-dashoffset: 0;
            opacity: 1;
          }
          100% {
            stroke-dashoffset: -320;
            opacity: 0.4;
          }
        }
      `}</style>

      <div
        style={{
          animation: 'holicPulse 2s ease-in-out infinite',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <svg
          width={size}
          height={size}
          viewBox="0 0 140 120"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="5"
          strokeLinecap="square"
          strokeLinejoin="miter"
          xmlns="http://www.w3.org/2000/svg"
          style={{
            strokeDasharray: 320,
            animation: 'holicDraw 2.4s ease-in-out infinite',
          }}
        >
          <polygon points="60,5 10,95 20,110 60,110" />
          <line x1="70" y1="15" x2="70" y2="110" />
          <polyline points="70,15 110,90 100,110 70,110" />
          <polyline points="80,110 80,55 125,45" />
          <polyline points="90,110 90,85 135,75" />
        </svg>
      </div>

      {message && (
        <span
          style={{
            fontSize: '0.85rem',
            fontWeight: 700,
            color: '#94a3b8',
            letterSpacing: '0.04em',
          }}
        >
          {message}
        </span>
      )}
    </div>
  );
}
