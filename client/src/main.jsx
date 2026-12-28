import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { App } from './App.jsx';
import { ErrorState } from './components/States.jsx';

// A data router, because only that can hold back leaving a page with unsaved changes.
const router = createBrowserRouter([
  {
    path: '*',
    element: <App />,
    errorElement: (
      <ErrorState
        error={{ message: 'Trang gặp sự cố. Hãy tải lại trang.' }}
        onRetry={() => window.location.reload()}
      />
    ),
  },
]);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
