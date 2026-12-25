import { useEffect, useState } from 'react';
import { HomePage } from './pages/HomePage';
import { TvPage } from './pages/TvPage';
import { PhonePage } from './pages/PhonePage';

export function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (to: string) => {
    if (to === window.location.pathname + window.location.search) return;
    window.history.pushState({}, '', to);
    setPathname(window.location.pathname);
  };

  if (pathname.startsWith('/tv')) {
    return <TvPage onNavigateHome={() => navigate('/')} />;
  }
  if (pathname.startsWith('/play')) {
    return <PhonePage onNavigateHome={() => navigate('/')} />;
  }
  return <HomePage onNavigate={navigate} />;
}

export default App;
