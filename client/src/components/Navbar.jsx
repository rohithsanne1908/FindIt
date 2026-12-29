import { Compass, LogOut, Menu, Plus, ShieldCheck, UserRound, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { initials } from "../utils/format";

function BrandMark() {
  return (
    <Link to="/" className="brand" aria-label="FindIt home">
      <span className="brand-mark"><Compass size={20} strokeWidth={2.4} /></span>
      <span>Find<span className="brand-accent">It</span></span>
    </Link>
  );
}

export default function Navbar() {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="site-header">
      <div className="container nav-inner">
        <BrandMark />
        <button
          type="button"
          className="mobile-menu-toggle"
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav className={`primary-nav${menuOpen ? " nav-open" : ""}`} aria-label="Main navigation">
          <NavLink to="/items" onClick={closeMenu}>Browse items</NavLink>
          {user ? (
            <>
              <NavLink to="/dashboard" onClick={closeMenu}>Dashboard</NavLink>
              <NavLink to="/reports" onClick={closeMenu}>My reports</NavLink>
              <NavLink to="/claims" onClick={closeMenu}>Claims</NavLink>
              <Link className="button button-primary button-small nav-report" to="/items/new" onClick={closeMenu}>
                <Plus size={16} /> Report an item
              </Link>
              <div className="nav-user">
                <span className="avatar" aria-hidden="true">{initials(user.name) || <UserRound size={16} />}</span>
                <span className="nav-user-name">{user.name}</span>
                <button className="logout-button" type="button" onClick={() => { logout(); closeMenu(); }} aria-label="Log out">
                  <LogOut size={17} />
                </button>
              </div>
            </>
          ) : (
            <>
              <Link to="/login" onClick={closeMenu}>Sign in</Link>
              <Link className="button button-primary button-small" to="/register" onClick={closeMenu}>
                <ShieldCheck size={16} /> Create account
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
