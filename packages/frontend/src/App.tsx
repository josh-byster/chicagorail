import { BrowserRouter, Routes, Route, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { StationPickerProvider } from './components/StationPicker';
import { homePath, type HomeQuery } from './lib/links';
import { Home } from './pages/Home';

/** Old pages, now all the home page. `names`: what each of their parameters is called now */
function OldPage({ names }: { names: Record<string, Exclude<keyof HomeQuery, 'view'>> }) {
  const { tripId } = useParams();
  const [params] = useSearchParams();
  const query: HomeQuery = { train: tripId };
  for (const [old, now] of Object.entries(names)) query[now] = params.get(old);
  return <Navigate to={homePath(query)} replace />;
}

function App() {
  return (
    <BrowserRouter>
      <StationPickerProvider>
        <div className="flex min-h-screen flex-col bg-background">
          <main id="main-content" className="flex-1">
            <Routes>
              {/* One element for both, so the map stays as it is between them */}
              <Route element={<Home />}>
                <Route path="/" element={null} />
              </Route>
              <Route path="/saved" element={<Navigate to="/" replace />} />
              <Route path="/train/:tripId" element={<OldPage names={{ from: 'from', to: 'to', date: 'date', route: 'route', service_date: 'service_date' }} />} />
              {/* Redirects from old routes for backwards compatibility */}
              <Route path="/departures" element={<OldPage names={{ stop: 'from', date: 'date', route: 'route' }} />} />
              <Route path="/trip-planner" element={<OldPage names={{ origin: 'from', destination: 'to', date: 'date' }} />} />
              {/* Arrivals and departures are now one board: at a station along the line a train arrives and leaves at once */}
              <Route path="/arrivals" element={<OldPage names={{ stop: 'from', date: 'date' }} />} />
              {/* Catch-all redirect to home */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </StationPickerProvider>
    </BrowserRouter>
  );
}

export default App;
