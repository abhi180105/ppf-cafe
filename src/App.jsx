// src/App.jsx
import { useState } from "react";
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { CafeProvider } from "./context/CafeContext.jsx";
import { AdminApp } from "./admin/AdminApp";

import Home from "./pages/Home.jsx";
import Navbar from "./components/Navbar.jsx";
import BowlSidebar from "./components/BowlSidebar.jsx";
import SEO from "./components/SEO.jsx";

import "./App.css";

export default function App() {
  const [showBowl, setShowBowl] = useState(false);

  return (
    <HelmetProvider>
      <BrowserRouter>
        <CafeProvider>
          <SEO />
          <Navbar onBowlClick={() => setShowBowl(true)} />
          <Routes>
            <Route path="/" element={<Home showBowl={showBowl} setShowBowl={setShowBowl} />} />
            <Route path="/admin/*" element={<AdminApp />} />
          </Routes>
          <BowlSidebar isOpen={showBowl} onClose={() => setShowBowl(false)} />
        </CafeProvider>
      </BrowserRouter>
    </HelmetProvider>
  );
}
