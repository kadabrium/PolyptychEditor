// Mounts the debug landing page into dev_host/index.html's <div id="root">.
import { createRoot } from 'react-dom/client';
import LandingPage from './page';

createRoot(document.getElementById('root')!).render(<LandingPage />);
