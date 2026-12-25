import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createHashRouter, Navigate, RouterProvider, type RouteObject } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { LandingPage } from './landing/LandingPage.tsx'
import { SiphonLayout } from './siphon/components/SiphonLayout.tsx'
import { CombatHUD } from './siphon/components/combat-hud'
import { DeckBuilder } from './siphon/components/deck-builder'

// The siphon app is parked. Its pages open while developing, but not on the public sites.
const siphonRoutes: RouteObject[] = import.meta.env.DEV ? [
  {
    element: <SiphonLayout />,
    children: [
      { path: 'combat', element: <CombatHUD /> },
      { path: 'deck-builder', element: <DeckBuilder /> },
    ],
  },
] : [];

const router = createHashRouter([
  {
    path: '/',
    element: <App />,
    hydrateFallbackElement: <></>,
    children: [
      { index: true, element: <LandingPage /> },
      { path: 'song', lazy: async () => ({ Component: (await import('./song/SongPage')).SongPage }) },
      ...siphonRoutes,
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
