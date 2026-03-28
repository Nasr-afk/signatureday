import React from 'react';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface AdminNavbarProps {
  onMenuToggle: () => void;
}

export const AdminNavbar: React.FC<AdminNavbarProps> = ({ onMenuToggle }) => {
  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center border-b border-slate-200 bg-white/80 backdrop-blur-md px-4 md:px-6 shadow-sm">
      <div className="flex items-center">
        <Button variant="ghost" size="icon" className="md:hidden" onClick={onMenuToggle}>
          <Menu className="h-5 w-5 text-slate-600" />
        </Button>
      </div>
    </header>
  );
};
