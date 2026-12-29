import React from 'react';
import { BookOpen, CheckSquare, Home, Star, User } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function MobileBottomNav({ activeTab, onSelectTab }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const items = [
    { id: 'pyqs', label: 'Home', icon: Home },
    { id: 'materials', label: 'Materials', icon: BookOpen },
    { id: 'syllabus', label: 'Syllabus', icon: CheckSquare },
    { id: 'starred', label: 'Starred', icon: Star },
    { id: 'profile', label: user ? 'Profile' : 'Sign In', icon: User },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="no-print fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden"
    >
      <div className="grid grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'profile') {
                  navigate('/login');
                } else {
                  onSelectTab(item.id);
                }
              }}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold ${
                isActive ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className={`h-5 w-5 ${isActive ? 'text-indigo-600' : 'text-slate-400'}`} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
