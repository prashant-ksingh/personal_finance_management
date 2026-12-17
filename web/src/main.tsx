import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './index.css'
import App from './App.tsx'
import { PLACE, startStore } from './place'
import { Root } from './screens/Join'
import { noDoubles } from './no-doubles'

if (PLACE.kind === 'board') startStore.take()

noDoubles(document)
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {PLACE.kind === 'root' ? <Root /> : <App />}
  </StrictMode>,
)
