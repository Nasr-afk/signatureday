import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  LayoutDashboard,
  ShoppingCart,
  Users,
  TrendingUp,
  UsersRound,
  X,
  Bell,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface AdminSidebarProps {
  mobileOpen?: boolean;
  onClose?: () => void;
}

export function AdminSidebar({ mobileOpen, onClose }: AdminSidebarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const pathname = location.pathname;

  const isDashboard = pathname === '/admin' || pathname === '/admin/';
  const isOrders = pathname === '/admin/order';
  const isAmbassadors = pathname.startsWith('/admin/ambassadors');
  const isColleges = pathname === '/admin/colleges';

  const navItemClasses = (isActive: boolean) =>
    cn(
      "w-full justify-start rounded-lg transition-all duration-200 mb-1 group",
      isActive
        ? "bg-brand-light text-brand-purple font-semibold border-l-4 border-brand-purple rounded-l-none"
        : "text-slate-600 hover:bg-brand-light hover:text-brand-purple"
    );

  const iconClasses = (isActive: boolean) =>
    cn("h-4 w-4 mr-2", isActive ? "text-brand-purple" : "text-slate-400 group-hover:text-brand-purple");

  const handleNavigate = (path: string) => {
    navigate(path);
    if (onClose) onClose();
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div 
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm md:hidden"
          onClick={onClose}
        />
      )}

      <aside className={cn(
        "fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 transition-transform duration-300 ease-in-out md:relative md:translate-x-0 flex flex-col shadow-sm",
        mobileOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        {/* Branding */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-purple text-lg font-bold text-white shadow-brand-purple/20 shadow-xl ring-4 ring-brand-light">
              S
            </div>
            <div>
              <div className="font-bold text-slate-900 leading-tight">Signatureday</div>
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mt-0.5">Admin Panel</div>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="md:hidden" onClick={onClose}>
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pt-3 flex flex-col gap-1">
          <h2 className="text-[10px] font-semibold uppercase tracking-widest text-brand-purple/60 px-2 mb-1">Main Menu</h2>
          <Button
            variant="ghost"
            className={navItemClasses(isDashboard)}
            onClick={() => handleNavigate('/admin')}
          >
            <LayoutDashboard className={iconClasses(isDashboard)} />
            Dashboard
          </Button>
          <Button
            variant="ghost"
            className={navItemClasses(isOrders)}
            onClick={() => handleNavigate('/admin/order')}
          >
            <ShoppingCart className={iconClasses(isOrders)} />
            View Orders
          </Button>
          <Button
            variant="ghost"
            className={navItemClasses(isAmbassadors)}
            onClick={() => handleNavigate('/admin/ambassadors')}
          >
            <Users className={iconClasses(isAmbassadors)} />
            Manage Ambassadors
          </Button>

          <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-brand-purple/60 px-3 pt-6 pb-2">Groups</h2>
          <Button
            variant="ghost"
            className={navItemClasses(pathname === '/admin/manage-groups/ambassador-led')}
            onClick={() => handleNavigate('/admin/manage-groups/ambassador-led')}
          >
            <UsersRound className={iconClasses(pathname === '/admin/manage-groups/ambassador-led')} />
            Ambassador Group
          </Button>
          <Button
            variant="ghost"
            className={navItemClasses(pathname === '/admin/manage-groups/direct')}
            onClick={() => handleNavigate('/admin/manage-groups/direct')}
          >
            <UsersRound className={iconClasses(pathname === '/admin/manage-groups/direct')} />
            User Created Group
          </Button>

          <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-brand-purple/60 px-3 pt-6 pb-2">Insights</h2>
          <Button
            variant="ghost"
            className={navItemClasses(isColleges)}
            onClick={() => handleNavigate('/admin/colleges')}
          >
            <TrendingUp className={iconClasses(isColleges)} />
            College Insights
          </Button>
        </div>
        
        {/* Sidebar Bottom — User Block */}
        <div className="mt-auto border-t border-slate-100 px-4 py-4 bg-slate-50/50">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-brand-purple text-white flex items-center justify-center font-semibold text-sm flex-shrink-0">
                AD
              </div>
              <div className="flex-1 min-w-0 overflow-hidden">
                <p className="text-sm font-semibold text-slate-900 truncate">Admin User</p>
                <p className="text-xs text-slate-500 truncate">admin@signatureday.com</p>
              </div>
            </div>
            <button className="relative text-slate-400 hover:text-brand-purple transition-colors">
              <Bell className="w-5 h-5" />
              <span className="absolute -top-1 -right-1 w-2 h-2 bg-brand-orange rounded-full" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
