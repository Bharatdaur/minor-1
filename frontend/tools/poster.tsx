// Dev-only page used by tools/capture-posters.mjs. It is not part of the production build.
import { createRoot } from 'react-dom/client'
import IslandCanvas from '../src/three/IslandCanvas'
import type { World } from '../src/three/journey'

const query = new URLSearchParams(location.search)
const world: World = { points: 640, stream: null, litter: false, lit: false, band: null, ...JSON.parse(query.get('world') ?? '{}') }
createRoot(document.getElementById('root')!).render(
  <IslandCanvas
    still
    running
    world={world}
    progress={{ current: Number(query.get('stop')) }}
    onReady={() => { document.title = 'ready' }}
  />,
)
