import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { House, HeartPulse, Pill, CalendarDays, ChartNoAxesCombined, CircleUserRound, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Brand from './Brand';

const tabs = [
  ['/dashboard','Home',House],
  ['/measurements','Vitals',HeartPulse],
  ['/prescription','Prescriptions',Pill],
  ['/visits','Visits',CalendarDays],
  ['/health-progress','Trends',ChartNoAxesCombined]
];

export default function MobileNavbar() {
  const {logout} = useAuth();
  return <>
    <header className="topbar">
      <div className="wrap">
        <Link to="/dashboard"><Brand/></Link>
        <div className="account">
          <NavLink to="/profile" aria-label="My profile"><CircleUserRound/>Profile</NavLink>
          <button className="icon-btn" aria-label="Sign out" onClick={logout}><LogOut/></button>
        </div>
      </div>
    </header>
    <nav className="tab-bar" aria-label="Patient portal">
      {tabs.map(([route,label,Icon]) => <NavLink to={route} key={route} replace>
        <span><Icon/></span>{label}
      </NavLink>)}
    </nav>
  </>;
}
