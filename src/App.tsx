import { HashRouter, Routes, Route } from 'react-router-dom';
import Home from './pages/Home';
import Coordinator from './pages/Coordinator';
import Professor from './pages/Professor';

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/coordinator" element={<Coordinator />} />
        <Route path="/professor" element={<Professor />} />
      </Routes>
    </HashRouter>
  );
}
