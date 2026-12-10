import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Landing } from './pages/Landing'
import { Privacy, Terms } from './pages/Legal'
import { NotFound } from './pages/NotFound'

const EditorPage = lazy(() => import('./editor/EditorPage'))

function EditorLoading() {
  return (
    <div className="grid h-dvh place-items-center bg-mist" role="status">
      <div className="flex flex-col items-center gap-3 text-ink-2">
        <span className="spin size-8 rounded-full border-[3px] border-line border-t-lita" />
        Opening the editor…
      </div>
    </div>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route
          path="/editor"
          element={
            <Suspense fallback={<EditorLoading />}>
              <EditorPage />
            </Suspense>
          }
        />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  )
}
