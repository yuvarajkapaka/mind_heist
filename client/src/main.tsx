import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig } from 'motion/react';
import './index.css';
import { App } from './App';
import { bindSocket } from './net/client';

bindSocket();

const loadFeatures = () => import('./motionFeatures').then((r) => r.default);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LazyMotion features={loadFeatures} strict>
      {/* "user": honour prefers-reduced-motion — transforms are skipped, opacity fades remain */}
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </LazyMotion>
  </StrictMode>,
);
